namespace CyberShield.Api.Models;

public sealed class NetworkEvent
{
    public Guid EventId { get; init; }
    public DateTimeOffset EventTime { get; init; }
    public string SrcIp { get; init; } = "";
    public string DstIp { get; init; } = "";
    public int? SrcPort { get; init; }
    public int? DstPort { get; init; }
    public string? Protocol { get; init; }
    public decimal? DurationSec { get; init; }
    public long? SrcBytes { get; init; }
    public long? DstBytes { get; init; }
    public long? TotalBytes { get; init; }
    public int? SrcPkts { get; init; }
    public int? DstPkts { get; init; }
    public string? Service { get; init; }
    public string? State { get; init; }
    // Evaluation-only labels — returned in API response for demo purposes,
    // never used as detection inputs.
    public string? DatasetLabel { get; init; }
    public string? AttackCategory { get; init; }
    public int? BatchId { get; init; }
}
