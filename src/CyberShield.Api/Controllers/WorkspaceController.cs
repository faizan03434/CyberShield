using CyberShield.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

[ApiController]
[Route("api/workspace")]
[Authorize(Roles = "analyst,viewer,admin")]
public sealed class WorkspaceController(DbConnectionFactory db) : ControllerBase
{
    [HttpGet("summary")]
    public async Task<IActionResult> Summary(CancellationToken ct)
    {
        await using var conn = await db.CreateConnectionAsync(ct);
        var result = new Dictionary<string, object?>();
        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = """
                SELECT current_database(), pg_database_size(current_database()),
                       current_setting('server_version'), current_setting('wal_level'),
                       current_setting('archive_mode'), pg_is_in_recovery(),
                       (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()),
                       (SELECT count(*) FROM pg_stat_user_tables WHERE schemaname='cs')
                """;
            await using var r = await cmd.ExecuteReaderAsync(ct);
            await r.ReadAsync(ct);
            result["database"] = r.GetString(0); result["sizeBytes"] = r.GetInt64(1);
            result["serverVersion"] = r.GetString(2); result["walLevel"] = r.GetString(3);
            result["archiveMode"] = r.GetString(4); result["inRecovery"] = r.GetBoolean(5);
            result["connections"] = r.GetInt64(6); result["tableCount"] = r.GetInt64(7);
        }
        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = """
                SELECT coalesce(status,'UNKNOWN'), count(*), coalesce(sum(row_count),0),
                       coalesce(sum(loaded_rows),0), coalesce(sum(skipped_rows),0),
                       max(finished_at)
                FROM cs.batch GROUP BY status ORDER BY status
                """;
            var batches = new List<object>();
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct)) batches.Add(new { status=r.GetString(0), batches=r.GetInt64(1), attempted=r.GetInt64(2), loaded=r.GetInt64(3), skipped=r.GetInt64(4), lastFinished=r.IsDBNull(5)?(DateTimeOffset?)null:r.GetFieldValue<DateTimeOffset>(5) });
            result["batchesByStatus"] = batches;
        }
        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = """
                SELECT batch_id,dataset_name,source_file,status,row_count,loaded_rows,skipped_rows,started_at,finished_at,error_message
                FROM cs.batch ORDER BY started_at DESC LIMIT 100
                """;
            var batches = new List<object>();
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct)) batches.Add(new { batchId=r.GetInt32(0), dataset=r.GetString(1), sourceFile=r.GetString(2), status=r.GetString(3), attempted=r.IsDBNull(4)?(int?)null:r.GetInt32(4), loaded=r.IsDBNull(5)?(int?)null:r.GetInt32(5), skipped=r.IsDBNull(6)?(int?)null:r.GetInt32(6), startedAt=r.GetFieldValue<DateTimeOffset>(7), finishedAt=r.IsDBNull(8)?(DateTimeOffset?)null:r.GetFieldValue<DateTimeOffset>(8), error=r.IsDBNull(9)?null:r.GetString(9) });
            result["batches"] = batches;
        }
        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = """
                SELECT relname,n_live_tup,seq_scan,idx_scan,pg_total_relation_size(relid)
                FROM pg_stat_user_tables WHERE schemaname='cs' ORDER BY pg_total_relation_size(relid) DESC
                """;
            var tables = new List<object>();
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct)) tables.Add(new { name=r.GetString(0), estimatedRows=r.GetInt64(1), sequentialScans=r.GetInt64(2), indexScans=r.GetInt64(3), sizeBytes=r.GetInt64(4) });
            result["tables"] = tables;
        }
        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = "SELECT role_name,description FROM cs.role ORDER BY role_name";
            var roles = new List<object>();
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct)) roles.Add(new { name=r.GetString(0), description=r.IsDBNull(1)?"":r.GetString(1) });
            result["roles"] = roles;
        }
        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = """
                SELECT c.relname, c.relrowsecurity, count(p.policyname)
                FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                LEFT JOIN pg_policies p ON p.schemaname=n.nspname AND p.tablename=c.relname
                WHERE n.nspname='cs' AND c.relkind IN ('r','p')
                GROUP BY c.relname,c.relrowsecurity ORDER BY c.relname
                """;
            var rls = new List<object>();
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct)) rls.Add(new { table=r.GetString(0), enabled=r.GetBoolean(1), policyCount=r.GetInt64(2) });
            result["rowLevelSecurity"] = rls;
        }
        return Ok(result);
    }

    [HttpGet("evaluation-labels")]
    public async Task<IActionResult> EvaluationLabels(CancellationToken ct)
    {
        await using var conn = await db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT coalesce(attack_category,'Uncategorized'), count(*) FROM cs.network_event GROUP BY 1 ORDER BY 2 DESC LIMIT 12";
        var categories = new List<object>();
        await using var r = await cmd.ExecuteReaderAsync(ct);
        while (await r.ReadAsync(ct)) categories.Add(new { category=r.GetString(0), count=r.GetInt64(1) });
        return Ok(categories);
    }
}
