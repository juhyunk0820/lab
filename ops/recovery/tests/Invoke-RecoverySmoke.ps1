[CmdletBinding()]
param([string]$DockerContext = 'desktop-linux')
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0
Import-Module (Join-Path $PSScriptRoot '../LabRecovery.psm1') -Force
$dockerPath = (Get-Command docker -CommandType Application | Select-Object -First 1).Source
$composePath = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'compose.yaml')).Path
$watchdogPath = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../Watch-LabRecovery.ps1')).Path
$runId = [Guid]::NewGuid().ToString('N').Substring(0, 10)
$projectA = 'lab-recovery-a-' + $runId
$projectB = 'lab-recovery-b-' + $runId
$runDirectory = Join-Path ([IO.Path]::GetTempPath()) ('lab-recovery-smoke-' + $runId)
$null = [IO.Directory]::CreateDirectory($runDirectory)
$savedPort = [Environment]::GetEnvironmentVariable('LAB_RECOVERY_TEST_PORT', 'Process')
$created = New-Object 'System.Collections.Generic.List[string]'
$script:samplesB = 0

function Invoke-DockerChecked {
  param([string[]]$Arguments, [int]$Timeout = 20)
  $reply = Invoke-LabProcess $dockerPath (@('--context', $DockerContext) + $Arguments) $Timeout
  if ($reply.ExitCode -ne 0) { throw ('Docker test command failed: ' + ($Arguments[0..([Math]::Min(1, $Arguments.Count - 1))] -join ' ') + ' (detail suppressed)') }
  return $reply.Out
}

function Get-FreeLoopbackPort {
  $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
  try { $listener.Start(); return $listener.LocalEndpoint.Port }
  finally { $listener.Stop() }
}

function Get-TestSnapshot {
  param([string]$Id)
  $format = '{"Id":{{json .Id}},"StartedAt":{{json .State.StartedAt}},"RestartCount":{{json .RestartCount}},"Status":{{json .State.Status}},"Health":{{if .State.Health}}{{json .State.Health.Status}}{{else}}null{{end}}}'
  return ConvertTo-LabHashtable (Invoke-DockerChecked @('container', 'inspect', '--format', $format, $Id) | ConvertFrom-Json)
}

function Wait-TestHealthy {
  param([hashtable]$Target, [string]$Id, [int]$Timeout = 40)
  $timer = [Diagnostics.Stopwatch]::StartNew()
  while ($timer.Elapsed.TotalSeconds -lt $Timeout) {
    $snapshot = Get-TestSnapshot $Id
    if ($snapshot.Status -eq 'running' -and $snapshot.Health -eq 'healthy' -and (Test-LabHttp $Target 1)) { return $snapshot }
    Start-Sleep -Milliseconds 250
  }
  throw 'Test container did not become healthy.'
}

function Assert-SecondProject {
  $current = Get-TestSnapshot $script:idB
  if ($current.Id -cne $script:baselineB.Id -or $current.StartedAt -cne $script:baselineB.StartedAt -or
      $current.RestartCount -ne $script:baselineB.RestartCount -or -not (Test-LabHttp $script:targetB 1)) {
    throw 'Second project was affected.'
  }
  $script:samplesB++
}

function Invoke-WatchdogTick {
  # Use the real entry point and on-disk state, not injected policy doubles.
  & $watchdogPath -ConfigPath $script:configPath | ForEach-Object { Write-Output $_ }
  Assert-SecondProject
}

function Send-TestFault {
  param([int]$Port, [string]$Fault)
  Add-Type -AssemblyName System.Net.Http
  $handler = New-Object Net.Http.HttpClientHandler
  $handler.UseProxy = $false
  $client = New-Object Net.Http.HttpClient($handler)
  $client.Timeout = [TimeSpan]::FromSeconds(2)
  $response = $null
  try {
    $response = $client.GetAsync("http://127.0.0.1:$Port/test/$Fault").GetAwaiter().GetResult()
    if ([int]$response.StatusCode -ne 202) { throw 'Fault injection did not return 202.' }
  } finally {
    if ($null -ne $response) { $response.Dispose() }
    $client.Dispose(); $handler.Dispose()
  }
}

try {
  $endpoint = Invoke-DockerChecked @('context', 'inspect', $DockerContext, '--format', '{{.Endpoints.docker.Host}}')
  if ($endpoint -notmatch '^(npipe:////\./pipe/|unix:///)') { throw 'Local test engine required.' }
  $engineVersion = Invoke-DockerChecked @('version', '--format', '{{.Server.Version}}')
  $imageId = Invoke-DockerChecked @('image', 'inspect', 'node:24-alpine', '--format', '{{.Id}}')
  foreach ($project in @($projectA, $projectB)) {
    $existing = Invoke-DockerChecked @('container', 'ls', '-a', '-q', '--filter', "label=com.docker.compose.project=$project")
    if ($existing) { throw 'Randomized test project already exists; refusing to touch it.' }
  }
  $portA = Get-FreeLoopbackPort
  do { $portB = Get-FreeLoopbackPort } while ($portB -eq $portA)
  foreach ($pair in @(@($projectA, $portA), @($projectB, $portB))) {
    [Environment]::SetEnvironmentVariable('LAB_RECOVERY_TEST_PORT', [string]$pair[1], 'Process')
    $created.Add([string]$pair[0])
    $null = Invoke-DockerChecked @('compose', '-f', $composePath, '-p', [string]$pair[0], 'up', '-d', '--no-build', '--pull', 'never') 45
  }
  $idA = Invoke-DockerChecked @('container', 'ls', '-a', '-q', '--no-trunc', '--filter', "label=com.docker.compose.project=$projectA")
  $script:idB = Invoke-DockerChecked @('container', 'ls', '-a', '-q', '--no-trunc', '--filter', "label=com.docker.compose.project=$projectB")
  if ($idA -notmatch '^[0-9a-f]{64}$' -or $script:idB -notmatch '^[0-9a-f]{64}$') { throw 'Expected one exact container per temporary project.' }
  $targetA = @{ project = $projectA; service = 'web'; expectedImageId = $imageId
    containerPort = 3000; url = "http://127.0.0.1:$portA/health/live"; expectedBody = 'lab-live-ok' }
  $script:targetB = @{ url = "http://127.0.0.1:$portB/health/live"; expectedBody = 'lab-live-ok' }
  $null = Wait-TestHealthy $targetA $idA
  $script:baselineB = Wait-TestHealthy $script:targetB $script:idB
  $config = @{
    schemaVersion = 1; dockerContext = $DockerContext; expectedDockerEndpoint = $endpoint
    stateDirectory = (Join-Path $runDirectory 'runtime')
    policy = @{ failureThreshold = 2; successThreshold = 2; startupGraceSeconds = 1
      cooldownSeconds = 5; maxRestarts = 1; restartWindowSeconds = 600
      commandTimeoutSeconds = 2; restartTimeoutSeconds = 10; stopTimeoutSeconds = 1; engineFailureThreshold = 2 }
    targets = @($targetA)
  }
  $script:configPath = Join-Path $runDirectory 'config.json'
  [IO.File]::WriteAllText($script:configPath, ($config | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding($false)))
  Invoke-WatchdogTick
  Invoke-WatchdogTick
  # Docker documents a >=10-second stable start before restart policy monitoring.
  $age = ([datetime]::UtcNow - [datetime]::Parse((Get-TestSnapshot $idA).StartedAt).ToUniversalTime()).TotalSeconds
  if ($age -lt 11) { Start-Sleep -Milliseconds ([int]((11 - $age) * 1000)) }
  $beforeCrash = Get-TestSnapshot $idA
  $timer = [Diagnostics.Stopwatch]::StartNew()
  Send-TestFault $portA 'crash'
  $observedRestart = $false
  while ($timer.Elapsed.TotalSeconds -lt 30) {
    $current = Get-TestSnapshot $idA
    Assert-SecondProject
    if ($current.RestartCount -gt $beforeCrash.RestartCount -and $current.StartedAt -cne $beforeCrash.StartedAt -and (Test-LabHttp $targetA 1)) {
      $observedRestart = $true; break
    }
    Start-Sleep -Milliseconds 100
  }
  $timer.Stop()
  if (-not $observedRestart) { throw 'Docker restart policy did not recover the crash.' }
  $crashSeconds = [Math]::Round($timer.Elapsed.TotalSeconds, 3)
  $null = Wait-TestHealthy $targetA $idA
  Invoke-WatchdogTick
  Invoke-WatchdogTick
  $beforeHang = Get-TestSnapshot $idA
  $timer.Restart()
  Send-TestFault $portA 'hang'
  $unhealthy = $false
  while ($timer.Elapsed.TotalSeconds -lt 15) {
    if ((Get-TestSnapshot $idA).Health -eq 'unhealthy') { $unhealthy = $true; break }
    Start-Sleep -Milliseconds 250
  }
  if (-not $unhealthy) { throw 'Hung process was not marked unhealthy.' }
  Invoke-WatchdogTick
  Invoke-WatchdogTick
  $null = Wait-TestHealthy $targetA $idA
  Invoke-WatchdogTick
  Invoke-WatchdogTick
  $timer.Stop()
  $hangSeconds = [Math]::Round($timer.Elapsed.TotalSeconds, 3)
  $afterHang = Get-TestSnapshot $idA
  $state = ConvertTo-LabHashtable (Get-Content -LiteralPath (Join-Path $config.stateDirectory 'state.json') -Raw | ConvertFrom-Json)
  $entry = $state.targets["$projectA/web"]
  if ($entry.attempts.Count -ne 1 -or $entry.status -ne 'healthy' -or $afterHang.StartedAt -ceq $beforeHang.StartedAt) {
    throw 'Expected one watchdog restart and a healthy recovered target.'
  }
  $maintenance = Join-Path $config.stateDirectory ('maintenance.' + $projectA + '.web.json')
  [IO.File]::WriteAllText($maintenance, ('{"untilUtc":"' + [datetime]::UtcNow.AddMinutes(5).ToString('o') + '"}'))
  Send-TestFault $portA 'hang'
  Start-Sleep -Seconds 2
  $maintenanceStart = (Get-TestSnapshot $idA).StartedAt
  Invoke-WatchdogTick
  Invoke-WatchdogTick
  if ((Get-TestSnapshot $idA).StartedAt -cne $maintenanceStart) { throw 'Maintenance allowed an unwanted restart.' }
  $maintenanceState = ConvertTo-LabHashtable (Get-Content -LiteralPath (Join-Path $config.stateDirectory 'state.json') -Raw | ConvertFrom-Json)
  if ($maintenanceState.targets["$projectA/web"].status -cne 'maintenance') { throw 'Future UTC maintenance was not recognized as active.' }
  Assert-SecondProject
  [pscustomobject]@{
    result = 'PASS'; powershell = $PSVersionTable.PSVersion.ToString(); docker = $engineVersion
    crashRecoverySeconds = $crashSeconds; hangRecoverySeconds = $hangSeconds
    watchdogRestarts = 1; secondProjectChecks = $script:samplesB; secondProjectRestarts = 0
    maintenancePreventedRestart = $true; runtimeEvidenceDirectory = $runDirectory
    scope = 'two unique temporary projects only; no engine restart or task installation'
  } | ConvertTo-Json -Compress | Write-Output
} finally {
  # No volumes and no global cleanup. Only the two unique project names we created.
  if ($created.Count -gt 0) {
    [Environment]::SetEnvironmentVariable('LAB_RECOVERY_TEST_PORT', '19999', 'Process')
    foreach ($project in $created) {
      try { $null = Invoke-DockerChecked @('compose', '-f', $composePath, '-p', $project, 'down', '--timeout', '2') 30 }
      catch { Write-Warning "Cleanup required for temporary project $project" }
    }
  }
  [Environment]::SetEnvironmentVariable('LAB_RECOVERY_TEST_PORT', $savedPort, 'Process')
}
