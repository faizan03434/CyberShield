using CyberShield.Api.Data;
using CyberShield.Api.Models;
using Npgsql;

namespace CyberShield.Api.Services;

public sealed class StatsService
{
    private readonly DbConnectionFactory _db;

    public StatsService(DbConnectionFactory db) => _db = db;

    /// <summary>
    /// Reads cs.mv_hourly_traffic materialized view.
    /// Optionally filtered to a time window; defaults to the last 24 hours.
    /// </summary>
    public async Task<IReadOnlyList<HourlyTraffic>> GetHourlyTrafficAsync(
        DateTimeOffset? from,
        DateTimeOffset? to,
        bool all,
        CancellationToken ct)
    {
        from ??= all ? DateTimeOffset.MinValue : DateTimeOffset.UtcNow.AddHours(-24);
        to   ??= DateTimeOffset.UtcNow;

        const string sql = """
            SELECT hour_bucket, protocol, flow_count,
                   total_src_bytes, total_dst_bytes, total_bytes,
                   unique_src_ips, unique_dst_ips, unique_ip_pairs
            FROM cs.mv_hourly_traffic
            WHERE hour_bucket >= @from
              AND hour_bucket <  @to
            ORDER BY hour_bucket ASC
            """;

        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd  = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("from", NpgsqlTypes.NpgsqlDbType.TimestampTz, from.Value.UtcDateTime);
        cmd.Parameters.AddWithValue("to",   NpgsqlTypes.NpgsqlDbType.TimestampTz, to.Value.UtcDateTime);

        var rows = new List<HourlyTraffic>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            rows.Add(new HourlyTraffic
            {
                HourBucket    = r.GetFieldValue<DateTimeOffset>(0),
                Protocol      = r.IsDBNull(1) ? null : r.GetString(1),
                FlowCount     = r.GetInt64(2),
                TotalSrcBytes = r.GetInt64(3),
                TotalDstBytes = r.GetInt64(4),
                TotalBytes    = r.GetInt64(5),
                UniqueSrcIps  = r.GetInt64(6),
                UniqueDstIps  = r.GetInt64(7),
                UniqueIpPairs = r.GetInt64(8),
            });
        }
        return rows;
    }

    /// <summary>Returns the last refresh timestamp for each materialized view.</summary>
    public async Task<IReadOnlyList<Dictionary<string, object?>>> GetRefreshStatusAsync(
        CancellationToken ct)
    {
        const string sql = """
            SELECT view_name, finished_at, row_count,
                   duration_ms, staleness_seconds, triggered_by
            FROM cs.v_refresh_status
            ORDER BY view_name
            """;

        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd  = conn.CreateCommand();
        cmd.CommandText = sql;

        var rows = new List<Dictionary<string, object?>>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            rows.Add(new Dictionary<string, object?>
            {
                ["viewName"]         = r.GetString(0),
                ["finishedAt"]       = r.IsDBNull(1) ? null : r.GetFieldValue<DateTimeOffset>(1),
                ["rowCount"]         = r.IsDBNull(2) ? null : r.GetInt64(2),
                ["durationMs"]       = r.IsDBNull(3) ? null : r.GetInt32(3),
                ["stalenessSeconds"] = r.IsDBNull(4) ? null : r.GetInt32(4),
                ["triggeredBy"]      = r.IsDBNull(5) ? null : r.GetString(5),
            });
        }
        return rows;
    }
}
