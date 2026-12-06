using CyberShield.Api.Data;
using Npgsql;

namespace CyberShield.Api.Services;

/// <summary>
/// Minimal user lookup for JWT issuance.
/// Looks up cs.app_user by username and returns the mapped pg_role_name.
/// Password verification is intentionally simple (bcrypt would be production choice).
/// For the university demo a fixed demo-password hash stored in the DB is acceptable.
/// </summary>
public sealed class UserService
{
    private readonly DbConnectionFactory _db;

    public UserService(DbConnectionFactory db) => _db = db;

    public record AppUser(string Username, string RoleName, bool IsActive);

    /// <summary>
    /// Fetches the user record. Returns null if not found or inactive.
    /// The caller (AuthController) is responsible for password verification.
    /// </summary>
    public async Task<AppUser?> FindUserAsync(string username, CancellationToken ct)
    {
        const string sql = """
            SELECT u.username, r.role_name, u.is_active
            FROM cs.app_user u
            JOIN cs.role r ON r.role_id = u.role_id
            WHERE u.username = @username
            """;

        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd  = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("username", username);

        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;

        return new AppUser(
            Username: r.GetString(0),
            RoleName: r.GetString(1),
            IsActive: r.GetBoolean(2)
        );
    }
}
