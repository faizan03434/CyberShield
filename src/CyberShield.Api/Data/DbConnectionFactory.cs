using Npgsql;

namespace CyberShield.Api.Data;

/// <summary>
/// Thin wrapper around NpgsqlDataSource that opens an already-connected
/// NpgsqlConnection. Registered as a singleton so the underlying pool is
/// shared across all requests.
/// </summary>
public sealed class DbConnectionFactory
{
    private readonly NpgsqlDataSource _source;

    public DbConnectionFactory(NpgsqlDataSource source) => _source = source;

    /// <summary>Opens and returns a ready-to-use connection from the pool.</summary>
    public async Task<NpgsqlConnection> CreateConnectionAsync(CancellationToken ct = default)
    {
        return await _source.OpenConnectionAsync(ct);
    }
}
