[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0
Import-Module (Join-Path $PSScriptRoot '../LabRecovery.psm1') -Force
$script:passed = 0
$script:directories = New-Object 'System.Collections.Generic.List[string]'

function Assert-True {
  param([bool]$Condition, [string]$Message)
  if (-not $Condition) { throw "FAIL: $Message" }
  $script:passed++
  Write-Output "PASS: $Message"
}

function New-Fixture {
  $now = [datetime]::UtcNow
  $directory = Join-Path ([IO.Path]::GetTempPath()) ('lab-recovery-policy-' + [Guid]::NewGuid().ToString('N'))
  $null = [IO.Directory]::CreateDirectory($directory)
  $script:directories.Add($directory)
  $config = @{
    schemaVersion = 1; dockerContext = 'test-local'; expectedDockerEndpoint = 'npipe:////./pipe/test-engine'
    stateDirectory = $directory
    policy = @{
      failureThreshold = 2; successThreshold = 2; startupGraceSeconds = 0
      cooldownSeconds = 10; maxRestarts = 2; restartWindowSeconds = 600
      commandTimeoutSeconds = 2; restartTimeoutSeconds = 5; stopTimeoutSeconds = 1
      engineFailureThreshold = 2
    }
    targets = @(@{ project = 'project-a'; service = 'web'; expectedImageId = ('sha256:' + ('a' * 64))
      containerPort = 3000; url = 'http://127.0.0.1:19001/health/live'; expectedBody = 'lab-live-ok' })
  }
  $fake = @{
    engineUp = $true; endpoint = $config.expectedDockerEndpoint; httpOk = $true
    ids = ('b' * 64); actions = (New-Object 'System.Collections.Generic.List[object]')
    checkpoints = 0; inspections = 0; mismatchOnSecond = $false
    snapshot = @{
      Id = ('b' * 64); Image = ('sha256:' + ('a' * 64)); Running = $true; Paused = $false
      Restarting = $false; Status = 'running'; StartedAt = $now.AddMinutes(-5).ToString('o')
      RestartCount = 0; Project = 'project-a'; Service = 'web'; OptIn = 'true'; OneOff = 'False'
      Ports = @{ '3000/tcp' = @(@{ HostIp = '127.0.0.1'; HostPort = '19001' }) }; Health = 'healthy'
    }
  }
  $docker = {
    param([string[]]$Arguments, [int]$TimeoutSeconds)
    $out = ''; $code = 0
    if ($Arguments[0] -eq 'context') { $out = $fake.endpoint }
    elseif ($Arguments[0] -eq 'version') {
      if ($fake.engineUp) { $out = '29.6.1' } else { $code = 1 }
    } elseif ($Arguments[0] -eq 'container' -and $Arguments[1] -eq 'ls') { $out = $fake.ids }
    elseif ($Arguments[0] -eq 'container' -and $Arguments[1] -eq 'inspect') {
      $fake.inspections++
      $snapshot = $fake.snapshot.Clone()
      if ($fake.mismatchOnSecond -and $fake.inspections -eq 2) { $snapshot.Project = 'project-b' }
      $out = $snapshot | ConvertTo-Json -Depth 8 -Compress
    } else {
      if ($fake.checkpoints -lt 1) { throw 'Mutation occurred without a durable checkpoint.' }
      $fake.actions.Add(@($Arguments))
      $out = $fake.ids
    }
    return @{ ExitCode = $code; Out = $out; Error = ''; TimedOut = $false }
  }.GetNewClosure()
  $http = { param($Target, $Timeout) return $fake.httpOk }.GetNewClosure()
  $checkpoint = { $fake.checkpoints++ }.GetNewClosure()
  return @{ config = $config; state = (New-LabRecoveryState); fake = $fake
    docker = $docker; http = $http; checkpoint = $checkpoint; now = $now }
}

function Invoke-Tick {
  param([hashtable]$Fixture, [int]$Seconds = 0)
  $Fixture.now = $Fixture.now.AddSeconds($Seconds)
  return Invoke-LabRecoveryCycle $Fixture.config $Fixture.state $Fixture.docker $Fixture.http $Fixture.checkpoint $Fixture.now
}

function Arm-Target {
  param($Fixture)
  $Fixture.fake.snapshot.Health = 'healthy'; $Fixture.fake.httpOk = $true
  $null = Invoke-Tick $Fixture
  $null = Invoke-Tick $Fixture
}

try {
  $f = New-Fixture
  Arm-Target $f
  Assert-True ($f.state.targets['project-a/web'].armed -and $f.fake.actions.Count -eq 0) 'healthy observations arm without a mutation'
  $f.fake.snapshot.Health = 'unhealthy'; $f.fake.httpOk = $false
  $null = Invoke-Tick $f
  Assert-True ($f.fake.actions.Count -eq 0) 'one failed liveness observation is insufficient'
  $null = Invoke-Tick $f
  Assert-True ($f.fake.actions.Count -eq 1 -and
    ($f.fake.actions[0] -join ' ') -ceq ('container restart --time 1 ' + ('b' * 64))) 'hang restarts exactly the allowlisted container ID'
  Assert-True ($f.fake.checkpoints -eq 1 -and $f.state.targets['project-a/web'].attempts.Count -eq 1) 'attempt budget is checkpointed before restart'

  $f = New-Fixture
  $f.fake.snapshot.Health = 'unhealthy'; $f.fake.httpOk = $false
  1..6 | ForEach-Object { $null = Invoke-Tick $f }
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.targets['project-a/web'].status -eq 'unhealthy-never-armed') 'never-healthy startup does not trigger automatic recovery'

  foreach ($condition in @('stopped', 'paused', 'restarting', 'opt-in', 'image', 'project', 'port', 'ambiguous', 'missing')) {
    $f = New-Fixture; Arm-Target $f
    $f.fake.snapshot.Health = 'unhealthy'; $f.fake.httpOk = $false
    switch ($condition) {
      'stopped' { $f.fake.snapshot.Running = $false; $f.fake.snapshot.Status = 'exited' }
      'paused' { $f.fake.snapshot.Paused = $true }
      'restarting' { $f.fake.snapshot.Restarting = $true }
      'opt-in' { $f.fake.snapshot.OptIn = 'false' }
      'image' { $f.fake.snapshot.Image = 'sha256:unexpected' }
      'project' { $f.fake.snapshot.Project = 'project-b' }
      'port' { $f.fake.snapshot.Ports['3000/tcp'][0].HostPort = '19002' }
      'ambiguous' { $f.fake.ids += "`n" + ('c' * 64) }
      'missing' { $f.fake.ids = '' }
    }
    1..3 | ForEach-Object { $null = Invoke-Tick $f }
    Assert-True ($f.fake.actions.Count -eq 0) "no mutation for $condition target"
  }

  $f = New-Fixture; Arm-Target $f
  $f.fake.httpOk = $false
  1..3 | ForEach-Object { $null = Invoke-Tick $f }
  Assert-True ($f.fake.actions.Count -eq 0) 'host HTTP failure alone cannot restart an internally healthy app'
  $f.fake.snapshot.Health = 'unhealthy'; $f.fake.httpOk = $true
  1..3 | ForEach-Object { $null = Invoke-Tick $f }
  Assert-True ($f.fake.actions.Count -eq 0) 'internal probe failure alone cannot restart an externally healthy app'

  $f = New-Fixture; Arm-Target $f
  $f.fake.engineUp = $false
  1..4 | ForEach-Object { $null = Invoke-Tick $f }
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.engineStatus -eq 'unavailable') 'engine outage only alerts and never touches any project'
  $f.fake.engineUp = $true; $f.fake.snapshot.Health = 'unhealthy'; $f.fake.httpOk = $false
  1..3 | ForEach-Object { $null = Invoke-Tick $f }
  Assert-True ($f.fake.actions.Count -eq 0) 'engine recovery requires a new healthy baseline'

  $f = New-Fixture; Arm-Target $f
  $f.fake.endpoint = 'npipe:////./pipe/other-engine'
  1..3 | ForEach-Object { $null = Invoke-Tick $f }
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.engineStatus -eq 'endpoint-mismatch') 'context endpoint mismatch fails closed'

  $f = New-Fixture; Arm-Target $f
  $f.fake.snapshot.Health = 'unhealthy'; $f.fake.httpOk = $false
  $null = Invoke-Tick $f
  $f.fake.inspections = 0; $f.fake.mismatchOnSecond = $true
  $null = Invoke-Tick $f
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.targets['project-a/web'].status -eq 'changed-before-action') 'identity is checked again immediately before mutation'

  $f = New-Fixture; Arm-Target $f
  $f.state.targets['project-a/web'].lastAttemptUtc = $f.now.ToString('o')
  $f.fake.snapshot.Health = 'unhealthy'; $f.fake.httpOk = $false
  $null = Invoke-Tick $f; $null = Invoke-Tick $f
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.targets['project-a/web'].status -eq 'cooldown') 'cooldown suppresses repeated restarts'
  $statePath = Join-Path $f.config.stateDirectory 'state.json'
  Save-LabRecoveryState $f.state $statePath
  $f.state = ConvertTo-LabHashtable (Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json)
  $null = Invoke-Tick $f
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.targets['project-a/web'].status -eq 'cooldown') 'UTC cooldown survives JSON timestamp parsing on both PowerShell versions'
  $f.state.targets['project-a/web'].lastAttemptUtc = ''
  $f.state.targets['project-a/web'].attempts = @($f.now.ToString('o'), $f.now.ToString('o'))
  $null = Invoke-Tick $f
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.targets['project-a/web'].blocked) 'restart window exhaustion latches a persistent block'
  $statePath = Join-Path $f.config.stateDirectory 'state.json'
  Save-LabRecoveryState $f.state $statePath
  Save-LabRecoveryState $f.state $statePath
  $f.state = ConvertTo-LabHashtable (Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json)
  $null = Invoke-Tick $f 1000
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.targets['project-a/web'].blocked) 'blocked state survives serialization and time-window expiry'

  $f = New-Fixture; Arm-Target $f
  $f.fake.snapshot.Health = 'unhealthy'; $f.fake.httpOk = $false
  $maintenance = Join-Path $f.config.stateDirectory 'maintenance.project-a.web.json'
  [IO.File]::WriteAllText($maintenance, ('{"untilUtc":"' + $f.now.AddMinutes(5).ToString('o') + '"}'))
  $null = Invoke-Tick $f
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.targets['project-a/web'].status -eq 'maintenance') 'future UTC maintenance remains active on both PowerShell versions'
  [IO.File]::WriteAllText($maintenance, '{"untilUtc":"2000-01-01T00:00:00Z"}')
  1..3 | ForEach-Object { $null = Invoke-Tick $f }
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.targets['project-a/web'].status -eq 'maintenance-expired') 'expired maintenance remains closed until explicit operator removal'
  [IO.File]::WriteAllText($maintenance, 'invalid-json')
  $null = Invoke-Tick $f
  Assert-True ($f.fake.actions.Count -eq 0 -and $f.state.targets['project-a/web'].status -eq 'maintenance-invalid') 'invalid maintenance marker also fails closed'

  $f = New-Fixture; Arm-Target $f
  $f.config.targets[0].expectedBody = 'changed-contract'
  $f.fake.snapshot.Health = 'unhealthy'; $f.fake.httpOk = $false
  1..3 | ForEach-Object { $null = Invoke-Tick $f }
  Assert-True ($f.fake.actions.Count -eq 0 -and -not $f.state.targets['project-a/web'].armed) 'changed HTTP registration requires a fresh healthy baseline'
  $f.config.targets[0].Remove('expectedBody')
  $f.config.targets[0].expectedJson = @{ status = 'ok'; service = 'lab-web' }
  $configPath = Join-Path $f.config.stateDirectory 'config.json'
  [IO.File]::WriteAllText($configPath, ($f.config | ConvertTo-Json -Depth 10))
  $validated = Read-LabRecoveryConfig $configPath
  Assert-True ($validated.targets[0].expectedJson.service -eq 'lab-web') 'production-style JSON target config validates'
  $f.config.stateDirectory = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  [IO.File]::WriteAllText($configPath, ($f.config | ConvertTo-Json -Depth 10))
  $rejected = $false
  try { $null = Read-LabRecoveryConfig $configPath } catch { $rejected = $true }
  Assert-True $rejected 'runtime state inside the real Git checkout is rejected'

  $node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
  $arguments = @('space value', 'quote"value', 'trailing\', '$(not-executed)', '', $PSScriptRoot)
  $result = Invoke-LabProcess $node (@('-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))') + $arguments) 5
  $actual = $result.Out | ConvertFrom-Json
  Assert-True ($result.ExitCode -eq 0 -and $actual.Count -eq $arguments.Count -and
    ($actual -join '|') -ceq ($arguments -join '|')) 'native argument passing preserves quotes, spaces, backslashes and Unicode paths'
  $timer = [Diagnostics.Stopwatch]::StartNew()
  $result = Invoke-LabProcess $node @('-e', 'setTimeout(()=>{},10000)') 1
  $timer.Stop()
  Assert-True ($result.TimedOut -and $timer.Elapsed.TotalSeconds -lt 4) 'stalled CLI is bounded by a process deadline'

  $f = New-Fixture
  $serverFile = Join-Path $f.config.stateDirectory 'http-probe.cjs'
  $serverCode = "const h=require('node:http');const s=h.createServer((q,r)=>{r.setHeader('Content-Type','application/json');r.end(JSON.stringify({service:'lab-web',status:'ok'},null,2))});s.listen(0,'127.0.0.1',()=>process.stdout.write(String(s.address().port)+'\n'));"
  [IO.File]::WriteAllText($serverFile, $serverCode)
  $start = New-Object Diagnostics.ProcessStartInfo
  $start.FileName = $node; $start.Arguments = '"' + $serverFile + '"'
  $start.UseShellExecute = $false; $start.CreateNoWindow = $true; $start.RedirectStandardOutput = $true
  $server = New-Object Diagnostics.Process
  $server.StartInfo = $start
  try {
    $null = $server.Start()
    $line = $server.StandardOutput.ReadLineAsync()
    if (-not $line.Wait(5000)) { throw 'Local HTTP fixture startup timed out.' }
    $port = [int]$line.Result
    $target = @{ url = "http://127.0.0.1:$port/health/live"; expectedJson = @{ status = 'ok'; service = 'lab-web' } }
    Assert-True (Test-LabHttp $target 2) 'HTTP JSON contract accepts whitespace and key-order differences'
    $target.expectedJson.service = 'different-service'
    Assert-True (-not (Test-LabHttp $target 2)) 'HTTP JSON contract rejects another service response'
  } finally {
    if (-not $server.HasExited) { $server.Kill(); $null = $server.WaitForExit(1000) }
    $server.Dispose()
  }
  Write-Output "PASS: $script:passed assertions on PowerShell $($PSVersionTable.PSVersion)"
} finally {
  foreach ($directory in $script:directories) {
    # Only known files in freshly created test directories; no recursive removal.
    foreach ($name in @('state.json', 'maintenance.project-a.web.json', 'config.json', 'http-probe.cjs')) {
      $path = Join-Path $directory $name
      if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
    }
    [IO.Directory]::Delete($directory)
  }
}
