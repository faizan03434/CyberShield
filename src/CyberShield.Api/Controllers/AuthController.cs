using CyberShield.Api.Auth;
using CyberShield.Api.Dtos;
using CyberShield.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController : ControllerBase
{
    private readonly UserService  _users;
    private readonly JwtTokenService _jwt;
    private readonly OtpService   _otp;
    private readonly EmailService _email;

    public AuthController(
        UserService users, JwtTokenService jwt,
        OtpService otp, EmailService email)
    {
        _users = users; _jwt = jwt; _otp = otp; _email = email;
    }

    // ── POST /api/auth/login ──────────────────────────────────────────────────
    /// <summary>
    /// Step 1 of login. Returns { requires2fa: true } if 2FA is enabled,
    /// otherwise returns a JWT directly.
    /// </summary>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginDto dto, CancellationToken ct)
    {
        var user = await _users.FindUserAsync(dto.Username, ct);
        if (user is null || !user.IsActive)
            return Unauthorized(new { message = "Invalid credentials." });

        // Password check: bcrypt hash OR fallback demo password for seeded users
        bool passwordOk = _users.VerifyPassword(dto.Password, user.PasswordHash)
                       || (user.PasswordHash is null && dto.Password == "Password1!");

        if (!passwordOk)
            return Unauthorized(new { message = "Invalid credentials." });

        // If email is set → send 2FA OTP and ask frontend for it
        if (!string.IsNullOrEmpty(user.Email))
        {
            string otp2fa = _otp.Generate("2fa", user.Email);
            try
            {
                await _email.SendOtpAsync(user.Email, otp2fa, "2fa", ct);
            }
            catch (Exception ex)
            {
                // Log but don't block login if email fails in dev
                Console.WriteLine($"[2FA email error] {ex.Message}");
                // For dev: return OTP in response so you can test without SMTP
                return Ok(new { requires2fa = true, email = Mask(user.Email), devOtp = otp2fa });
            }
            return Ok(new { requires2fa = true, email = Mask(user.Email) });
        }

        // No email → issue JWT directly (seeded users without email)
        var (token, expiresAt) = _jwt.Issue(user.Username, user.RoleName);
        return Ok(new TokenResponseDto { Token = token, ExpiresAt = expiresAt, Role = user.RoleName });
    }

    // ── POST /api/auth/login/2fa ──────────────────────────────────────────────
    /// <summary>Step 2: submit the 2FA OTP to get the JWT.</summary>
    [HttpPost("login/2fa")]
    public async Task<IActionResult> Login2fa([FromBody] TwoFactorLoginDto dto, CancellationToken ct)
    {
        var user = await _users.FindUserAsync(dto.Username, ct);
        if (user is null || !user.IsActive || string.IsNullOrEmpty(user.Email))
            return Unauthorized(new { message = "Invalid request." });

        bool passwordOk = _users.VerifyPassword(dto.Password, user.PasswordHash)
                       || (user.PasswordHash is null && dto.Password == "Password1!");
        if (!passwordOk)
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
        var (ok, err) = await _users.RegisterAsync(dto.Username, dto.Email, dto.Password, ct);
        if (!ok) return BadRequest(new { message = err });
        return Ok(new { message = "Account created. You can now log in." });
    }

    // ── POST /api/auth/forgot-password ───────────────────────────────────────
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordDto dto, CancellationToken ct)
    {
        var user = await _users.FindUserByEmailAsync(dto.Email, ct);

        // Always return 200 to prevent user enumeration
        if (user is null || !user.IsActive)
            return Ok(new { message = "If that email is registered, an OTP has been sent." });

        string otp = _otp.Generate("forgot", dto.Email);
        try
        {
            await _email.SendOtpAsync(dto.Email, otp, "forgot", ct);
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[Forgot email error] {ex.Message}");
            // Dev mode: return OTP so you can test
            return Ok(new { message = "If that email is registered, an OTP has been sent.", devOtp = otp });
        }

        return Ok(new { message = "If that email is registered, an OTP has been sent." });
    }

    // ── POST /api/auth/verify-otp ─────────────────────────────────────────────
    [HttpPost("verify-otp")]
    public IActionResult VerifyOtp([FromBody] VerifyOtpDto dto)
    {
        bool valid = _otp.Validate(dto.Purpose, dto.Email, dto.Otp);
        if (!valid) return BadRequest(new { message = "Invalid or expired OTP." });

        // For forgot-password: generate a short-lived reset token and re-store it
        // so the reset-password step can verify it.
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
        bool valid = _otp.Validate("reset_token", dto.Email, dto.Token);
        if (!valid) return BadRequest(new { message = "Invalid or expired reset token." });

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
