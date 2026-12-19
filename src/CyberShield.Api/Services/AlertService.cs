using CyberShield.Api.Data;
using CyberShield.Api.Dtos;
using CyberShield.Api.Models;
using Npgsql;

namespace CyberShield.Api.Services;

public sealed class AlertService
{
    private readonly DbConnectionFactory _db;

    public AlertService(DbConnectionFactory db) => _db = db;

    /// <summary>Returns all alerts, optionally filtered by status, ordered newest first.</summary>
    public async Task<IReadOnlyList<Alert>> GetAlertsAsync(
        string? status,
        CancellationToken ct)
    {
        string where = status is not null ? "WHERE a.status = @status::cs.alert_status" : "";

        string sql = $"""
            SELECT a.alert_id, a.rule_id, dr.rule_name, a.severity, a.status::text,
                   a.window_start, a.window_end, a.summary,
                   a.assigned_to, a.acknowledged_at, a.closed_at,
                   a.resolution_note, a.created_at, a.updated_at,
                   (SELECT COUNT(*) FROM cs.alert_evidence ae WHERE ae.alert_id=a.alert_id)
            FROM cs.alert a
            JOIN cs.detection_rule dr ON dr.rule_id = a.rule_id
            {where}
            ORDER BY a.created_at DESC
            LIMIT 500
            """;

        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        if (status is not null)
            cmd.Parameters.AddWithValue("status", status.ToUpperInvariant());

        var alerts = new List<Alert>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
            alerts.Add(MapAlert(r));

        return alerts;
    }

    /// <summary>
    /// Calls cs.transition_alert() stored procedure atomically.
    /// The actor name comes from the JWT subject claim.
    /// </summary>
    public async Task<bool> TransitionAlertAsync(
        Guid alertId,
        string newStatus,
        string actor,
        string? note,
        CancellationToken ct)
    {
        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();

        // CALL the stored procedure defined in db/functions/proc_transition_alert.sql.
        // All FSM validation and audit writes happen inside PostgreSQL.
        cmd.CommandText = """
            CALL cs.transition_alert(
                @alertId::uuid,
                @newStatus::cs.alert_status,
                @actor,
                @note
            )
            """;
        cmd.Parameters.AddWithValue("alertId",   alertId.ToString());
        cmd.Parameters.AddWithValue("newStatus", newStatus.ToUpperInvariant());
        cmd.Parameters.AddWithValue("actor",     actor);
        cmd.Parameters.AddWithValue("note",      (object?)note ?? DBNull.Value);

        try
        {
            await cmd.ExecuteNonQueryAsync(ct);
            return true;
        }
        catch (PostgresException ex) when (ex.SqlState == "P0001")
        {
            // RAISE EXCEPTION from the FSM guard — not found or illegal transition.
            throw new InvalidOperationException(ex.MessageText);
        }
    }

    private static Alert MapAlert(NpgsqlDataReader r) => new()
    {
        AlertId        = r.GetGuid(0),
        RuleId         = r.GetInt32(1),
        RuleName       = r.IsDBNull(2)  ? null : r.GetString(2),
        Severity       = r.GetInt16(3),
        Status         = r.GetString(4),
        WindowStart    = r.GetFieldValue<DateTimeOffset>(5),
        WindowEnd      = r.GetFieldValue<DateTimeOffset>(6),
        Summary        = r.IsDBNull(7)  ? null : r.GetString(7),
        AssignedTo     = r.IsDBNull(8)  ? null : r.GetInt32(8),
        AcknowledgedAt = r.IsDBNull(9)  ? null : r.GetFieldValue<DateTimeOffset>(9),
        ClosedAt       = r.IsDBNull(10) ? null : r.GetFieldValue<DateTimeOffset>(10),
        ResolutionNote = r.IsDBNull(11) ? null : r.GetString(11),
        CreatedAt      = r.GetFieldValue<DateTimeOffset>(12),
        UpdatedAt      = r.GetFieldValue<DateTimeOffset>(13),
        EvidenceCount  = r.GetInt64(14),
    };
}
