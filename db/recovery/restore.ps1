[CmdletBinding(SupportsShouldProcess = $true, ConfirmImpact = 'High')]
param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile
)

$ErrorActionPreference = 'Stop'
$resolvedBackup = (Resolve-Path -LiteralPath $BackupFile).Path
if ([System.IO.Path]::GetExtension($resolvedBackup) -ne '.dump') {
    throw 'Expected a custom-format .dump archive created by backup.ps1.'
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$containerPath = "/tmp/cybershield-restore-$timestamp.dump"
$restoreCommand = "pg_restore --clean --if-exists --no-owner --no-privileges -U `"`$POSTGRES_USER`" -d `"`$POSTGRES_DB`" $containerPath"

if ($PSCmdlet.ShouldProcess('the configured CyberShield database', 'replace objects from backup archive')) {
    docker cp $resolvedBackup "cybershield_db:$containerPath"
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not copy the backup archive into the database container.'
    }
    try {
        docker compose exec -T db sh -c $restoreCommand
        if ($LASTEXITCODE -ne 0) {
            throw 'pg_restore failed.'
        }
    }
    finally {
        docker compose exec -T db rm -f $containerPath | Out-Null
    }
}
