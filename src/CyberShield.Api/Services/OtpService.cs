using System.Collections.Concurrent;

namespace CyberShield.Api.Services;

/// <summary>
/// In-memory OTP store. Each entry expires after 10 minutes.
/// Key = "purpose:email"  (e.g. "forgot:user@x.com" or "2fa:user@x.com")
/// </summary>
public sealed class OtpService
{
    private record OtpEntry(string Code, DateTime ExpiresAt);
    private readonly ConcurrentDictionary<string, OtpEntry> _store = new();

    // ── Generate & store ──────────────────────────────────────────────────────
    public string Generate(string purpose, string email)
    {
        // 6-digit numeric OTP
        string otp = Random.Shared.Next(100_000, 999_999).ToString();
        string key = Key(purpose, email);
        _store[key] = new OtpEntry(otp, DateTime.UtcNow.AddMinutes(10));
        return otp;
    }

    // ── Validate (single-use) ─────────────────────────────────────────────────
    public bool Validate(string purpose, string email, string code)
    {
        string key = Key(purpose, email);
        if (!_store.TryGetValue(key, out var entry)) return false;
        if (DateTime.UtcNow > entry.ExpiresAt)       { _store.TryRemove(key, out _); return false; }
        if (entry.Code != code)                       return false;

        _store.TryRemove(key, out _); // single-use
        return true;
    }

    private static string Key(string purpose, string email) =>
        $"{purpose}:{email.ToLowerInvariant()}";
}
