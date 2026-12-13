namespace CyberShield.Api.Models;

public sealed class Alert
{
    public Guid AlertId { get; init; }
    public int RuleId { get; init; }
    public string? RuleName { get; init; }
    public int Severity { get; init; }
    public string Status { get; init; } = "";
    public DateTimeOffset WindowStart { get; init; }
    public DateTimeOffset WindowEnd { get; init; }
    public string? Summary { get; init; }
    public int? AssignedTo { get; init; }
    public DateTimeOffset? AcknowledgedAt { get; init; }
    public DateTimeOffset? ClosedAt { get; init; }
    public string? ResolutionNote { get; init; }
    public long EvidenceCount { get; init; }
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset UpdatedAt { get; init; }
}
