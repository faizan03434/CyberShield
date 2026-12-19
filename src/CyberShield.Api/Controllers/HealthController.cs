using CyberShield.Api.Data;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

/// <summary>
/// GET /api/health
/// Returns database connectivity status. No auth required so the
/// dashboard can poll it even before the user logs in.
/// </summary>
[ApiController]
[Route("api/health")]
public sealed class HealthController : ControllerBase
{
    private readonly DbConnectionFactory _db;

    public HealthController(DbConnectionFactory db) => _db = db;

    [HttpGet]
    [ProducesResponseType(typeof(HealthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(HealthResponse), StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        try
        {
            await using var conn = await _db.CreateConnectionAsync(ct);
            await using var cmd  = conn.CreateCommand();
            cmd.CommandText = "SELECT 1";
            await cmd.ExecuteScalarAsync(ct);

            return Ok(new HealthResponse(true, "Connected"));
        }
        catch (Exception ex)
        {
            return StatusCode(503, new HealthResponse(false, ex.Message));
        }
    }
}

public sealed record HealthResponse(bool Connected, string Message);
