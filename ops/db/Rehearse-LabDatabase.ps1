#requires -Version 7.0
[CmdletBinding()]
param([string]$RuntimeRoot = (Join-Path $env:USERPROFILE '.lab-server/database'))
$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$layerPath = Join-Path $repoRoot 'compose.db.yaml'
$sourceProject = 'lab-db-rehearsal-source'
$restoreProject = 'lab-db-rehearsal-restore'
$environments = @($sourceProject, $restoreProject)
function Invoke-DbCompose([string]$Project, [string[]]$Arguments) {
    if ($Project -notin $environments) { throw 'Only synthetic rehearsal targets are permitted.' }
    $composeEnvPath = Join-Path $RuntimeRoot "$Project/compose.db.env"
    & docker compose --env-file $composeEnvPath -p $Project -f $layerPath @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Rehearsal command failed for $Project (exit $LASTEXITCODE)." }
}
# Refuse to overwrite even previous rehearsal data; keep failed runs reviewable.
foreach ($project in $environments) {
    $existingVolumes = @(& docker volume ls --filter "label=com.docker.compose.project=$project" --format '{{.Name}}')
    if ($LASTEXITCODE -ne 0) { throw 'Docker volume inventory failed.' }
    if ($existingVolumes.Count -gt 0) { throw "Existing $project volumes preserved. Inspect and explicitly remove only disposable rehearsal data before rerunning." }
    & (Join-Path $PSScriptRoot 'Initialize-LabDatabase.ps1') -Environment $project -RuntimeRoot $RuntimeRoot
}
$started = [DateTimeOffset]::UtcNow
Invoke-DbCompose $sourceProject @('up','-d','--wait','db')
Invoke-DbCompose $restoreProject @('up','-d','--wait','db')
Invoke-DbCompose $sourceProject @('exec','-T','--user','postgres','db','sh','/opt/lab-db/apply.sh')
Invoke-DbCompose $sourceProject @('exec','-T','--user','postgres','db','psql','-X','-q','-U','postgres','-d','lab','-v','ON_ERROR_STOP=1','-f','/opt/lab-db/tests/seed.sql')
Invoke-DbCompose $sourceProject @('exec','-T','--user','postgres','db','sh','/opt/lab-db/tests/verify.sh')
Invoke-DbCompose $sourceProject @('exec','-T','--user','postgres','db','pg_dump','-U','postgres','-d','lab','-Fc','-f','/tmp/lab-synthetic.dump')
$backupPath = Join-Path $RuntimeRoot "$sourceProject/backups"
[void][IO.Directory]::CreateDirectory($backupPath)
$dumpPath = Join-Path $backupPath ('synthetic-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '.dump')
Invoke-DbCompose $sourceProject @('cp','db:/tmp/lab-synthetic.dump',$dumpPath)
Invoke-DbCompose $restoreProject @('exec','-T','--user','postgres','db','sh','/opt/lab-db/apply.sh','--roles-only')
Invoke-DbCompose $restoreProject @('cp',$dumpPath,'db:/tmp/lab-synthetic.dump')
Invoke-DbCompose $restoreProject @('exec','-T','--user','postgres','db','pg_restore','-U','postgres','-d','lab','--exit-on-error','--single-transaction','/tmp/lab-synthetic.dump')
Invoke-DbCompose $restoreProject @('exec','-T','--user','postgres','db','sh','/opt/lab-db/tests/verify.sh')
# The restored history must be reusable by the migration runner without applying twice.
Invoke-DbCompose $restoreProject @('exec','-T','--user','postgres','db','sh','/opt/lab-db/apply.sh')
Invoke-DbCompose $restoreProject @('exec','-T','--user','postgres','db','sh','/opt/lab-db/tests/checksum.sh')
$before = @(Invoke-DbCompose $sourceProject @('exec','-T','--user','postgres','db','psql','-X','-At','-U','postgres','-d','lab','-f','/opt/lab-db/tests/fingerprint.sql'))
$after = @(Invoke-DbCompose $restoreProject @('exec','-T','--user','postgres','db','psql','-X','-At','-U','postgres','-d','lab','-f','/opt/lab-db/tests/fingerprint.sql'))
if (($before -join "`n") -cne ($after -join "`n")) { throw 'Source and restore row fingerprints differ.' }
$dumpHash = (Get-FileHash -LiteralPath $dumpPath -Algorithm SHA256).Hash.ToLowerInvariant()
$result = [ordered]@{ verifiedAtUtc = [DateTimeOffset]::UtcNow.ToString('o'); durationSeconds = [math]::Round(([DateTimeOffset]::UtcNow-$started).TotalSeconds,2); source = $sourceProject; restore = $restoreProject; dumpSha256 = $dumpHash; dumpBytes = (Get-Item -LiteralPath $dumpPath).Length; fingerprintsEqual = $true; actualRoleLoginsAndDeniedOperations = $true; productionTouched = $false }
$resultPath = Join-Path $RuntimeRoot "$sourceProject/rehearsal-result.json"
$result | ConvertTo-Json | Set-Content -LiteralPath $resultPath -Encoding UTF8
Write-Output ($result | ConvertTo-Json -Compress)
# Preserve both fixtures and dump for inspection; cleanup is explicit in docs/database.md.
