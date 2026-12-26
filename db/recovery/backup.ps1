[CmdletBinding()]
param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot 'backups')
)

$ErrorActionPreference = 'Stop'
$resolvedOutput = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $resolvedOutput | Out-Null

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$containerPath = "/tmp/cybershield-$timestamp.dump"
$backupPath = Join-Path $resolvedOutput "cybershield-$timestamp.dump"
$dumpCommand = "pg_dump -Fc -U `"`$POSTGRES_USER`" -d `"`$POSTGRES_DB`" -f $containerPath"

docker compose exec -T db sh -c $dumpCommand
if ($LASTEXITCODE -ne 0) {
    throw 'pg_dump failed inside the database container.'
}

try {
    docker cp "cybershield_db:$containerPath" $backupPath
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not copy the database archive from the container.'
    }
}
finally {
    docker compose exec -T db rm -f $containerPath | Out-Null
}

$backup = Get-Item -LiteralPath $backupPath
if ($backup.Length -le 0) {
    Remove-Item -LiteralPath $backupPath -Force
    throw 'The database archive is empty.'
}

$hash = Get-FileHash -LiteralPath $backupPath -Algorithm SHA256
[pscustomobject]@{
    File = $backup.FullName
    SizeBytes = $backup.Length
    Sha256 = $hash.Hash
}
