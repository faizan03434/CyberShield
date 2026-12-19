using CyberShield.Api.Auth;
using CyberShield.Api.Dtos;
using CyberShield.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

/// <summary>
/// Authentication endpoints:
///   POST /api/auth/login            — step-1 login (returns JWT or requires2fa)
///   POST /api/auth/login/2fa        — step-2 OTP verify → JWT
///   POST /api/auth/register         — new user registration
///   POST /api/auth/forgot-password  — send OTP to email
///   POST /api/auth/verify-otp       — validate OTP
///   POST /api/auth/reset-password   — set new password after OTP verify
/// </summary>
[ApiController]
[Route("api/auth")]
public sealed class AuthController : ControllerBase
{
    private readonly UserService     _users;
    private readonly JwtTokenService _jwt;
    private readonly OtpService      _otp;
    private readonly EmailService    _email;

    public AuthController(
        UserService users, JwtTokenService jwt,
        OtpService otp, EmailService email)
    {
        _users = users; _jwt = jwt; _otp = otp; _email = email;
    }

    // ── POST /api/auth/login ──────────────────────────────────────────────────
    [HttpPost("login")]
    [ProducesResponseType(typeof(TokenResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Login([FromBody] LoginDto dto, CancellationToken ct)
    {
        var user = await _users.FindUserAsync(dto.Username, ct);
        if (user is null || !user.IsActive)
            return Unauthorized(new { message = "Invalid credentials." });

        // BCrypt hash check OR demo-password fallback for seeded users (no hash yet)
        bool ok = _users.VerifyPassword(dto.Password, user.PasswordHash)
               || (user.PasswordHash is null && dto.Password == "Password1!");
        if (!ok)
            return Unauthorized(new { message = "Invalid credentials." });

        // If user has an email → trigger 2FA OTP
        if (!string.IsNullOrEmpty(user.Email))
        {
            string otp2fa = _otp.Generate("2fa", user.Email);
            try
            {
                await _email.SendOtpAsync(user.Email, otp2fa, "2fa", ct);
                return Ok(new { requires2fa = true, email = Mask(user.Email) });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[2FA email error] {ex.Message}");
                // Dev fallback: return OTP in response when SMTP not configured
                return Ok(new { requires2fa = true, email = Mask(user.Email), devOtp = otp2fa });
            }
        }

        // No email → issue JWT directly (seeded users)
        var (token, expiresAt) = _jwt.Issue(user.Username, user.RoleName);
        return Ok(new TokenResponseDto { Token = token, ExpiresAt = expiresAt, Role = user.RoleName });
    }

    // ── POST /api/auth/login/2fa ──────────────────────────────────────────────
    [HttpPost("login/2fa")]
    public async Task<IActionResult> Login2fa([FromBody] TwoFactorLoginDto dto, CancellationToken ct)
    {
        var user = await _users.FindUserAsync(dto.Username, ct);
        if (user is null || !user.IsActive || string.IsNullOrEmpty(user.Email))
            return Unauthorized(new { message = "Invalid request." });

        bool ok = _users.VerifyPassword(dto.Password, user.PasswordHash)
               || (user.PasswordHash is null && dto.Password == "Password1!");
        if (!ok)
            return Unauthorized(new { message = "Invalid credentials." });

        if (!_otp.Validate("2fa", user.Email, dto.Otp))
            return Unauthorized(new { message = "Invalid or expired OTP." });

        var (token, expiresAt) = _jwt.Issue(user.Username, user.RoleName);
        return Ok(new TokenResponseDto { Token = token, ExpiresAt = expiresAt, Role = user.RoleName });
    }

    // ── POST /api/auth/register ───────────────────────────────────────────────
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterDto dto, CancellationToken ct)
    {
        var (success, error) = await _users.RegisterAsync(dto.Username, dto.Email, dto.Password, ct);
        if (!success) return BadRequest(new { message = error });
        return Ok(new { message = "Account created. You can now log in." });
    }

    // ── POST /api/auth/forgot-password ────────────────────────────────────────
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordDto dto, CancellationToken ct)
    {
        var user = await _users.FindUserByEmailAsync(dto.Email, ct);

        // Always 200 — prevents user enumeration
        if (user is null || !user.IsActive)
            return Ok(new { message = "If that email is registered, an OTP has been sent." });

        string otp = _otp.Generate("forgot", dto.Email);
        try
        {
            await _email.SendOtpAsync(dto.Email, otp, "forgot", ct);
            return Ok(new { message = "If that email is registered, an OTP has been sent." });
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[Forgot email error] {ex.Message}");
            return Ok(new { message = "If that email is registered, an OTP has been sent.", devOtp = otp });
        }
    }

    // ── POST /api/auth/verify-otp ─────────────────────────────────────────────
    [HttpPost("verify-otp")]
    public IActionResult VerifyOtp([FromBody] VerifyOtpDto dto)
    {
        if (!_otp.Validate(dto.Purpose, dto.Email, dto.Otp))
            return BadRequest(new { message = "Invalid or expired OTP." });

        if (dto.Purpose == "forgot")
        {
            string resetToken = _otp.Generate("reset_token", dto.Email);
            return Ok(new { message = "OTP verified.", resetToken });
        }
        return Ok(new { message = "OTP verified." });
    }

    // ── POST /api/auth/reset-password ─────────────────────────────────────────
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordDto dto, CancellationToken ct)
    {
        if (!_otp.Validate("reset_token", dto.Email, dto.Token))
            return BadRequest(new { message = "Invalid or expired reset token." });

        var user = await _users.FindUserByEmailAsync(dto.Email, ct);
        if (user is null) return BadRequest(new { message = "User not found." });

        await _users.UpdatePasswordAsync(user.UserId, dto.NewPassword, ct);
        return Ok(new { message = "Password updated successfully." });
    }

    // ── Helper ────────────────────────────────────────────────────────────────
    private static string Mask(string email)
    {
        int at = email.IndexOf('@');
        if (at <= 1) return email;
        return email[0] + "***" + email[at..];
    }
}
