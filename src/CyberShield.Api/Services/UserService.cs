using BCrypt.Net;
using CyberShield.Api.Data;
using Npgsql;

namespace CyberShield.Api.Services;

public sealed class UserService
{
    private readonly DbConnectionFactory _db;

    public UserService(DbConnectionFactory db) => _db = db;

    public record AppUser(int UserId, string Username, string Email, string RoleName, bool IsActive, string? PasswordHash);

    // ── Find user ─────────────────────────────────────────────────────────────
    public async Task<AppUser?> FindUserAsync(string username, CancellationToken ct)
    {
        const string sql = """
            SELECT u.user_id, u.username, COALESCE(u.email,''), r.role_name,
                   u.is_active, u.password_hash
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
            UserId:       r.GetInt32(0),
            Username:     r.GetString(1),
            Email:        r.GetString(2),
            RoleName:     r.GetString(3),
            IsActive:     r.GetBoolean(4),
            PasswordHash: r.IsDBNull(5) ? null : r.GetString(5)
        );
    }

    // Find by email
    public async Task<AppUser?> FindUserByEmailAsync(string email, CancellationToken ct)
    {
        const string sql = """
            SELECT u.user_id, u.username, COALESCE(u.email,''), r.role_name,
                   u.is_active, u.password_hash
            FROM cs.app_user u
            JOIN cs.role r ON r.role_id = u.role_id
            WHERE u.email = @email
            """;

        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd  = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("email", email);

        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;

        return new AppUser(
            UserId:       r.GetInt32(0),
            Username:     r.GetString(1),
            Email:        r.GetString(2),
            RoleName:     r.GetString(3),
            IsActive:     r.GetBoolean(4),
            PasswordHash: r.IsDBNull(5) ? null : r.GetString(5)
        );
    }

    // ── Verify password ───────────────────────────────────────────────────────
    public bool VerifyPassword(string plainText, string? hash)
    {
        if (string.IsNullOrEmpty(hash)) return false;
        try { return BCrypt.Net.BCrypt.Verify(plainText, hash); }
        catch { return false; }
    }

    // ── Register new user ─────────────────────────────────────────────────────
    public async Task<(bool Success, string Error)> RegisterAsync(
        string username, string email, string password, CancellationToken ct)
    {
        // Check duplicate
        await using var conn = await _db.CreateConnectionAsync(ct);

        await using (var chk = conn.CreateCommand())
        {
            chk.CommandText = """
                SELECT COUNT(1) FROM cs.app_user
                WHERE username = @u OR email = @e
                """;
            chk.Parameters.AddWithValue("u", username);
            chk.Parameters.AddWithValue("e", email);
            var count = (long)(await chk.ExecuteScalarAsync(ct))!;
            if (count > 0) return (false, "Username or email already exists.");
        }

        string hash = BCrypt.Net.BCrypt.HashPassword(password, workFactor: 12);

        await using var ins = conn.CreateCommand();
        ins.CommandText = """
            INSERT INTO cs.app_user (username, email, role_id, pg_role_name, is_active, password_hash)
            VALUES (@username, @email,
                    (SELECT role_id FROM cs.role WHERE role_name = 'readonly'),
                    'cs_viewer', TRUE, @hash)
            """;
        ins.Parameters.AddWithValue("username", username);
        ins.Parameters.AddWithValue("email",    email);
        ins.Parameters.AddWithValue("hash",     hash);
        await ins.ExecuteNonQueryAsync(ct);

        return (true, "");
    }

    // ── Update password hash ──────────────────────────────────────────────────
    public async Task UpdatePasswordAsync(int userId, string newPassword, CancellationToken ct)
    {
        string hash = BCrypt.Net.BCrypt.HashPassword(newPassword, workFactor: 12);
        await using var conn = await _db.CreateConnectionAsync(ct);
        await using var cmd  = conn.CreateCommand();
        cmd.CommandText = "UPDATE cs.app_user SET password_hash=@h, updated_at=now() WHERE user_id=@id";
        cmd.Parameters.AddWithValue("h",   hash);
        cmd.Parameters.AddWithValue("id",  userId);
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
