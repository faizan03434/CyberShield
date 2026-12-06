using System.ComponentModel.DataAnnotations;

namespace CyberShield.Api.Dtos;

public sealed class LoginDto
{
    [Required] public string Username { get; init; } = "";
    [Required] public string Password { get; init; } = "";
}

public sealed class TokenResponseDto
{
    public string Token { get; init; } = "";
    public DateTimeOffset ExpiresAt { get; init; }
    public string Role { get; init; } = "";
}
