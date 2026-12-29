using CyberShield.Api.Auth;
using CyberShield.Api.Dtos;
using CyberShield.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace CyberShield.Api.Controllers;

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

    [HttpPost("login")]
    [ProducesResponseType(typeof(TokenResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Login([FromBody] LoginDto dto, CancellationToken ct)
    {
        var user = await _users.FindUserAsync(dto.Username, ct);
        if (user is null || !user.IsActive)
            return Unauthorized(new { message = "Invalid credentials." });

        bool ok = _users.VerifyPassword(dto.Password, user.PasswordHash);
        if (!ok)
            return Unauthorized(new { message = "Invalid credentials." });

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
                // Dev fallback: return OTP in response when SMTP is not configured.
                // In production, configure real SMTP credentials via environment variables.
                var env = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") ?? "Production";
                if (env == "Development")
                    return Ok(new { requires2fa = true, email = Mask(user.Email), devOtp = otp2fa });

                return StatusCode(StatusCodes.Status503ServiceUnavailable,
                    new { message = "OTP delivery is unavailable. Try again later." });
            }
        }

        var (token, expiresAt) = _jwt.Issue(user.Username, user.RoleName);
        return Ok(new TokenResponseDto { Token = token, ExpiresAt = expiresAt, Role = JwtTokenService.ToRoleClaim(user.RoleName) });
    }

    [HttpPost("login/2fa")]
    public async Task<IActionResult> Login2fa([FromBody] TwoFactorLoginDto dto, CancellationToken ct)
    {
        var user = await _users.FindUserAsync(dto.Username, ct);
        if (user is null || !user.IsActive || string.IsNullOrEmpty(user.Email))
            return Unauthorized(new { message = "Invalid request." });

        bool ok = _users.VerifyPassword(dto.Password, user.PasswordHash);
        if (!ok)
            return Unauthorized(new { message = "Invalid credentials." });

        if (!_otp.Validate("2fa", user.Email, dto.Otp))
            return Unauthorized(new { message = "Invalid or expired OTP." });

        var (token, expiresAt) = _jwt.Issue(user.Username, user.RoleName);
        return Ok(new TokenResponseDto { Token = token, ExpiresAt = expiresAt, Role = JwtTokenService.ToRoleClaim(user.RoleName) });
    }

    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterDto dto, CancellationToken ct)
    {
        var (success, error) = await _users.RegisterAsync(dto.Username, dto.Email, dto.Password, ct);
        if (!success) return BadRequest(new { message = error });
        return Ok(new { message = "Account created. You can now log in." });
    }

    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordDto dto, CancellationToken ct)
    {
        var user = await _users.FindUserByEmailAsync(dto.Email, ct);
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
            // Keep account-enumeration behavior consistent, and never return
            // a password-reset code in an API response when SMTP is unavailable.
            return Ok(new { message = "If that email is registered, an OTP has been sent." });
        }
    }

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

    private static string Mask(string email)
    {
        int at = email.IndexOf('@');
        if (at <= 1) return email;
        return email[0] + "***" + email[at..];
    }
}
