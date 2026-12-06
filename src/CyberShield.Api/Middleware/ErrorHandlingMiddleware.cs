using System.Net;
using System.Text.Json;
using Npgsql;

namespace CyberShield.Api.Middleware;

/// <summary>
/// Global exception handler: maps known exception types to HTTP status codes
/// and returns a consistent JSON error envelope.
/// In Development the full exception message and type are included so you can
/// diagnose problems without reading server logs.
/// </summary>
public sealed class ErrorHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ErrorHandlingMiddleware> _logger;
    private readonly IWebHostEnvironment _env;

    public ErrorHandlingMiddleware(
        RequestDelegate next,
        ILogger<ErrorHandlingMiddleware> logger,
        IWebHostEnvironment env)
    {
        _next   = next;
        _logger = logger;
        _env    = env;
    }

    public async Task InvokeAsync(HttpContext ctx)
    {
        try
        {
            await _next(ctx);
        }
        catch (Exception ex)
        {
            await HandleExceptionAsync(ctx, ex);
        }
    }

    private async Task HandleExceptionAsync(HttpContext ctx, Exception ex)
    {
        int    statusCode;
        string message;
        string? detail = null;

        switch (ex)
        {
            case InvalidOperationException ioe
                when ioe.Message.Contains("Illegal alert transition")
                  || ioe.Message.Contains("does not exist"):
                statusCode = (int)HttpStatusCode.BadRequest;
                message    = ioe.Message;
                _logger.LogWarning("Business rule violation: {Message}", ioe.Message);
                break;

            case PostgresException pe:
                _logger.LogError(pe,
                    "PostgreSQL error SqlState={SqlState} Message={Message}",
                    pe.SqlState, pe.MessageText);
                statusCode = (int)HttpStatusCode.InternalServerError;
                message    = "A database error occurred.";
                // In Development expose the real Postgres message so you can
                // see exactly which table/column/schema is missing.
                if (_env.IsDevelopment())
                    detail = $"[{pe.SqlState}] {pe.MessageText}";
                break;

            // Connection-level failures (DB not running, wrong host/port, etc.)
            case NpgsqlException ne:
                _logger.LogError(ne, "Npgsql connection error: {Message}", ne.Message);
                statusCode = (int)HttpStatusCode.InternalServerError;
                message    = "Could not connect to the database.";
                if (_env.IsDevelopment())
                    detail = ne.Message;
                break;

            case OperationCanceledException:
                statusCode = 499;
                message    = "Request cancelled.";
                break;

            default:
                _logger.LogError(ex, "Unhandled exception: {Type} {Message}",
                    ex.GetType().Name, ex.Message);
                statusCode = (int)HttpStatusCode.InternalServerError;
                message    = "An unexpected error occurred.";
                if (_env.IsDevelopment())
                    detail = $"{ex.GetType().Name}: {ex.Message}";
                break;
        }

        ctx.Response.StatusCode  = statusCode;
        ctx.Response.ContentType = "application/json";

        var payload = new
        {
            status  = statusCode,
            message,
            detail,          // null in Production; real error in Development
            traceId = ctx.TraceIdentifier,
        };

        await ctx.Response.WriteAsync(
            JsonSerializer.Serialize(payload,
                new JsonSerializerOptions { DefaultIgnoreCondition =
                    System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull }));
    }
}
