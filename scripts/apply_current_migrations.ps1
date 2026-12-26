$ErrorActionPreference = 'Stop'

$migrations = @(
    'V012__ml_inference.sql',
    'V013__user_settings.sql',
    'V014__automatic_scoring_and_rls.sql'
)

foreach ($migration in $migrations) {
    $containerPath = "/docker-entrypoint-initdb.d/$migration"
    $command = "psql -v ON_ERROR_STOP=1 -U `"`$POSTGRES_USER`" -d `"`$POSTGRES_DB`" -f $containerPath"
    docker compose exec -T db sh -c $command
    if ($LASTEXITCODE -ne 0) {
        throw "Migration failed: $migration"
    }
    Write-Host "Applied $migration"
}
