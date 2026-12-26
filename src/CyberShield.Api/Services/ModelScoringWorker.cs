using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace CyberShield.Api.Services;

/// <summary>Drains completed UNSW ingestion batches from the persistent scoring outbox.</summary>
public sealed class ModelScoringWorker(
    IServiceScopeFactory scopeFactory,
    ILogger<ModelScoringWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var detections = scope.ServiceProvider.GetRequiredService<ModelDetectionService>();
                var didWork = await detections.ProcessNextQueuedBatchAsync(stoppingToken);
                if (didWork)
                    continue;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Automatic model scoring worker iteration failed.");
            }

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }
    }
}
