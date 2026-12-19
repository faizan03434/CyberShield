using CyberShield.Api.Data;
using CyberShield.Api.Dtos;
using CyberShield.Api.Models;
using Npgsql;

namespace CyberShield.Api.Services;

public sealed class EventService
{
    private readonly DbConnectionFactory _db;

    public EventService(DbConnectionFactory db) => _db = db;

    /// <summary>
    /// Returns a paged slice of cs.network_event filtered by optional time range.
    /// Uses parameterised queries; never interpolates user input.
    /// </summary>
    public async Task<PagedResult<NetworkEvent>> GetEventsAsync(
        DateTimeOffset? from,
        DateTimeOffset? to,
        int page,
        int pageSize,
        string? search,
        CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 1000);
        int offset = (page - 1) * pageSize;

        // Build WHERE clause fragments without string interpolation of user values.
        var conditions = new List<string>();
        if (from.HasValue) conditions.Add("event_time >= @from");
        if (to.HasValue)   conditions.Add("event_time <  @to");
        if (!string.IsNullOrWhiteSpace(search)) conditions.Add("(src_ip = @search::inet OR dst_ip = @search::inet)");
        string where = conditions.Count > 0
            ? "WHERE " + string.Join(" AND ", conditions)
            : "";

        string countSql = $"SELECT COUNT(*) FROM cs.network_event {where}";
        string dataSql  = $"""
            SELECT event_id, event_time, src_ip::text, dst_ip::text,
                   src_port, dst_port, protocol, duration_sec,
                   src_bytes, dst_bytes, total_bytes, src_pkts, dst_pkts,
                   service, state, dataset_label, attack_category, batch_id
            FROM cs.network_event
            {where}
            ORDER BY event_time DESC
            LIMIT @limit OFFSET @offset
            """;

        await using var conn = await _db.CreateConnectionAsync(ct);

        // Count total matching rows.
        long totalCount;
        await using (var countCmd = conn.CreateCommand())
        {
            countCmd.CommandText = countSql;
            if (from.HasValue) countCmd.Parameters.AddWithValue("from", NpgsqlTypes.NpgsqlDbType.TimestampTz, from.Value.UtcDateTime);
            if (to.HasValue)   countCmd.Parameters.AddWithValue("to",   NpgsqlTypes.NpgsqlDbType.TimestampTz, to.Value.UtcDateTime);
            if (!string.IsNullOrWhiteSpace(search)) countCmd.Parameters.AddWithValue("search", search.Trim());
            totalCount = (long)(await countCmd.ExecuteScalarAsync(ct))!;
        }

        // Fetch page.
        var items = new List<NetworkEvent>();
        await using var dataCmd = conn.CreateCommand();
        dataCmd.CommandText = dataSql;
        if (from.HasValue) dataCmd.Parameters.AddWithValue("from",   NpgsqlTypes.NpgsqlDbType.TimestampTz, from.Value.UtcDateTime);
        if (to.HasValue)   dataCmd.Parameters.AddWithValue("to",     NpgsqlTypes.NpgsqlDbType.TimestampTz, to.Value.UtcDateTime);
        if (!string.IsNullOrWhiteSpace(search)) dataCmd.Parameters.AddWithValue("search", search.Trim());
        dataCmd.Parameters.AddWithValue("limit",  pageSize);
        dataCmd.Parameters.AddWithValue("offset", offset);

        await using var reader = await dataCmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            items.Add(MapEvent(reader));
        }

        return new PagedResult<NetworkEvent>
        {
            Items      = items,
            Page       = page,
            PageSize   = pageSize,
            TotalCount = totalCount,
        };
    }

    private static NetworkEvent MapEvent(NpgsqlDataReader r) => new()
    {
        EventId        = r.GetGuid(0),
        EventTime      = r.GetFieldValue<DateTimeOffset>(1),
        SrcIp          = r.GetString(2),
        DstIp          = r.GetString(3),
        SrcPort        = r.IsDBNull(4)  ? null : r.GetInt32(4),
        DstPort        = r.IsDBNull(5)  ? null : r.GetInt32(5),
        Protocol       = r.IsDBNull(6)  ? null : r.GetString(6),
        DurationSec    = r.IsDBNull(7)  ? null : r.GetDecimal(7),
        SrcBytes       = r.IsDBNull(8)  ? null : r.GetInt64(8),
        DstBytes       = r.IsDBNull(9)  ? null : r.GetInt64(9),
        TotalBytes     = r.IsDBNull(10) ? null : r.GetInt64(10),
        SrcPkts        = r.IsDBNull(11) ? null : r.GetInt32(11),
        DstPkts        = r.IsDBNull(12) ? null : r.GetInt32(12),
        Service        = r.IsDBNull(13) ? null : r.GetString(13),
        State          = r.IsDBNull(14) ? null : r.GetString(14),
        DatasetLabel   = r.IsDBNull(15) ? null : r.GetString(15),
        AttackCategory = r.IsDBNull(16) ? null : r.GetString(16),
        BatchId        = r.IsDBNull(17) ? null : r.GetInt32(17),
    };
}
