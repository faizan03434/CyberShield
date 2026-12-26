using System.Net.Http.Json;
using Microsoft.Extensions.Logging;
using CyberShield.Api.Data;
using CyberShield.Api.Dtos;
using Npgsql;

namespace CyberShield.Api.Services;

public sealed class ModelDetectionService
{
    private const string RuleName = "UNSW-NB15 ML baseline";
    private const short AlertSeverity = 4;

    private readonly DbConnectionFactory _db;
    private readonly HttpClient _modelClient;
    private readonly ILogger<ModelDetectionService> _logger;

    public ModelDetectionService(
        DbConnectionFactory db,
        HttpClient modelClient,
        ILogger<ModelDetectionService> logger)
    {
        _db = db;
        _modelClient = modelClient;
        _logger = logger;
    }

    /// <summary>Claims and drains one completed UNSW batch from the durable outbox.</summary>
    public async Task<bool> ProcessNextQueuedBatchAsync(CancellationToken ct)
    {
        var batchId = await ClaimBatchAsync(ct);
        if (batchId is null)
            return false;

        try
        {
            var health = await GetModelHealthAsync(ct);
            if (health is null)
            {
                await ReleaseBatchAsync(batchId.Value, "Model service is not ready.", ct);
                return false;
            }

            while (!ct.IsCancellationRequested)
            {
                await RenewBatchClaimAsync(batchId.Value, ct);
                var events = await ReadUnscoredBatchAsync(batchId.Value, health.ModelVersion, ct);
                if (events.Count == 0)
                {
                    await CompleteBatchAsync(batchId.Value, ct);
                    _logger.LogInformation("Automatically scored queued UNSW batch {BatchId}", batchId);
                    return true;
                }

                using var response = await _modelClient.PostAsJsonAsync(
                    "predict-batch",
                    new { items = events.Select(networkEvent => new { features = networkEvent.Features }) },
                    ct);
                response.EnsureSuccessStatusCode();
                var batchPrediction = await response.Content.ReadFromJsonAsync<ModelPredictionBatchDto>(cancellationToken: ct)
                    ?? throw new InvalidOperationException("Model service returned an empty batch prediction.");
                if (batchPrediction.Predictions.Count != events.Count)
                    throw new InvalidOperationException("Model service returned a different number of predictions than events.");

                for (var index = 0; index < events.Count; index++)
                {
                    var networkEvent = events[index];
                    await PersistPredictionAsync(
                        networkEvent.EventId, networkEvent.EventTime,
                        batchPrediction.Predictions[index],
                        "ETL automatic scoring",
                        ct);
                }
            }
            return false;
        }
        catch (OperationCanceledException)
        {
            try { await ReleaseBatchAsync(batchId.Value, "Worker stopped during scoring.", CancellationToken.None); }
            catch (Exception releaseError) { _logger.LogWarning(releaseError, "Could not release batch {BatchId} after cancellation.", batchId); }
            throw;
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            await ReleaseBatchAsync(batchId.Value, ex.Message, ct);
            _logger.LogError(ex, "Automatic scoring failed for UNSW batch {BatchId}", batchId);
            throw;
        }
    }

    private async Task<int?> ClaimBatchAsync(CancellationToken ct)
    {
        const string sql = """
            WITH candidate AS (
                SELECT q.batch_id
                FROM cs.model_scoring_queue q
                JOIN cs.batch b USING (batch_id)
                WHERE q.completed_at IS NULL
                  AND (q.claimed_at IS NULL OR q.claimed_at < now() - interval '1 hour')
                  AND b.status='DONE' AND b.dataset_name='UNSW-NB15'
                ORDER BY q.enqueued_at
                FOR UPDATE OF q SKIP LOCKED
                LIMIT 1
            )
            UPDATE cs.model_scoring_queue q
            SET claimed_at=clock_timestamp(), attempts=attempts+1, last_error=NULL
            FROM candidate c
            WHERE q.batch_id=c.batch_id
            RETURNING q.batch_id
            """;
        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        var value = await cmd.ExecuteScalarAsync(ct);
        return value is int batchId ? batchId : null;
    }

    private async Task<List<BatchScoringItem>> ReadUnscoredBatchAsync(
        int batchId, string modelVersion, CancellationToken ct)
    {
        const string sql = """
            SELECT e.event_id, e.event_time,
                   e.duration_sec AS dur, e.protocol AS proto, e.service, e.state,
                   e.spkts, e.dpkts, e.sbytes, e.dbytes, e.sttl, e.dttl,
                   e.sload, e.dload, e.sloss, e.dloss, e.sinpkt, e.dinpkt, e.sjit, e.djit,
                   e.swin, e.stcpb, e.dtcpb, e.dwin, e.tcprtt, e.synack, e.ackdat,
                   e.smean, e.dmean, e.trans_depth, e.response_body_len,
                   e.ct_srv_src, e.ct_state_ttl, e.ct_dst_ltm, e.ct_src_dport_ltm,
                   e.ct_dst_sport_ltm, e.ct_dst_src_ltm, e.is_ftp_login, e.ct_ftp_cmd,
                   e.ct_flw_http_mthd, e.ct_src_ltm, e.ct_srv_dst, e.is_sm_ips_ports
            FROM cs.network_event e
            WHERE e.batch_id=@batchId
              AND NOT EXISTS (
                  SELECT 1 FROM cs.model_inference i
                  WHERE i.network_event_time=e.event_time
                    AND i.network_event_id=e.event_id
                    AND i.model_version=@modelVersion)
            ORDER BY e.event_time, e.event_id
            LIMIT 100
            """;
        var rows = new List<BatchScoringItem>();
        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("batchId", batchId);
        cmd.Parameters.AddWithValue("modelVersion", modelVersion);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var features = new Dictionary<string, object?>(StringComparer.Ordinal);
            for (var column = 2; column < reader.FieldCount; column++)
                features[reader.GetName(column)] = reader.IsDBNull(column) ? null : reader.GetValue(column);
            rows.Add(new BatchScoringItem(
                reader.GetGuid(0), reader.GetFieldValue<DateTimeOffset>(1), features));
        }
        return rows;
    }

    private sealed record BatchScoringItem(
        Guid EventId,
        DateTimeOffset EventTime,
        Dictionary<string, object?> Features);

    private async Task RenewBatchClaimAsync(int batchId, CancellationToken ct)
    {
        await UpdateQueueAsync(
            "UPDATE cs.model_scoring_queue SET claimed_at=clock_timestamp() WHERE batch_id=@batchId AND completed_at IS NULL",
            batchId, null, ct);
    }

    private async Task CompleteBatchAsync(int batchId, CancellationToken ct)
    {
        await UpdateQueueAsync(
            "UPDATE cs.model_scoring_queue SET completed_at=clock_timestamp(), claimed_at=NULL, last_error=NULL WHERE batch_id=@batchId",
            batchId, null, ct);
    }

    private async Task ReleaseBatchAsync(int batchId, string error, CancellationToken ct)
    {
        await UpdateQueueAsync(
            "UPDATE cs.model_scoring_queue SET claimed_at=NULL, last_error=@error WHERE batch_id=@batchId AND completed_at IS NULL",
            batchId, error.Length <= 2000 ? error : error[..2000], ct);
    }

    private async Task UpdateQueueAsync(string sql, int batchId, string? error, CancellationToken ct)
    {
        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("batchId", batchId);
        if (error is not null)
            cmd.Parameters.AddWithValue("error", error);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public async Task<ModelServiceHealthDto?> GetModelHealthAsync(CancellationToken ct)
    {
        using var response = await _modelClient.GetAsync("health", ct);
        if (response.StatusCode == System.Net.HttpStatusCode.ServiceUnavailable)
            return null;
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<ModelServiceHealthDto>(cancellationToken: ct);
    }

    public async Task<DetectionResultDto?> ScoreEventAsync(
        Guid eventId,
        DateTimeOffset eventTime,
        string actor,
        CancellationToken ct)
    {
        // Npgsql writes timestamptz values only with a UTC offset. Normalize
        // user supplied ISO timestamps before the lookup and persistence calls.
        eventTime = eventTime.ToUniversalTime();
        var features = await ReadFeaturesAsync(eventId, eventTime, ct);
        if (features is null)
            return null;

        using var response = await _modelClient.PostAsJsonAsync(
            "predict", new { features }, ct);
        response.EnsureSuccessStatusCode();
        var prediction = await response.Content.ReadFromJsonAsync<ModelPredictionDto>(
            cancellationToken: ct)
            ?? throw new InvalidOperationException("Model service returned an empty prediction.");

        return await PersistPredictionAsync(eventId, eventTime, prediction, actor, ct);
    }

    private async Task<DetectionResultDto?> PersistPredictionAsync(
        Guid eventId,
        DateTimeOffset eventTime,
        ModelPredictionDto prediction,
        string actor,
        CancellationToken ct)
    {
        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        var inserted = await InsertInferenceAsync(
            conn, tx, eventId, eventTime, prediction, ct);

        if (!inserted)
        {
            var existing = await ReadExistingInferenceAsync(
                conn, tx, eventId, eventTime, prediction.ModelVersion, ct);
            await tx.CommitAsync(ct);
            return existing is null ? null : existing with { AlreadyScored = true };
        }

        Guid? alertId = null;
        if (prediction.PredictedLabel == 1)
        {
            alertId = await InsertAlertAsync(
                conn, tx, eventId, eventTime, prediction, actor, ct);
            await AttachAlertAsync(
                conn, tx, eventId, eventTime, prediction.ModelVersion, alertId.Value, ct);
        }

        await tx.CommitAsync(ct);
        return new DetectionResultDto(
            eventId,
            eventTime,
            prediction.PredictedLabel,
            prediction.AttackProbability,
            prediction.DecisionThreshold,
            prediction.ModelVersion,
            alertId,
            AlreadyScored: false);
    }

    private async Task<Dictionary<string, object?>?> ReadFeaturesAsync(
        Guid eventId,
        DateTimeOffset eventTime,
        CancellationToken ct)
    {
        const string sql = """
            SELECT duration_sec AS dur, protocol AS proto, service, state,
                   spkts, dpkts, sbytes, dbytes, sttl, dttl,
                   sload, dload, sloss, dloss, sinpkt, dinpkt, sjit, djit,
                   swin, stcpb, dtcpb, dwin, tcprtt, synack, ackdat,
                   smean, dmean, trans_depth, response_body_len,
                   ct_srv_src, ct_state_ttl, ct_dst_ltm, ct_src_dport_ltm,
                   ct_dst_sport_ltm, ct_dst_src_ltm, is_ftp_login, ct_ftp_cmd,
                   ct_flw_http_mthd, ct_src_ltm, ct_srv_dst, is_sm_ips_ports
            FROM cs.network_event
            WHERE event_time = @eventTime AND event_id = @eventId
            """;

        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("eventTime", eventTime);
        cmd.Parameters.AddWithValue("eventId", eventId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
            return null;

        var features = new Dictionary<string, object?>(StringComparer.Ordinal);
        for (var i = 0; i < reader.FieldCount; i++)
            features[reader.GetName(i)] = reader.IsDBNull(i) ? null : reader.GetValue(i);
        return features;
    }

    private static async Task<bool> InsertInferenceAsync(
        NpgsqlConnection conn,
        NpgsqlTransaction tx,
        Guid eventId,
        DateTimeOffset eventTime,
        ModelPredictionDto prediction,
        CancellationToken ct)
    {
        await using var cmd = conn.CreateCommand();
        cmd.Transaction = tx;
        cmd.CommandText = """
            INSERT INTO cs.model_inference (
                network_event_time, network_event_id, model_version,
                attack_probability, decision_threshold, predicted_label)
            VALUES (@eventTime, @eventId, @version, @probability, @threshold, @label)
            ON CONFLICT (network_event_time, network_event_id, model_version)
                DO NOTHING
            RETURNING TRUE
            """;
        AddPredictionParameters(cmd, eventId, eventTime, prediction);
        return await cmd.ExecuteScalarAsync(ct) is true;
    }

    private static async Task<DetectionResultDto?> ReadExistingInferenceAsync(
        NpgsqlConnection conn,
        NpgsqlTransaction tx,
        Guid eventId,
        DateTimeOffset eventTime,
        string modelVersion,
        CancellationToken ct)
    {
        await using var cmd = conn.CreateCommand();
        cmd.Transaction = tx;
        cmd.CommandText = """
            SELECT predicted_label, attack_probability, decision_threshold, alert_id
            FROM cs.model_inference
            WHERE network_event_time=@eventTime
              AND network_event_id=@eventId
              AND model_version=@version
            FOR UPDATE
            """;
        cmd.Parameters.AddWithValue("eventTime", eventTime);
        cmd.Parameters.AddWithValue("eventId", eventId);
        cmd.Parameters.AddWithValue("version", modelVersion);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
            return null;
        return new DetectionResultDto(
            eventId,
            eventTime,
            reader.GetInt16(0),
            (double)reader.GetDecimal(1),
            (double)reader.GetDecimal(2),
            modelVersion,
            reader.IsDBNull(3) ? null : reader.GetGuid(3),
            AlreadyScored: true);
    }

    private static async Task<Guid> InsertAlertAsync(
        NpgsqlConnection conn,
        NpgsqlTransaction tx,
        Guid eventId,
        DateTimeOffset eventTime,
        ModelPredictionDto prediction,
        string actor,
        CancellationToken ct)
    {
        await using var cmd = conn.CreateCommand();
        cmd.Transaction = tx;
        cmd.CommandText = """
            INSERT INTO cs.alert (rule_id, severity, window_start, window_end, summary)
            SELECT rule_id, @severity, @eventTime, @eventTime,
                   @summary || ' Scored by ' || @actor || '.'
            FROM cs.detection_rule
            WHERE rule_name = @ruleName AND is_active
            RETURNING alert_id
            """;
        cmd.Parameters.AddWithValue("severity", AlertSeverity);
        cmd.Parameters.AddWithValue("eventTime", eventTime);
        cmd.Parameters.AddWithValue(
            "summary",
            $"ML attack probability {prediction.AttackProbability:P2} " +
            $"met threshold {prediction.DecisionThreshold:P2} for event {eventId}.");
        cmd.Parameters.AddWithValue("actor", actor);
        cmd.Parameters.AddWithValue("ruleName", RuleName);
        var result = await cmd.ExecuteScalarAsync(ct);
        return result is Guid alertId
            ? alertId
            : throw new InvalidOperationException($"Active detection rule '{RuleName}' is missing.");
    }

    private static async Task AttachAlertAsync(
        NpgsqlConnection conn,
        NpgsqlTransaction tx,
        Guid eventId,
        DateTimeOffset eventTime,
        string modelVersion,
        Guid alertId,
        CancellationToken ct)
    {
        await using (var evidence = conn.CreateCommand())
        {
            evidence.Transaction = tx;
            evidence.CommandText = """
                INSERT INTO cs.alert_evidence (
                    alert_id, network_event_time, network_event_id, relevance_note)
                VALUES (@alertId, @eventTime, @eventId, @note)
                """;
            evidence.Parameters.AddWithValue("alertId", alertId);
            evidence.Parameters.AddWithValue("eventTime", eventTime);
            evidence.Parameters.AddWithValue("eventId", eventId);
            evidence.Parameters.AddWithValue("note", $"ML model version {modelVersion}.");
            await evidence.ExecuteNonQueryAsync(ct);
        }

        await using var update = conn.CreateCommand();
        update.Transaction = tx;
        update.CommandText = """
            UPDATE cs.model_inference SET alert_id=@alertId
            WHERE network_event_time=@eventTime AND network_event_id=@eventId
              AND model_version=@version
            """;
        update.Parameters.AddWithValue("alertId", alertId);
        update.Parameters.AddWithValue("eventTime", eventTime);
        update.Parameters.AddWithValue("eventId", eventId);
        update.Parameters.AddWithValue("version", modelVersion);
        await update.ExecuteNonQueryAsync(ct);
    }

    private static void AddPredictionParameters(
        NpgsqlCommand cmd,
        Guid eventId,
        DateTimeOffset eventTime,
        ModelPredictionDto prediction)
    {
        cmd.Parameters.AddWithValue("eventTime", eventTime);
        cmd.Parameters.AddWithValue("eventId", eventId);
        cmd.Parameters.AddWithValue("version", prediction.ModelVersion);
        cmd.Parameters.AddWithValue("probability", prediction.AttackProbability);
        cmd.Parameters.AddWithValue("threshold", prediction.DecisionThreshold);
        cmd.Parameters.AddWithValue("label", (short)prediction.PredictedLabel);
    }
}
