#requires -Version 5.1
# Daily copy of the lab-prod database and project photos. It reads production and writes only to its own folder.
# Restore checks stay in Backup-LabDatabase.ps1 -VerifyRestore. Runs in Windows PowerShell, without pwsh or the repository.
[CmdletBinding()]
param(
    [string]$Root = (Join-Path $env:USERPROFILE '.lab-server\database\lab-prod\backups\daily'),
    [ValidateRange(3, 90)][int]$Keep = 14,
    # Optional second folder, for example on an external disk. It gets the same dumps and photos.
    [string]$CopyTo = '',
    [switch]$SelfTest
)
$ErrorActionPreference = 'Stop'
$dumpPattern = '^lab-prod-\d{8}T\d{6}Z\.dump$'
$photoPattern = '^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\|([0-9a-f]{64})$'

function Get-Sha256([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }

# Only dumps that this script named are ever removed. Photos and any other file stay.
function Remove-OldDump([string]$Folder, [int]$Count) {
    @(Get-ChildItem -LiteralPath $Folder -File | Where-Object { $_.Name -cmatch $dumpPattern } |
        Sort-Object Name -Descending | Select-Object -Skip $Count) | ForEach-Object { Remove-Item -LiteralPath $_.FullName }
}

function Copy-Verified([string]$From, [string]$To, [string]$Hash) {
    if ((Test-Path -LiteralPath $To -PathType Leaf) -and (Get-Sha256 $To) -ceq $Hash) { return }
    $partial = $To + '.partial'
    Copy-Item -LiteralPath $From -Destination $partial -Force
    if ((Get-Sha256 $partial) -cne $Hash) {
        Remove-Item -LiteralPath $partial
        throw 'A copied file differs from its recorded hash.'
    }
    Move-Item -LiteralPath $partial -Destination $To -Force
}

if ($SelfTest) {
    $folder = Join-Path ([IO.Path]::GetTempPath()) ('lab-backup-test-' + [guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($folder)
    try {
        foreach ($day in 1..5) { Set-Content -LiteralPath (Join-Path $folder ('lab-prod-2026120{0}T010203Z.dump' -f $day)) -Value $day }
        foreach ($name in 'lab-prod-20261110T175150Z-d184c9df.dump', 'latest.json', 'notes.txt') { Set-Content -LiteralPath (Join-Path $folder $name) -Value 'keep' }
        Remove-OldDump $folder 3
        $left = @(Get-ChildItem -LiteralPath $folder -File | Sort-Object Name | ForEach-Object Name) -join ','
        if ($left -cne 'lab-prod-20261110T175150Z-d184c9df.dump,lab-prod-20261203T010203Z.dump,lab-prod-20261204T010203Z.dump,lab-prod-20261205T010203Z.dump,latest.json,notes.txt') { throw "Unexpected retention: $left" }
        $source = Join-Path $folder 'notes.txt'
        $target = Join-Path $folder 'copy.txt'
        Copy-Verified $source $target (Get-Sha256 $source)
        if ((Get-Sha256 $target) -cne (Get-Sha256 $source)) { throw 'Copy is missing.' }
        $refused = $false
        try { Copy-Verified $source (Join-Path $folder 'bad.txt') ('0' * 64) } catch { $refused = $true }
        if (-not $refused -or (Test-Path -LiteralPath (Join-Path $folder 'bad.txt')) -or (Test-Path -LiteralPath (Join-Path $folder 'bad.txt.partial'))) { throw 'A damaged copy was accepted.' }
        Write-Output 'Daily backup self-test passed.'
    } finally { Remove-Item -LiteralPath $folder -Recurse -Force }
    return
}

function Invoke-Docker {
    $output = @(& docker --context desktop-linux @args)
    if ($LASTEXITCODE -ne 0) { throw "docker $($args[0]) failed (exit $LASTEXITCODE)." }
    return $output
}
function Get-Container([string]$Service) {
    $ids = @(Invoke-Docker ps -q --filter 'label=com.docker.compose.project=lab-prod' --filter "label=com.docker.compose.service=$Service")
    if ($ids.Count -ne 1) { throw "Expected exactly one running lab-prod/$Service." }
    return $ids[0]
}

$result = [ordered]@{ startedAtUtc = [DateTimeOffset]::UtcNow.ToString('o'); ok = $false; dumpFile = $null; dumpSha256 = $null; photos = 0; secondCopy = 'not configured'; error = $null }
[void][IO.Directory]::CreateDirectory((Join-Path $Root 'media'))
$staging = Join-Path $Root ('staging-' + [guid]::NewGuid().ToString('N'))
$database = $null
$inside = $null
try {
    $database = Get-Container 'db'
    $web = Get-Container 'web'
    $name = 'lab-prod-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '.dump'
    $inside = "/tmp/$name"
    [void](Invoke-Docker exec --user postgres $database sh -c 'umask 077; pg_dump --no-password -U postgres -d lab -Fc -f $1 && pg_restore -l $1 >/dev/null' sh $inside)
    $hash = (@(Invoke-Docker exec --user postgres $database sha256sum $inside)[0] -split ' ')[0]
    [void][IO.Directory]::CreateDirectory($staging)
    [void](Invoke-Docker cp "${database}:$inside" (Join-Path $staging $name))
    Copy-Verified (Join-Path $staging $name) (Join-Path $Root $name) $hash
    $result.dumpFile = $name
    $result.dumpSha256 = $hash

    # Photos are written once and never change, so one folder holds them for every dump.
    $photos = @(Invoke-Docker exec --user postgres $database psql -X -At --no-password -U postgres -d lab -c "SELECT id || '|' || digest FROM content.catalog_assets WHERE ready ORDER BY id" | Where-Object { $_ })
    [void](Invoke-Docker cp "${web}:/var/lib/lab-catalog-media" (Join-Path $staging 'media'))
    $copies = @()
    foreach ($photo in $photos) {
        if ($photo -cmatch $photoPattern) { $file = $Matches[1] + '.webp'; $digest = $Matches[2] } else { throw 'Unexpected photo record.' }
        Copy-Verified (Join-Path $staging "media\$file") (Join-Path $Root "media\$file") $digest
        $copies += [pscustomobject]@{ File = $file; Digest = $digest }
    }
    $result.photos = $copies.Count
    Remove-OldDump $Root $Keep

    if ($CopyTo) {
        $result.secondCopy = 'failed'
        [void][IO.Directory]::CreateDirectory((Join-Path $CopyTo 'media'))
        Copy-Verified (Join-Path $Root $name) (Join-Path $CopyTo $name) $hash
        foreach ($copy in $copies) { Copy-Verified (Join-Path $Root "media\$($copy.File)") (Join-Path $CopyTo "media\$($copy.File)") $copy.Digest }
        Remove-OldDump $CopyTo $Keep
        $result.secondCopy = if ([IO.Path]::GetPathRoot($CopyTo) -ieq [IO.Path]::GetPathRoot($Root)) { 'same drive' } else { 'other drive' }
    }
    $result.ok = $true
} catch {
    $result.error = [string]$_.Exception.Message
} finally {
    if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
    if ($inside) { & docker --context desktop-linux exec --user postgres $database rm -f -- $inside }
    $result.finishedAtUtc = [DateTimeOffset]::UtcNow.ToString('o')
    [IO.File]::WriteAllText((Join-Path $Root 'latest.json'), ($result | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
}
Write-Output ($result | ConvertTo-Json -Compress)
if (-not $result.ok) { exit 1 }
