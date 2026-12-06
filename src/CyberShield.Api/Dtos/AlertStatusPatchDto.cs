using System.ComponentModel.DataAnnotations;

namespace CyberShield.Api.Dtos;

public sealed class AlertStatusPatchDto
{
    [Required]
    public string Status { get; init; } = "";

    /// <summary>Optional free-text note stored on the alert (e.g. reason for closing).</summary>
    public string? Note { get; init; }
}
