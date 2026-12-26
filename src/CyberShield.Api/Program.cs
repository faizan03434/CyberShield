using System.Text;
using CyberShield.Api.Auth;
using CyberShield.Api.Data;
using CyberShield.Api.Middleware;
using CyberShield.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

// ── Configuration ─────────────────────────────────────────────────────────────
// Priority order for connection string:
//   1. CONNECTIONSTRINGS__DEFAULTCONNECTION env var (Docker / CI)
//   2. Individual POSTGRES_* env vars (local dev with .env loaded by shell)
//   3. appsettings.json / appsettings.Development.json literal values
//
// POSTGRES_* vars are NOT automatically read by .NET configuration; we
// build the connection string explicitly so `dotnet run` works after
// `export $(cat .env | xargs)` or equivalent.

string connStr;

var pgHost     = Environment.GetEnvironmentVariable("POSTGRES_HOST");
var pgPort     = Environment.GetEnvironmentVariable("POSTGRES_PORT");
var pgDb       = Environment.GetEnvironmentVariable("POSTGRES_DB");
var pgUser     = Environment.GetEnvironmentVariable("POSTGRES_USER");
var pgPassword = Environment.GetEnvironmentVariable("POSTGRES_PASSWORD");

if (pgHost is not null || pgUser is not null || pgPassword is not null || pgDb is not null)
{
    // At least one POSTGRES_* var is set — build the string from env vars,
    // using appsettings defaults for anything not set.
    var fallback = new NpgsqlConnectionStringBuilder(
        builder.Configuration.GetConnectionString("DefaultConnection") ?? "");

    var built = new NpgsqlConnectionStringBuilder
    {
        Host                 = pgHost     ?? fallback.Host     ?? "localhost",
        Port                 = int.TryParse(pgPort, out var p) ? p : (fallback.Port == 0 ? 5432 : fallback.Port),
        Database             = pgDb       ?? fallback.Database ?? "cybershield",
        Username             = pgUser     ?? fallback.Username ?? "cybershield",
        Password             = pgPassword ?? fallback.Password ?? "",
        Pooling              = true,
        MinPoolSize          = 2,
        MaxPoolSize          = 20,
        ConnectionIdleLifetime = 300,
        SearchPath           = "cs,public",
    };
    connStr = built.ConnectionString;
}
else
{
    // No POSTGRES_* vars — use the full connection string from appsettings.
    connStr = builder.Configuration.GetConnectionString("DefaultConnection")
              ?? throw new InvalidOperationException(
                  "No connection string found. Set CONNECTIONSTRINGS__DEFAULTCONNECTION " +
                  "or POSTGRES_* environment variables, or add DefaultConnection to appsettings.json.");
}

var jwtSettings = builder.Configuration.GetSection("Jwt").Get<JwtSettings>()
                  ?? new JwtSettings();

// Allow JWT__SECRETKEY env var to override appsettings (keeps secret out of source).
var jwtKeyEnv = Environment.GetEnvironmentVariable("JWT__SECRETKEY")
             ?? Environment.GetEnvironmentVariable("JWT_SECRETKEY");
if (jwtKeyEnv is not null)
    jwtSettings = jwtSettings with { SecretKey = jwtKeyEnv };

// ── Npgsql connection pool ────────────────────────────────────────────────────
// NpgsqlDataSource owns the pool; registered as singleton so the pool is
// shared across all requests (not created per-request).
var dataSource = NpgsqlDataSource.Create(connStr);
builder.Services.AddSingleton(dataSource);
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<DbConnectionFactory>();

// ── Application services ──────────────────────────────────────────────────────
builder.Services.AddSingleton(jwtSettings);
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddScoped<EventService>();
builder.Services.AddScoped<AlertService>();
builder.Services.AddScoped<StatsService>();
builder.Services.AddScoped<AuditService>();
builder.Services.AddScoped<UserService>();
builder.Services.AddScoped<UserSettingsService>();
builder.Services.AddSingleton<OtpService>();
builder.Services.AddHttpClient<ModelDetectionService>(client =>
{
    var modelBaseUrl = builder.Configuration["ModelService:BaseUrl"]
                    ?? "http://localhost:8001/";
    client.BaseAddress = new Uri(modelBaseUrl.EndsWith('/') ? modelBaseUrl : modelBaseUrl + "/");
    client.Timeout = TimeSpan.FromSeconds(20);
});
builder.Services.AddHostedService<ModelScoringWorker>();

// ── SMTP / Email ──────────────────────────────────────────────────────────────
var smtpSettings = builder.Configuration.GetSection("Smtp").Get<CyberShield.Api.Auth.SmtpSettings>()
                   ?? new CyberShield.Api.Auth.SmtpSettings();
builder.Services.AddSingleton(smtpSettings);
builder.Services.AddScoped<EmailService>();

// ── JWT Authentication ────────────────────────────────────────────────────────
var jwtTokenService = new JwtTokenService(jwtSettings);
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(opt =>
    {
        opt.TokenValidationParameters = jwtTokenService.ValidationParameters();
        opt.Events = new JwtBearerEvents
        {
            OnAuthenticationFailed = ctx =>
            {
                ctx.Response.Headers["WWW-Authenticate"] = "Bearer error=\"invalid_token\"";
                return Task.CompletedTask;
            },
        };
    });

builder.Services.AddAuthorization();

// ── CORS (dev-only: allow Vite dev server on :5173) ───────────────────────────
builder.Services.AddCors(opt =>
{
    opt.AddPolicy("DevDashboard", policy =>
        policy.WithOrigins(
                  "http://localhost:5173",
                  "http://localhost:3000",
                  "http://localhost:5082")
              .AllowAnyHeader()
              .AllowAnyMethod());
});

// ── Controllers + Swagger ─────────────────────────────────────────────────────
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title   = "CyberShield API",
        Version = "v1",
        Description =
            "Security-event analytics API for the CyberShield university project (UET Lahore). " +
            "NOT a real IDS. Dataset labels are evaluation-only.",
    });

    // Enable JWT Bearer in Swagger UI.
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type         = SecuritySchemeType.Http,
        Scheme       = "bearer",
        BearerFormat = "JWT",
        Description  = "Paste the JWT from POST /api/auth/login",
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                    { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// ── Middleware pipeline ────────────────────────────────────────────────────────
app.UseMiddleware<ErrorHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(c =>
    {
        c.SwaggerEndpoint("/swagger/v1/swagger.json", "CyberShield v1");
        c.RoutePrefix = "swagger";
    });
}

app.UseCors("DevDashboard");
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();
