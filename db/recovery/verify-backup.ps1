[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile
)

$ErrorActionPreference = 'Stop'
$resolvedBackup = (Resolve-Path -LiteralPath $BackupFile).Path
if ([System.IO.Path]::GetExtension($resolvedBackup) -ne '.dump') {
    throw 'Expected a custom-format .dump archive created by backup.ps1.'
}

$timestamp = Get-Date -Format 'yyyyMMddHHmmss'
$verifyDatabase = "cs_restore_verify_$timestamp"
$containerPath = "/tmp/cybershield-verify-$timestamp.dump"
$createCommand = "createdb -U `"`$POSTGRES_USER`" $verifyDatabase"
$restoreCommand = "pg_restore --no-owner --no-privileges -U `"`$POSTGRES_USER`" -d $verifyDatabase $containerPath"
$checkCommand = "psql -v ON_ERROR_STOP=1 -U `"`$POSTGRES_USER`" -d $verifyDatabase -tAc `"SELECT to_regclass('cs.network_event') IS NOT NULL`""
$dropCommand = "dropdb --if-exists -U `"`$POSTGRES_USER`" $verifyDatabase"

docker cp $resolvedBackup "cybershield_db:$containerPath"
if ($LASTEXITCODE -ne 0) {
    throw 'Could not copy the backup archive into the database container.'
}

try {
    docker compose exec -T db sh -c $createCommand
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the temporary restore-test database.' }

    docker compose exec -T db sh -c $restoreCommand
    if ($LASTEXITCODE -ne 0) { throw 'Restore into the temporary database failed.' }

    $check = docker compose exec -T db sh -c $checkCommand
    if ($LASTEXITCODE -ne 0 -or ($check -join '').Trim() -ne 't') {
        throw 'The restored database did not contain cs.network_event.'
    }
    Write-Host 'Backup archive restored successfully into a temporary database.'
}
finally {
    docker compose exec -T db sh -c $dropCommand | Out-Null
    docker compose exec -T db rm -f $containerPath | Out-Null
}
