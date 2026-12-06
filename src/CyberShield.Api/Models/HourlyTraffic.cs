namespace CyberShield.Api.Models;

public sealed class HourlyTraffic
{
    public DateTimeOffset HourBucket { get; init; }
    public string? Protocol { get; init; }
    public long FlowCount { get; init; }
    public long TotalSrcBytes { get; init; }
    public long TotalDstBytes { get; init; }
    public long TotalBytes { get; init; }
    public long UniqueSrcIps { get; init; }
    public long UniqueDstIps { get; init; }
    public long UniqueIpPairs { get; init; }
}
