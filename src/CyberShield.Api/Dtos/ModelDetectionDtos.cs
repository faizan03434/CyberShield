using System.ComponentModel.DataAnnotations;

namespace CyberShield.Api.Dtos;

public sealed class ScoreNetworkEventDto
{
    [Required]
    public Guid EventId { get; init; }

    [Required]
    public DateTimeOffset EventTime { get; init; }
}

public sealed record ModelPredictionDto(
    int PredictedLabel,
    double AttackProbability,
    double DecisionThreshold,
    string ModelVersion);

public sealed record ModelPredictionBatchDto(List<ModelPredictionDto> Predictions);

public sealed record DetectionResultDto(
    Guid EventId,
    DateTimeOffset EventTime,
    int PredictedLabel,
    double AttackProbability,
    double DecisionThreshold,
    string ModelVersion,
    Guid? AlertId,
    bool AlreadyScored);

public sealed record ModelServiceHealthDto(
    bool Ready,
    string ModelVersion,
    double Threshold,
    int FeatureCount);
