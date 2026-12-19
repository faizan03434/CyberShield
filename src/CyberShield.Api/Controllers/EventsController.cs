using CyberShield.Api.Dtos;
using CyberShield.Api.Models;
using CyberShield.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Net;

namespace CyberShield.Api.Controllers;

/// <summary>
/// GET /api/events
/// Returns a paged list of network_event rows filtered by optional time range.
/// Accessible to analyst and viewer roles.
/// </summary>
[ApiController]
[Route("api/events")]
[Authorize(Roles = "analyst,viewer,admin")]
public sealed class EventsController : ControllerBase
{
    private readonly EventService _svc;

    public EventsController(EventService svc) => _svc = svc;

    /// <summary>
    /// Query network events with optional time-range filter and pagination.
    /// </summary>
    /// <param name="from">UTC start of time range (ISO-8601). Defaults to 24 h ago.</param>
    /// <param name="to">UTC end of time range (ISO-8601). Defaults to now.</param>
    /// <param name="page">1-based page number. Default 1.</param>
    /// <param name="pageSize">Rows per page (1–1000). Default 100.</param>
    [HttpGet]
    [ProducesResponseType(typeof(PagedResult<NetworkEvent>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<NetworkEvent>>> GetEvents(
        [FromQuery] DateTimeOffset? from     = null,
        [FromQuery] DateTimeOffset? to       = null,
        [FromQuery] int             page     = 1,
        [FromQuery] int             pageSize = 100,
        [FromQuery] string?          search   = null,
        CancellationToken           ct       = default)
    {
        if (!string.IsNullOrWhiteSpace(search))
        {
            var address = search.Split('/')[0];
            if (!IPAddress.TryParse(address, out _)) return BadRequest(new { message = "Search must be a valid IPv4 or IPv6 address." });
        }
        var result = await _svc.GetEventsAsync(from, to, page, pageSize, search, ct);
        return Ok(result);
    }
}
