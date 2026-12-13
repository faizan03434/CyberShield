using CyberShield.Api.Models;
using CyberShield.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

/// <summary>
/// GET /api/stats/hourly   — hourly traffic from materialized view
/// GET /api/stats/refresh  — view freshness from cs.v_refresh_status
/// </summary>
[ApiController]
[Route("api/stats")]
[Authorize(Roles = "analyst,viewer,admin")]
public sealed class StatsController : ControllerBase
{
    private readonly StatsService _svc;

    public StatsController(StatsService svc) => _svc = svc;

    /// <summary>
    /// Hourly traffic aggregates from cs.mv_hourly_traffic.
    /// Defaults to the last 24 hours when no range is supplied.
    /// </summary>
    [HttpGet("hourly")]
    [ProducesResponseType(typeof(IReadOnlyList<HourlyTraffic>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<HourlyTraffic>>> GetHourly(
        [FromQuery] DateTimeOffset? from = null,
        [FromQuery] DateTimeOffset? to   = null,
        [FromQuery] bool all = false,
        CancellationToken           ct   = default)
    {
        var rows = await _svc.GetHourlyTrafficAsync(from, to, all, ct);
        return Ok(rows);
    }

    /// <summary>Materialized-view freshness metadata from cs.v_refresh_status.</summary>
    [HttpGet("refresh")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetRefreshStatus(CancellationToken ct = default)
    {
        var rows = await _svc.GetRefreshStatusAsync(ct);
        return Ok(rows);
    }
}
