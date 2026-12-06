namespace CyberShield.Api.Auth;

// Sealed record so Program.cs can use `with` expressions to override SecretKey
// from an environment variable without mutating the config-bound instance.
public sealed record JwtSettings
{
    public string Issuer { get; init; } = "CyberShield";
    public string Audience { get; init; } = "CyberShield";
    public string SecretKey { get; init; } = "";
    public int ExpiryMinutes { get; init; } = 60;
}
