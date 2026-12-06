using CyberShield.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

/// <summary>
/// GET /api/audit/verify — verify SHA-256 hash chain integrity (admin only)
/// </summary>
[ApiController]
[Route("api/audit")]
[Authorize(Roles = "admin")]
public sealed class AuditController : ControllerBase
{
    private readonly AuditService _svc;

    public AuditController(AuditService svc) => _svc = svc;

    /// <summary>
    /// Walks every cs.audit_log row and recomputes its SHA-256 hash.
    /// Returns intact=true when no broken links are found.
    /// Restricted to admin role because the hash chain reveals all actor names.
    /// </summary>
    [HttpGet("verify")]
    [ProducesResponseType(typeof(AuditVerifyResult), StatusCodes.Status200OK)]
    public async Task<ActionResult<AuditVerifyResult>> Verify(CancellationToken ct = default)
    {
        var result = await _svc.VerifyChainAsync(ct);
        // 200 either way; the caller reads result.Intact for the verdict.
        return Ok(result);
    }
}
