using CyberShield.Api.Data;
using CyberShield.Api.Dtos;
using Npgsql;

namespace CyberShield.Api.Services;

public sealed class UserSettingsService(DbConnectionFactory db)
{
    private sealed record PreferenceDefinition(string Label, string Description, bool DefaultValue);

    private static readonly IReadOnlyDictionary<string, PreferenceDefinition> Definitions =
        new Dictionary<string, PreferenceDefinition>(StringComparer.Ordinal)
        {
            ["criticalAlerts"] = new("Critical alerts", "Notify on severity 5 alerts.", true),
            ["highAlerts"] = new("High alerts", "Notify on severity 4 alerts.", true),
            ["mediumAlerts"] = new("Medium alerts", "Notify on severity 3 alerts.", false),
            ["etlErrors"] = new("ETL errors", "Notify when a data load fails.", true),
            ["auditBreaks"] = new("Audit integrity", "Notify when hash-chain verification fails.", true),
            ["systemHealth"] = new("System health", "Notify about database health changes.", false),
        };

    public async Task<UserProfileDto?> GetProfileAsync(string username, CancellationToken ct)
    {
        const string sql = """
            SELECT u.username, COALESCE(u.email, ''), u.full_name,
                   u.department, u.institution, r.role_name
            FROM cs.app_user u
            JOIN cs.role r ON r.role_id=u.role_id
            WHERE u.username=@username AND u.is_active
            """;
        await using var conn = await db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("username", username);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return new UserProfileDto(
            reader.GetString(0), reader.GetString(1),
            reader.IsDBNull(2) ? null : reader.GetString(2),
            reader.IsDBNull(3) ? null : reader.GetString(3),
            reader.IsDBNull(4) ? null : reader.GetString(4),
            reader.GetString(5));
    }

    public async Task<bool> UpdateProfileAsync(
        string username, UpdateUserProfileDto profile, CancellationToken ct)
    {
        const string sql = """
            UPDATE cs.app_user
            SET email=NULLIF(trim(@email), ''),
                full_name=NULLIF(trim(@fullName), ''),
                department=NULLIF(trim(@department), ''),
                institution=NULLIF(trim(@institution), ''),
                updated_at=now()
            WHERE username=@username AND is_active
            """;
        await using var conn = await db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("email", profile.Email.Trim());
        cmd.Parameters.AddWithValue("fullName", (object?)profile.FullName?.Trim() ?? DBNull.Value);
        cmd.Parameters.AddWithValue("department", (object?)profile.Department?.Trim() ?? DBNull.Value);
        cmd.Parameters.AddWithValue("institution", (object?)profile.Institution?.Trim() ?? DBNull.Value);
        cmd.Parameters.AddWithValue("username", username);
        return await cmd.ExecuteNonQueryAsync(ct) == 1;
    }

    public async Task<IReadOnlyList<NotificationPreferenceDto>> GetPreferencesAsync(
        string username, CancellationToken ct)
    {
        const string sql = """
            SELECT p.preference_key, p.enabled
            FROM cs.user_notification_preference p
            JOIN cs.app_user u ON u.user_id=p.user_id
            WHERE u.username=@username AND u.is_active
            """;
        var values = Definitions.ToDictionary(pair => pair.Key, pair => pair.Value.DefaultValue);
        await using var conn = await db.CreateConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("username", username);
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
                if (values.ContainsKey(reader.GetString(0)))
                    values[reader.GetString(0)] = reader.GetBoolean(1);
        }

        return Definitions.Select(pair => new NotificationPreferenceDto(
            pair.Key, pair.Value.Label, pair.Value.Description, values[pair.Key])).ToList();
    }

    public async Task<bool> SavePreferencesAsync(
        string username,
        IReadOnlyDictionary<string, bool> preferences,
        CancellationToken ct)
    {
        if (preferences.Keys.Any(key => !Definitions.ContainsKey(key)))
            throw new ArgumentException("Unknown notification preference key.");

        await using var conn = await db.CreateConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);
        int? userId;
        await using (var user = conn.CreateCommand())
        {
            user.Transaction = tx;
            user.CommandText = "SELECT user_id FROM cs.app_user WHERE username=@username AND is_active";
            user.Parameters.AddWithValue("username", username);
            var result = await user.ExecuteScalarAsync(ct);
            userId = result is int id ? id : null;
        }
        if (userId is null) return false;

        foreach (var (key, enabled) in preferences)
        {
            await using var upsert = conn.CreateCommand();
            upsert.Transaction = tx;
            upsert.CommandText = """
                INSERT INTO cs.user_notification_preference (user_id, preference_key, enabled)
                VALUES (@userId, @key, @enabled)
                ON CONFLICT (user_id, preference_key)
                DO UPDATE SET enabled=EXCLUDED.enabled, updated_at=now()
                """;
            upsert.Parameters.AddWithValue("userId", userId.Value);
            upsert.Parameters.AddWithValue("key", key);
            upsert.Parameters.AddWithValue("enabled", enabled);
            await upsert.ExecuteNonQueryAsync(ct);
        }
        await tx.CommitAsync(ct);
        return true;
    }
}
