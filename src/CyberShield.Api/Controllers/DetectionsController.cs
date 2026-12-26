using CyberShield.Api.Dtos;
using CyberShield.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

[ApiController]
[Route("api/detections")]
[Authorize(Roles = "analyst,admin")]
public sealed class DetectionsController(ModelDetectionService detections) : ControllerBase
{
    [HttpGet("model-health")]
    [ProducesResponseType(typeof(ModelServiceHealthDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> GetModelHealth(CancellationToken ct)
    {
        try
        {
            var health = await detections.GetModelHealthAsync(ct);
            return health is null ? StatusCode(503, new { message = "Model service is not ready." }) : Ok(health);
        }
        catch (HttpRequestException)
        {
            return StatusCode(503, new { message = "Model service is unavailable." });
        }
    }

    [HttpPost("score")]
    [ProducesResponseType(typeof(DetectionResultDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> ScoreEvent(
        [FromBody] ScoreNetworkEventDto request,
        CancellationToken ct)
    {
        try
        {
            var actor = User.Identity?.Name ?? "unknown";
            var result = await detections.ScoreEventAsync(
                request.EventId, request.EventTime, actor, ct);
            return result is null
                ? NotFound(new { message = "Network event was not found." })
                : Ok(result);
        }
        catch (HttpRequestException)
        {
            return StatusCode(503, new { message = "Model service is unavailable." });
        }
    }
}
