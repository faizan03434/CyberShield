using CyberShield.Api.Auth;
using CyberShield.Api.Dtos;
using CyberShield.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

/// <summary>
/// POST /api/auth/login
/// Issues a JWT for demo users.  Password check is a simple fixed
/// demo password ("Password1!") — replace with bcrypt in production.
/// </summary>
[ApiController]
[Route("api/auth")]
public sealed class AuthController : ControllerBase
{
    private const string DemoPassword = "adminPassword1!";

    private readonly UserService    _users;
    private readonly JwtTokenService _jwt;

    public AuthController(UserService users, JwtTokenService jwt)
    {
        _users = users;
        _jwt   = jwt;
    }

    /// <summary>Authenticate and receive a JWT.</summary>
    [HttpPost("login")]
    [ProducesResponseType(typeof(TokenResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Login(
        [FromBody] LoginDto dto,
        CancellationToken ct)
    {
        // Fixed demo password — not for production.
        if (dto.Password != DemoPassword)
            return Unauthorized(new { message = "Invalid credentials." });

        var user = await _users.FindUserAsync(dto.Username, ct);
        if (user is null || !user.IsActive)
            return Unauthorized(new { message = "Invalid credentials." });

        var (token, expiresAt) = _jwt.Issue(user.Username, user.RoleName);

        return Ok(new TokenResponseDto
        {
            Token     = token,
            ExpiresAt = expiresAt,
            Role      = user.RoleName,
        });
    }
}
