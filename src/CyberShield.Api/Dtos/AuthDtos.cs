using System.ComponentModel.DataAnnotations;

namespace CyberShield.Api.Dtos;

public sealed class RegisterDto
{
    [Required] public string Username { get; init; } = "";
    [Required, EmailAddress] public string Email { get; init; } = "";
    [Required, MinLength(6)] public string Password { get; init; } = "";
}

public sealed class ForgotPasswordDto
{
    [Required, EmailAddress] public string Email { get; init; } = "";
}

public sealed class VerifyOtpDto
{
    [Required, EmailAddress] public string Email { get; init; } = "";
    [Required] public string Otp   { get; init; } = "";
    [Required] public string Purpose { get; init; } = ""; // "forgot" or "2fa"
}

public sealed class ResetPasswordDto
{
    [Required, EmailAddress] public string Email    { get; init; } = "";
    [Required] public string Token    { get; init; } = "";
    [Required, MinLength(6)] public string NewPassword { get; init; } = "";
}

public sealed class TwoFactorLoginDto
{
    [Required] public string Username { get; init; } = "";
    [Required] public string Password { get; init; } = "";
    [Required] public string Otp      { get; init; } = "";
}
