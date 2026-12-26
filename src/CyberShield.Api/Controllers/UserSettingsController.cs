using CyberShield.Api.Dtos;
using CyberShield.Api.Services;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Npgsql;

namespace CyberShield.Api.Controllers;

[ApiController]
[Route("api/settings")]
[Authorize]
public sealed class UserSettingsController(
    UserSettingsService settings,
    UserService users) : ControllerBase
{
    private string CurrentUsername =>
        User.FindFirstValue(ClaimTypes.Name)
        ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub)
        ?? User.Identity?.Name
        ?? "";

    [HttpGet("profile")]
    public async Task<IActionResult> GetProfile(CancellationToken ct)
    {
        var profile = await settings.GetProfileAsync(CurrentUsername, ct);
        return profile is null ? NotFound() : Ok(profile);
    }

    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile(
        [FromBody] UpdateUserProfileDto request, CancellationToken ct)
    {
        try
        {
            var updated = await settings.UpdateProfileAsync(CurrentUsername, request, ct);
            if (!updated) return NotFound();
            return Ok(await settings.GetProfileAsync(CurrentUsername, ct));
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            return Conflict(new { message = "That email address is already in use." });
        }
    }

    [HttpPut("password")]
    public async Task<IActionResult> ChangePassword(
        [FromBody] ChangePasswordDto request, CancellationToken ct)
    {
        var user = await users.FindUserAsync(CurrentUsername, ct);
        if (user is null || !user.IsActive) return NotFound();
        if (!users.VerifyPassword(request.CurrentPassword, user.PasswordHash))
            return BadRequest(new { message = "Current password is incorrect." });
        await users.UpdatePasswordAsync(user.UserId, request.NewPassword, ct);
        return NoContent();
    }

    [HttpGet("notifications")]
    public async Task<IActionResult> GetNotifications(CancellationToken ct) =>
        Ok(await settings.GetPreferencesAsync(CurrentUsername, ct));

    [HttpPut("notifications")]
    public async Task<IActionResult> SaveNotifications(
        [FromBody] SaveNotificationPreferencesDto request, CancellationToken ct)
    {
        try
        {
            var saved = await settings.SavePreferencesAsync(CurrentUsername, request.Preferences, ct);
            return saved ? Ok(await settings.GetPreferencesAsync(CurrentUsername, ct)) : NotFound();
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }
}
