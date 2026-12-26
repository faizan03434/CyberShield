using Npgsql;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;

namespace CyberShield.Api.Data;

/// <summary>
/// Thin wrapper around NpgsqlDataSource that opens an already-connected
/// NpgsqlConnection. Registered as a singleton so the underlying pool is
/// shared across all requests.
/// </summary>
public sealed class DbConnectionFactory
{
    private readonly NpgsqlDataSource _source;
    private readonly IHttpContextAccessor _httpContextAccessor;

    public DbConnectionFactory(NpgsqlDataSource source, IHttpContextAccessor httpContextAccessor)
    {
        _source = source;
        _httpContextAccessor = httpContextAccessor;
    }

    /// <summary>Opens and returns a ready-to-use connection from the pool.</summary>
    public async Task<NpgsqlConnection> CreateConnectionAsync(CancellationToken ct = default)
    {
        var connection = await _source.OpenConnectionAsync(ct);
        try
        {
            var context = _httpContextAccessor.HttpContext;
            var path = context?.Request.Path ?? PathString.Empty;
            var role = context is null
                ? "cs_admin" // Internal hosted workers use their dedicated service role.
                : path.StartsWithSegments("/api/auth")
                    ? "cs_auth"
                    : context.User.IsInRole("admin") ? "cs_admin"
                    : context.User.IsInRole("analyst") ? "cs_analyst"
                    : "cs_viewer";
            var username = context?.User.FindFirstValue(ClaimTypes.Name)
                        ?? context?.User.FindFirstValue(ClaimTypes.NameIdentifier)
                        ?? context?.User.FindFirstValue("sub")
                        ?? string.Empty;

            await using (var roleCommand = connection.CreateCommand())
            {
                roleCommand.CommandText = "SET ROLE " + role;
                await roleCommand.ExecuteNonQueryAsync(ct);
            }
            await using (var contextCommand = connection.CreateCommand())
            {
                contextCommand.CommandText = "SELECT set_config('app.username', @username, false)";
                contextCommand.Parameters.AddWithValue("username", username);
                await contextCommand.ExecuteScalarAsync(ct);
            }
            return connection;
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }
}
