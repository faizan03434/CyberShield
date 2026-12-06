namespace CyberShield.Api.Auth;

public sealed class SmtpSettings
{
    public string Host     { get; init; } = "smtp.gmail.com";
    public int    Port     { get; init; } = 587;
    public string Username { get; init; } = "";
    public string Password { get; init; } = "";
    public string From     { get; init; } = "";
    public string FromName { get; init; } = "CyberShield";
}
