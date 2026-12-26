using System.ComponentModel.DataAnnotations;

namespace CyberShield.Api.Dtos;

public sealed record UserProfileDto(
    string Username,
    string Email,
    string? FullName,
    string? Department,
    string? Institution,
    string Role);

public sealed class UpdateUserProfileDto
{
    [EmailAddress]
    [StringLength(255)]
    public string Email { get; init; } = "";

    [StringLength(150)]
    public string? FullName { get; init; }

    [StringLength(150)]
    public string? Department { get; init; }

    [StringLength(150)]
    public string? Institution { get; init; }
}

public sealed class ChangePasswordDto
{
    [Required]
    public string CurrentPassword { get; init; } = "";

    [Required]
    [MinLength(12)]
    [MaxLength(128)]
    public string NewPassword { get; init; } = "";
}

public sealed record NotificationPreferenceDto(
    string Key,
    string Label,
    string Description,
    bool Enabled);

public sealed class SaveNotificationPreferencesDto
{
    [Required]
    public Dictionary<string, bool> Preferences { get; init; } = new();
}
