using System.Security.Claims;
using CyberShield.Api.Dtos;
using CyberShield.Api.Models;
using CyberShield.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

/// <summary>
/// GET  /api/alerts                        — list alerts (analyst, viewer, admin)
/// PATCH /api/alerts/{id}/status           — transition alert (analyst, admin)
/// </summary>
[ApiController]
[Route("api/alerts")]
[Authorize(Roles = "analyst,viewer,admin")]
public sealed class AlertsController : ControllerBase
{
    private readonly AlertService _svc;

    public AlertsController(AlertService svc) => _svc = svc;

    /// <summary>List alerts. Filter by status (OPEN, ACKNOWLEDGED, CLOSED, FALSE_POSITIVE).</summary>
    [HttpGet]
    [ProducesResponseType(typeof(IReadOnlyList<Alert>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<Alert>>> GetAlerts(
        [FromQuery] string? status = null,
        CancellationToken   ct     = default)
    {
        var alerts = await _svc.GetAlertsAsync(status, ct);
        return Ok(alerts);
    }

    /// <summary>
    /// Transition an alert's status.
    /// Calls the cs.transition_alert() stored procedure atomically,
    /// which writes audit_log and record_history inside PostgreSQL.
    /// Only analyst and admin roles may mutate alerts.
    /// </summary>
    [HttpPatch("{id:guid}/status")]
    [Authorize(Roles = "analyst,admin")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> PatchStatus(
        Guid                id,
        [FromBody]          AlertStatusPatchDto dto,
        CancellationToken   ct = default)
    {
        // Extract the caller's username from the JWT subject claim.
        // This becomes the audit actor inside the stored procedure.
        var actor = User.FindFirstValue(ClaimTypes.Name)
                 ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                 ?? "unknown";

        await _svc.TransitionAlertAsync(id, dto.Status, actor, dto.Note, ct);
        return NoContent();
    }
}
