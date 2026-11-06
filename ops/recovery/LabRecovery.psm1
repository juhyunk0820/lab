# Compatible with Windows PowerShell 5.1 and PowerShell 7. No shell commands.
Set-StrictMode -Version 2.0

function ConvertTo-LabHashtable {
  param($Value)
  if ($null -eq $Value) { return $null }
  # PowerShell 7.5+ auto-parses JSON ISO dates; 5.1 returns strings. Normalize
  # before later string parsing so UTC Kind is not lost through culture formatting.
  if ($Value -is [datetime]) { return $Value.ToUniversalTime().ToString('o') }
  if ($Value -is [datetimeoffset]) { return $Value.UtcDateTime.ToString('o') }
  if ($Value -is [System.Collections.IDictionary]) {
    $map = @{}
    foreach ($key in $Value.Keys) { $map[$key] = ConvertTo-LabHashtable $Value[$key] }
    return $map
  }
  if ($Value -is [pscustomobject]) {
    $map = @{}
    foreach ($property in $Value.PSObject.Properties) {
      $map[$property.Name] = ConvertTo-LabHashtable $property.Value
    }
    return $map
  }
  if ($Value -is [array]) {
    $items = @($Value | ForEach-Object { ConvertTo-LabHashtable $_ })
    return ,$items
  }
  return $Value
}

function ConvertTo-LabNativeArgument {
  param([AllowEmptyString()][string]$Value)
  # Windows CRT quoting for ProcessStartInfo.Arguments on .NET Framework.
  $quoted = [regex]::Replace($Value, '(\\*)"', '$1$1\"')
  $quoted = [regex]::Replace($quoted, '(\\+)$', '$1$1')
  return '"' + $quoted + '"'
}

function Invoke-LabProcess {
  param([string]$FilePath, [string[]]$Arguments, [int]$TimeoutSeconds = 10)
  $start = New-Object System.Diagnostics.ProcessStartInfo
  $start.FileName = $FilePath
  $start.UseShellExecute = $false
  $start.CreateNoWindow = $true
  $start.RedirectStandardOutput = $true
  $start.RedirectStandardError = $true
  if ($null -ne $start.PSObject.Properties['ArgumentList']) {
    foreach ($argument in $Arguments) { $start.ArgumentList.Add($argument) }
  } else {
    $start.Arguments = (($Arguments | ForEach-Object { ConvertTo-LabNativeArgument $_ }) -join ' ')
  }
  foreach ($key in @('DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')) {
    $start.EnvironmentVariables.Remove($key)
  }
  $process = New-Object System.Diagnostics.Process
  $process.StartInfo = $start
  try {
    $null = $process.Start()
    $stdout = $process.StandardOutput.ReadToEndAsync()
    $stderr = $process.StandardError.ReadToEndAsync()
    if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
      # Only this CLI process is killed. The engine and its containers are not killed.
      try { $process.Kill() } catch {}
      $null = $process.WaitForExit(1000)
      return @{ ExitCode = -1; TimedOut = $true; Out = ''; Error = 'command-timeout' }
    }
    return @{
      ExitCode = $process.ExitCode; TimedOut = $false
      Out = $stdout.GetAwaiter().GetResult().Trim()
      Error = $stderr.GetAwaiter().GetResult()
    }
  } finally { $process.Dispose() }
}

function Test-LabHttp {
  param([hashtable]$Target, [int]$TimeoutSeconds)
  Add-Type -AssemblyName System.Net.Http
  $handler = New-Object System.Net.Http.HttpClientHandler
  $handler.AllowAutoRedirect = $false
  $handler.UseProxy = $false
  $client = New-Object System.Net.Http.HttpClient($handler)
  $client.Timeout = [TimeSpan]::FromSeconds($TimeoutSeconds)
  $client.MaxResponseContentBufferSize = 4096
  $response = $null
  try {
    $response = $client.GetAsync([string]$Target.url).GetAwaiter().GetResult()
    if ([int]$response.StatusCode -ne 200) { return $false }
    $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    if ($Target.ContainsKey('expectedJson')) {
      $actual = ConvertTo-LabHashtable ($body | ConvertFrom-Json)
      if ($actual -isnot [hashtable]) { return $false }
      foreach ($key in $Target.expectedJson.Keys) {
        if (-not $actual.ContainsKey($key) -or $actual[$key] -isnot [string] -or
            $actual[$key] -cne $Target.expectedJson[$key]) { return $false }
      }
      return $true
    }
    return $body -ceq [string]$Target.expectedBody
  } catch { return $false }
  finally {
    if ($null -ne $response) { $response.Dispose() }
    $client.Dispose()
    $handler.Dispose()
  }
}

function Read-LabRecoveryConfig {
  param([string]$Path)
  $config = ConvertTo-LabHashtable (Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json)
  if ($config.schemaVersion -ne 1) { throw 'Unsupported config schemaVersion.' }
  foreach ($name in @('dockerContext', 'expectedDockerEndpoint', 'stateDirectory', 'targets', 'policy')) {
    if (-not $config.ContainsKey($name)) { throw "Missing config field: $name" }
  }
  if ($config.dockerContext -notmatch '^[a-zA-Z0-9][a-zA-Z0-9_.-]*$') { throw 'Invalid dockerContext.' }
  if ($config.expectedDockerEndpoint -notmatch '^(npipe:////\./pipe/[^\s]+|unix:///[^\s]+)$') {
    throw 'Only an explicit local Docker pipe or Unix socket is supported.'
  }
  $config.stateDirectory = [Environment]::ExpandEnvironmentVariables([string]$config.stateDirectory)
  if (-not [IO.Path]::IsPathRooted($config.stateDirectory)) { throw 'stateDirectory must be absolute.' }
  $config.stateDirectory = [IO.Path]::GetFullPath($config.stateDirectory)
  # Installed copies may live beside their state in AppData. Only an actual Git
  # checkout is excluded; directory depth is not evidence that it is a repository.
  $repoPath = $null
  $ancestor = New-Object IO.DirectoryInfo($PSScriptRoot)
  while ($null -ne $ancestor) {
    if (Test-Path -LiteralPath (Join-Path $ancestor.FullName '.git')) {
      $repoPath = $ancestor.FullName
      break
    }
    $ancestor = $ancestor.Parent
  }
  $separator = [IO.Path]::DirectorySeparatorChar
  if ($repoPath -and ($config.stateDirectory.Equals($repoPath, [StringComparison]::OrdinalIgnoreCase) -or
      $config.stateDirectory.StartsWith($repoPath + $separator, [StringComparison]::OrdinalIgnoreCase))) {
    throw 'Runtime state and logs must be outside this repository.'
  }
  $ranges = @{
    failureThreshold = @(2, 20); successThreshold = @(1, 20)
    startupGraceSeconds = @(0, 3600); cooldownSeconds = @(0, 86400)
    maxRestarts = @(1, 20); restartWindowSeconds = @(1, 86400)
    commandTimeoutSeconds = @(1, 60); restartTimeoutSeconds = @(2, 120)
    stopTimeoutSeconds = @(1, 60); engineFailureThreshold = @(1, 20)
  }
  foreach ($name in $ranges.Keys) {
    $value = $config.policy[$name]
    if ($null -eq $value -or "$value" -notmatch '^\d+$' -or
        [int]$value -lt $ranges[$name][0] -or [int]$value -gt $ranges[$name][1]) {
      throw "Invalid policy field: $name"
    }
    $config.policy[$name] = [int]$value
  }
  if ($config.policy.restartTimeoutSeconds -le $config.policy.stopTimeoutSeconds) {
    throw 'restartTimeoutSeconds must exceed stopTimeoutSeconds.'
  }
  $keys = @{}
  if (@($config.targets).Count -eq 0) { throw 'At least one explicit target is required.' }
  foreach ($target in $config.targets) {
    foreach ($name in @('project', 'service')) {
      if ($target[$name] -cnotmatch '^[a-z0-9][a-z0-9_.-]*$') { throw "Invalid target $name" }
    }
    $key = "$($target.project)/$($target.service)"
    if ($keys.ContainsKey($key)) { throw 'Duplicate target.' }
    $keys[$key] = $true
    if ($target.expectedImageId -cnotmatch '^sha256:[0-9a-f]{64}$') { throw "Invalid expectedImageId for $key" }
    $uri = $null
    if (-not [Uri]::TryCreate([string]$target.url, [UriKind]::Absolute, [ref]$uri) -or
        $uri.Scheme -ne 'http' -or $uri.Host -notin @('127.0.0.1', '[::1]', '::1') -or
        $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/health/live') {
      throw "Target $key must use a literal loopback HTTP /health/live URL."
    }
    if ($null -eq $target.containerPort -or "$($target.containerPort)" -notmatch '^\d+$' -or
        [int]$target.containerPort -lt 1 -or [int]$target.containerPort -gt 65535) {
      throw "Invalid containerPort for $key"
    }
    $hasBody = $target.ContainsKey('expectedBody')
    $hasJson = $target.ContainsKey('expectedJson')
    if ($hasBody -eq $hasJson) { throw "Use exactly one of expectedBody or expectedJson for $key" }
    if ($hasBody -and ([string]::IsNullOrEmpty($target.expectedBody) -or $target.expectedBody.Length -gt 1024)) {
      throw "Invalid expectedBody for $key"
    }
    if ($hasJson) {
      if ($target.expectedJson -isnot [hashtable] -or $target.expectedJson.Count -lt 1 -or $target.expectedJson.Count -gt 16) {
        throw "Invalid expectedJson for $key"
      }
      foreach ($expected in $target.expectedJson.Values) {
        if ($expected -isnot [string] -or $expected.Length -gt 128) { throw "expectedJson values must be short strings for $key" }
      }
    }
  }
  return $config
}

function New-LabRecoveryState {
  return @{ schemaVersion = 1; engineFailures = 0; engineStatus = ''; targets = @{} }
}

function Save-LabRecoveryState {
  param([hashtable]$State, [string]$Path)
  $temporary = $Path + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
  try {
    [IO.File]::WriteAllText($temporary, (($State | ConvertTo-Json -Depth 20) + "`n"), (New-Object Text.UTF8Encoding($false)))
    if ([IO.File]::Exists($Path)) { [IO.File]::Replace($temporary, $Path, [System.Management.Automation.Language.NullString]::Value) }
    else { [IO.File]::Move($temporary, $Path) }
  } finally { if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) } }
}

function Get-LabMaintenance {
  param([string]$StateDirectory, [string]$Key, [datetime]$Now)
  foreach ($name in @('maintenance.json', ('maintenance.' + $Key.Replace('/', '.') + '.json'))) {
    $path = Join-Path $StateDirectory $name
    if ([IO.File]::Exists($path)) {
      try {
        $marker = ConvertTo-LabHashtable (Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json)
        $until = [datetime]::Parse($marker.untilUtc).ToUniversalTime()
        if ($Now -ge $until) { return 'maintenance-expired' }
        return 'maintenance'
      } catch { return 'maintenance-invalid' }
    }
  }
  return ''
}

function Get-LabTargetSnapshot {
  param([scriptblock]$Docker, [string]$Id, [int]$Timeout)
  # Select fields only: do not fetch/log container environment variables or health output.
  $format = '{"Id":{{json .Id}},"Image":{{json .Image}},"Running":{{json .State.Running}},"Paused":{{json .State.Paused}},"Restarting":{{json .State.Restarting}},"Status":{{json .State.Status}},"StartedAt":{{json .State.StartedAt}},"RestartCount":{{json .RestartCount}},"Project":{{json (index .Config.Labels "com.docker.compose.project")}},"Service":{{json (index .Config.Labels "com.docker.compose.service")}},"OptIn":{{json (index .Config.Labels "io.lab.recovery.enabled")}},"OneOff":{{json (index .Config.Labels "com.docker.compose.oneoff")}},"Ports":{{json .NetworkSettings.Ports}},"Health":{{if .State.Health}}{{json .State.Health.Status}}{{else}}null{{end}}}'
  $reply = & $Docker @('container', 'inspect', '--format', $format, $Id) $Timeout
  if ($reply.ExitCode -ne 0) { return $null }
  try { return ConvertTo-LabHashtable ($reply.Out | ConvertFrom-Json) }
  catch { return $null }
}

function Test-LabTargetIdentity {
  param([hashtable]$Snapshot, [hashtable]$Target, [string]$Id)
  if ($null -eq $Snapshot -or $Snapshot.Id -cne $Id -or
      $Snapshot.Project -cne $Target.project -or $Snapshot.Service -cne $Target.service -or
      $Snapshot.OptIn -cne 'true' -or $Snapshot.OneOff -ine 'false' -or
      $Snapshot.Image -cne $Target.expectedImageId) { return $false }
  $uri = [Uri]$Target.url
  $portKey = "$($Target.containerPort)/tcp"
  if ($null -eq $Snapshot.Ports -or -not $Snapshot.Ports.ContainsKey($portKey)) { return $false }
  $hostIp = $uri.Host.Trim('[', ']')
  $bindings = @($Snapshot.Ports[$portKey] | Where-Object {
    $_.HostIp -eq $hostIp -and [int]$_.HostPort -eq $uri.Port
  })
  return $bindings.Count -eq 1
}

function Add-LabTransition {
  param([hashtable]$Entry, [string]$Status, [string]$Key, [datetime]$Now, $Events,
    [string]$Level = 'info')
  if ($Entry.status -cne $Status) {
    $Events.Add(@{ utc = $Now.ToString('o'); target = $Key; status = $Status; level = $Level })
    $Entry.status = $Status
  }
}

function Invoke-LabRecoveryCycle {
  param([hashtable]$Config, [hashtable]$State, [scriptblock]$Docker,
    [scriptblock]$HttpProbe, [scriptblock]$Checkpoint = {}, [datetime]$Now = [datetime]::UtcNow)
  $events = New-Object 'System.Collections.Generic.List[object]'
  $policy = $Config.policy
  $timeout = $policy.commandTimeoutSeconds
  $endpoint = & $Docker @('context', 'inspect', $Config.dockerContext, '--format', '{{.Endpoints.docker.Host}}') $timeout
  $engineState = 'endpoint-mismatch'
  if ($endpoint.ExitCode -eq 0 -and $endpoint.Out -ceq $Config.expectedDockerEndpoint) {
    $engine = & $Docker @('version', '--format', '{{.Server.Version}}') $timeout
    $engineState = 'available'
    if ($engine.ExitCode -ne 0 -or [string]::IsNullOrWhiteSpace($engine.Out)) {
      $engineState = 'unavailable'
      if ($engine.Error -match '(?i)permission denied|access is denied|access denied') { $engineState = 'access-denied' }
    }
  }
  if ($engineState -ne 'available') {
    $State.engineFailures++
    foreach ($key in $State.targets.Keys) {
      $State.targets[$key].failures = 0
      $State.targets[$key].successes = 0
      $State.targets[$key].armed = $false
    }
    if ($State.engineStatus -cne $engineState -and
        ($engineState -ne 'unavailable' -or $State.engineFailures -ge $policy.engineFailureThreshold)) {
      $events.Add(@{ utc = $Now.ToString('o'); target = 'engine'; status = $engineState; level = 'error' })
      $State.engineStatus = $engineState
    }
    # Shared-engine failure is observation only. No start/restart/down/up commands.
    return @{ engine = $engineState; events = @($events.ToArray()); targets = $State.targets }
  }
  if ($State.engineStatus -ne 'available') {
    $events.Add(@{ utc = $Now.ToString('o'); target = 'engine'; status = 'available'; level = 'info' })
    $State.engineStatus = 'available'
  }
  $State.engineFailures = 0
  foreach ($target in $Config.targets) {
    $key = "$($target.project)/$($target.service)"
    if (-not $State.targets.ContainsKey($key)) {
      $State.targets[$key] = @{
        status = ''; containerId = ''; startedAt = ''; armed = $false; failures = 0
        successes = 0; blocked = $false; attempts = @(); lastAttemptUtc = ''; restartCount = 0
      }
    }
    $entry = $State.targets[$key]
    $contractParts = @($target.project, $target.service, $target.expectedImageId, $target.url, [string]$target.containerPort)
    if ($target.ContainsKey('expectedJson')) {
      foreach ($field in @($target.expectedJson.Keys | Sort-Object)) { $contractParts += "$field=$($target.expectedJson[$field])" }
    } else { $contractParts += [string]$target.expectedBody }
    $contract = $contractParts -join "`n"
    if (-not $entry.ContainsKey('contract') -or $entry.contract -cne $contract) {
      $entry.contract = $contract
      $entry.armed = $false; $entry.failures = 0; $entry.successes = 0
    }
    $maintenance = Get-LabMaintenance $Config.stateDirectory $key $Now
    if ($maintenance) {
      $entry.failures = 0; $entry.successes = 0; $entry.armed = $false
      $level = 'info'; if ($maintenance -ne 'maintenance') { $level = 'warning' }
      Add-LabTransition $entry $maintenance $key $Now $events $level
      continue
    }
    $listed = & $Docker @('container', 'ls', '--all', '--quiet', '--no-trunc',
      '--filter', "label=com.docker.compose.project=$($target.project)",
      '--filter', "label=com.docker.compose.service=$($target.service)",
      '--filter', 'label=io.lab.recovery.enabled=true') $timeout
    $ids = @($listed.Out -split '\r?\n' | Where-Object { $_ -match '^[a-f0-9]{64}$' })
    if ($listed.ExitCode -ne 0 -or $ids.Count -ne 1) {
      $entry.armed = $false; $entry.failures = 0; $entry.successes = 0
      Add-LabTransition $entry 'target-missing-or-ambiguous' $key $Now $events 'warning'
      continue
    }
    $snapshot = Get-LabTargetSnapshot $Docker $ids[0] $timeout
    if (-not (Test-LabTargetIdentity $snapshot $target $ids[0])) {
      $entry.armed = $false; $entry.failures = 0; $entry.successes = 0
      Add-LabTransition $entry 'identity-mismatch' $key $Now $events 'error'
      continue
    }
    if (-not $snapshot.Running -or $snapshot.Paused -or $snapshot.Restarting -or $snapshot.Status -cne 'running') {
      $entry.armed = $false; $entry.failures = 0; $entry.successes = 0
      Add-LabTransition $entry 'not-running' $key $Now $events 'warning'
      continue
    }
    if ($entry.containerId -cne $snapshot.Id -or $entry.startedAt -cne $snapshot.StartedAt) {
      $entry.containerId = $snapshot.Id; $entry.startedAt = $snapshot.StartedAt
      $entry.armed = $false; $entry.failures = 0; $entry.successes = 0
    }
    if ([int]$snapshot.RestartCount -gt [int]$entry.restartCount) {
      $events.Add(@{ utc = $Now.ToString('o'); target = $key; status = 'process-restarted'; level = 'warning'; count = [int]$snapshot.RestartCount })
    }
    $entry.restartCount = [int]$snapshot.RestartCount
    try { $age = ($Now - [datetime]::Parse($snapshot.StartedAt).ToUniversalTime()).TotalSeconds }
    catch { $age = -1 }
    if ($age -lt $policy.startupGraceSeconds) {
      Add-LabTransition $entry 'startup-grace' $key $Now $events
      continue
    }
    if ($snapshot.Health -notin @('healthy', 'unhealthy')) {
      $entry.failures = 0; $entry.successes = 0
      Add-LabTransition $entry 'liveness-unavailable' $key $Now $events 'warning'
      continue
    }
    $httpOk = & $HttpProbe $target $timeout
    if ($snapshot.Health -eq 'healthy' -and $httpOk) {
      $entry.failures = 0; $entry.successes++
      if ($entry.successes -ge $policy.successThreshold) {
        $entry.armed = $true
        $status = 'healthy'; if ($entry.blocked) { $status = 'healthy-blocked' }
        Add-LabTransition $entry $status $key $Now $events
      } else { Add-LabTransition $entry 'warming' $key $Now $events }
      continue
    }
    $entry.successes = 0
    if ($snapshot.Health -ne 'unhealthy' -or $httpOk) {
      $entry.failures = 0
      Add-LabTransition $entry 'probe-disagreement' $key $Now $events 'warning'
      continue
    }
    if (-not $entry.armed) {
      $entry.failures = 0
      Add-LabTransition $entry 'unhealthy-never-armed' $key $Now $events 'warning'
      continue
    }
    $entry.failures++
    if ($entry.failures -lt $policy.failureThreshold) {
      Add-LabTransition $entry 'suspect' $key $Now $events
      continue
    }
    if ($entry.blocked) {
      Add-LabTransition $entry 'restart-blocked' $key $Now $events 'error'
      continue
    }
    $entry.attempts = @($entry.attempts | Where-Object {
      ($Now - [datetime]::Parse($_).ToUniversalTime()).TotalSeconds -lt $policy.restartWindowSeconds
    })
    if ($entry.attempts.Count -ge $policy.maxRestarts) {
      $entry.blocked = $true
      Add-LabTransition $entry 'restart-blocked' $key $Now $events 'error'
      & $Checkpoint
      continue
    }
    if ($entry.lastAttemptUtc -and
        ($Now - [datetime]::Parse($entry.lastAttemptUtc).ToUniversalTime()).TotalSeconds -lt $policy.cooldownSeconds) {
      Add-LabTransition $entry 'cooldown' $key $Now $events 'warning'
      continue
    }
    # Reprobe HTTP before the final inspection, so a slow HTTP timeout does not
    # leave an old running-state observation immediately before mutation.
    if (& $HttpProbe $target $timeout) {
      $entry.failures = 0
      Add-LabTransition $entry 'changed-before-action' $key $Now $events 'warning'
      continue
    }
    # Revalidate exact ID, identity and running state immediately before the sole mutation.
    $current = Get-LabTargetSnapshot $Docker $snapshot.Id $timeout
    if (-not (Test-LabTargetIdentity $current $target $snapshot.Id) -or
        -not $current.Running -or $current.Paused -or $current.Restarting -or
        $current.Status -cne 'running' -or $current.Health -cne 'unhealthy' -or
        $current.StartedAt -cne $snapshot.StartedAt -or $current.RestartCount -ne $snapshot.RestartCount) {
      $entry.failures = 0
      Add-LabTransition $entry 'changed-before-action' $key $Now $events 'warning'
      continue
    }
    $maintenance = Get-LabMaintenance $Config.stateDirectory $key $Now
    if ($maintenance) {
      $entry.armed = $false; $entry.failures = 0; $entry.successes = 0
      Add-LabTransition $entry $maintenance $key $Now $events 'warning'
      continue
    }
    $entry.attempts = @($entry.attempts) + @($Now.ToString('o'))
    $entry.lastAttemptUtc = $Now.ToString('o')
    $entry.armed = $false; $entry.failures = 0; $entry.successes = 0
    Add-LabTransition $entry 'restart-requested' $key $Now $events 'warning'
    # Durable budget is mandatory before sending a potentially ambiguous request.
    & $Checkpoint
    $reply = & $Docker @('container', 'restart', '--time', [string]$policy.stopTimeoutSeconds, $snapshot.Id) $policy.restartTimeoutSeconds
    if ($reply.ExitCode -ne 0) { Add-LabTransition $entry 'restart-outcome-unknown' $key $Now $events 'error' }
  }
  return @{ engine = 'available'; events = @($events.ToArray()); targets = $State.targets }
}

Export-ModuleMember -Function ConvertTo-LabHashtable, Invoke-LabProcess, Test-LabHttp,
  Read-LabRecoveryConfig, New-LabRecoveryState, Save-LabRecoveryState, Invoke-LabRecoveryCycle
