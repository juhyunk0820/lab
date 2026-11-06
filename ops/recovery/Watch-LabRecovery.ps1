[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$ConfigPath,
  [switch]$Watch,
  [ValidateRange(1, 3600)][int]$IntervalSeconds = 60,
  [string]$ResetTarget = ''
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0
Import-Module (Join-Path $PSScriptRoot 'LabRecovery.psm1') -Force
$config = Read-LabRecoveryConfig $ConfigPath
$dockerPath = (Get-Command docker -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$null = [IO.Directory]::CreateDirectory($config.stateDirectory)
$statePath = Join-Path $config.stateDirectory 'state.json'
$logPath = Join-Path $config.stateDirectory 'events.jsonl'
$lockPath = Join-Path $config.stateDirectory 'watchdog.lock'
$dockerCommand = {
  param([string[]]$Arguments, [int]$TimeoutSeconds)
  Invoke-LabProcess $dockerPath (@('--context', $config.dockerContext) + $Arguments) $TimeoutSeconds
}.GetNewClosure()
$httpProbe = { param($Target, $TimeoutSeconds) Test-LabHttp $Target $TimeoutSeconds }
do {
  $lock = $null
  try {
    try { $lock = [IO.File]::Open($lockPath, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None) }
    catch [IO.IOException] {
      Write-Output '{"status":"already-running"}'
      if (-not $Watch) { break }
    }
    if ($null -ne $lock) {
      $state = New-LabRecoveryState
      if ([IO.File]::Exists($statePath)) {
        $state = ConvertTo-LabHashtable (Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json)
        if ($state.schemaVersion -ne 1 -or $state.targets -isnot [hashtable]) { throw 'Invalid runtime state; manual review required.' }
      }
      $checkpoint = { Save-LabRecoveryState $state $statePath }.GetNewClosure()
      if ($ResetTarget) {
        $allowed = @($config.targets | Where-Object { "$($_.project)/$($_.service)" -ceq $ResetTarget })
        if ($allowed.Count -ne 1 -or -not $state.targets.ContainsKey($ResetTarget)) { throw 'ResetTarget is not a known allowlisted target.' }
        $entry = $state.targets[$ResetTarget]
        $entry.blocked = $false; $entry.attempts = @(); $entry.lastAttemptUtc = ''
        $entry.armed = $false; $entry.failures = 0; $entry.successes = 0; $entry.status = 'operator-reset'
        $result = @{ engine = 'not-queried'; events = @(@{ utc = [datetime]::UtcNow.ToString('o'); target = $ResetTarget; status = 'operator-reset'; level = 'warning' }) }
      } else {
        $result = Invoke-LabRecoveryCycle $config $state $dockerCommand $httpProbe $checkpoint
      }
      Save-LabRecoveryState $state $statePath
      if ([IO.File]::Exists($logPath) -and (Get-Item -LiteralPath $logPath).Length -gt 1MB) {
        $previous = $logPath + '.1'
        if ([IO.File]::Exists($previous)) { [IO.File]::Delete($previous) }
        [IO.File]::Move($logPath, $previous)
      }
      foreach ($event in $result.events) {
        $line = $event | ConvertTo-Json -Compress
        [IO.File]::AppendAllText($logPath, ($line + "`n"), (New-Object Text.UTF8Encoding($false)))
        Write-Output $line
      }
      $heartbeat = @{ completedUtc = [datetime]::UtcNow.ToString('o'); engine = $result.engine; targets = @{} }
      foreach ($key in $state.targets.Keys) { $heartbeat.targets[$key] = $state.targets[$key].status }
      Save-LabRecoveryState $heartbeat (Join-Path $config.stateDirectory 'heartbeat.json')
    }
  } finally { if ($null -ne $lock) { $lock.Dispose() } }
  if ($Watch -and -not $ResetTarget) { Start-Sleep -Seconds $IntervalSeconds }
} while ($Watch -and -not $ResetTarget)
