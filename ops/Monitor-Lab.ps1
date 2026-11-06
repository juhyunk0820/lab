[CmdletBinding()]
param([switch]$Once)

$ErrorActionPreference = 'Stop'
$config = Join-Path $PSScriptRoot 'config.json'
$snapshotDirectory = Join-Path (Split-Path $PSScriptRoot) 'events'
do {
    # The recovery module rotates its own log and checkpoints each attempt.
    try {
        & (Join-Path $PSScriptRoot 'Watch-LabRecovery.ps1') -ConfigPath $config | Out-Null
    } catch {
        Write-Warning 'Lab recovery cycle failed. Check the watchdog heartbeat and configuration.'
    }
    & node (Join-Path $PSScriptRoot 'collect-events.mjs') $snapshotDirectory | Out-Null
    if (-not $Once) { Start-Sleep -Seconds 30 }
} while (-not $Once)
