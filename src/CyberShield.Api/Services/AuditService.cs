using CyberShield.Api.Data;
using Npgsql;

namespace CyberShield.Api.Services;

public sealed class AuditService
{
    private readonly DbConnectionFactory _db;

    public AuditService(DbConnectionFactory db) => _db = db;

    /// <summary>
    /// Calls cs.verify_audit_chain() and returns all rows.
    /// Non-OK rows are flagged so the caller can surface them.
    /// Restricted to admin role at the controller layer.
    /// </summary>
    public async Task<AuditVerifyResult> VerifyChainAsync(CancellationToken ct)
    {
        const string sql = """
            SELECT log_id, ts, actor, action::text,
                   entity_type, entity_id,
                   stored_hash, computed_hash, verdict
            FROM cs.verify_audit_chain()
            ORDER BY log_id ASC
            """;

        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd  = conn.CreateCommand();
        cmd.CommandText = sql;

        var rows = new List<AuditVerifyRow>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct))
        {
            rows.Add(new AuditVerifyRow
            {
                LogId        = r.GetInt64(0),
                Ts           = r.GetFieldValue<DateTimeOffset>(1),
                Actor        = r.GetString(2),
                Action       = r.GetString(3),
                EntityType   = r.GetString(4),
                EntityId     = r.IsDBNull(5) ? null : r.GetString(5),
                StoredHash   = r.GetString(6),
                ComputedHash = r.GetString(7),
                Verdict      = r.GetString(8),
            });
        }

        bool intact = rows.All(row =>
            row.Verdict is "OK" or "FIRST_ROW");

        return new AuditVerifyResult
        {
            TotalRows   = rows.Count,
            Intact      = intact,
            BrokenRows  = rows.Where(row => row.Verdict is not ("OK" or "FIRST_ROW")).ToList(),
            Rows        = rows,
        };
    }
}

public sealed class AuditVerifyRow
{
    public long LogId { get; init; }
    public DateTimeOffset Ts { get; init; }
    public string Actor { get; init; } = "";
    public string Action { get; init; } = "";
    public string EntityType { get; init; } = "";
    public string? EntityId { get; init; }
    public string StoredHash { get; init; } = "";
    public string ComputedHash { get; init; } = "";
    public string Verdict { get; init; } = "";
}

public sealed class AuditVerifyResult
{
    public int TotalRows { get; init; }
    public bool Intact { get; init; }
    public IReadOnlyList<AuditVerifyRow> BrokenRows { get; init; } = [];
    public IReadOnlyList<AuditVerifyRow> Rows { get; init; } = [];
}
