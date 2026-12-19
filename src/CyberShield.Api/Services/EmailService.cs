using CyberShield.Api.Auth;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

namespace CyberShield.Api.Services;

public sealed class EmailService
{
    private readonly SmtpSettings _cfg;
    private readonly ILogger<EmailService> _log;

    public EmailService(SmtpSettings cfg, ILogger<EmailService> log)
    {
        _cfg = cfg;
        _log = log;
    }

    public async Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default)
    {
        var message = new MimeMessage();
        message.From.Add(new MailboxAddress(_cfg.FromName, _cfg.From));
        message.To.Add(MailboxAddress.Parse(toEmail));
        message.Subject = subject;
        message.Body    = new TextPart("html") { Text = htmlBody };

        using var client = new SmtpClient();
        await client.ConnectAsync(_cfg.Host, _cfg.Port, SecureSocketOptions.StartTls, ct);
        await client.AuthenticateAsync(_cfg.Username, _cfg.Password, ct);
        await client.SendAsync(message, ct);
        await client.DisconnectAsync(true, ct);

        _log.LogInformation("Email sent to {Email} — {Subject}", toEmail, subject);
    }

    // ── OTP email ─────────────────────────────────────────────────────────────
    public Task SendOtpAsync(string toEmail, string otp, string purpose, CancellationToken ct = default)
    {
        string subject = purpose == "2fa"
            ? "CyberShield — Your 2FA Code"
            : "CyberShield — Password Reset OTP";

        string html = $"""
            <div style="font-family:sans-serif;max-width:480px;margin:auto;background:#1e293b;
                        color:#e2e8f0;padding:2rem;border-radius:8px;">
              <h2 style="color:#38bdf8;margin-top:0">CyberShield</h2>
              <p>Your one-time code is:</p>
              <div style="font-size:2.5rem;font-weight:700;letter-spacing:.3em;
                          text-align:center;padding:1rem;background:#0f172a;
                          border-radius:6px;color:#38bdf8">{otp}</div>
              <p style="color:#94a3b8;font-size:.85rem;margin-top:1.5rem">
                This code expires in <strong>10 minutes</strong>.
                If you did not request this, ignore this email.
              </p>
            </div>
            """;

        return SendAsync(toEmail, subject, html, ct);
    }
}
