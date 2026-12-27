#requires -Version 7.0
Set-StrictMode -Version Latest

function Invoke-DeliveryProcess {
  param([string]$File, [string[]]$Arguments, [hashtable]$Environment = @{}, [int]$Timeout = 30)
  $start = [Diagnostics.ProcessStartInfo]::new()
  $start.FileName = $File; $start.UseShellExecute = $false; $start.CreateNoWindow = $true
  $start.RedirectStandardOutput = $true; $start.RedirectStandardError = $true
  foreach ($argument in $Arguments) { $start.ArgumentList.Add($argument) }
  foreach ($key in @($start.Environment.Keys)) {
    if ($key -like 'LAB_*' -or $key -like 'COMPOSE_*' -or $key -in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
      $start.Environment.Remove($key) | Out-Null
    }
  }
  foreach ($key in $Environment.Keys) { $start.Environment[$key] = [string]$Environment[$key] }
  $process = [Diagnostics.Process]::new(); $process.StartInfo = $start
  try {
    $process.Start() | Out-Null
    $stdout = $process.StandardOutput.ReadToEndAsync(); $stderr = $process.StandardError.ReadToEndAsync()
    if (-not $process.WaitForExit($Timeout * 1000)) {
      try { $process.Kill($true) } catch {}
      $process.WaitForExit(1000) | Out-Null
      throw 'Delivery command exceeded its deadline; operation outcome may be unknown.'
    }
    return @{ code = $process.ExitCode; output = $stdout.GetAwaiter().GetResult().Trim(); error = $stderr.GetAwaiter().GetResult() }
  } finally { $process.Dispose() }
}

function Get-DeliveryExecutable {
  param([string]$Name)
  return (Get-Command $Name -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
}

function Invoke-DeliveryDocker {
  param([string[]]$Arguments, [hashtable]$Environment = @{}, [int]$Timeout = 30, [switch]$AllowFailure)
  $reply = Invoke-DeliveryProcess (Get-DeliveryExecutable docker) (@('--context','desktop-linux') + $Arguments) $Environment $Timeout
  if (-not $AllowFailure -and $reply.code -ne 0) { throw 'Docker deployment command failed (details suppressed).' }
  return $reply
}

function Invoke-DeliveryGit {
  param([string]$Repository, [string[]]$Arguments)
  $reply = Invoke-DeliveryProcess (Get-DeliveryExecutable git) (@('-C', $Repository) + $Arguments)
  if ($reply.code -ne 0) { throw 'Git source validation failed.' }
  return $reply.output
}

function Assert-LabDeliverySource {
  param([string]$Repository, [string]$Commit)
  if ($Commit -cnotmatch '^[0-9a-f]{40}$') { throw 'A lowercase 40-character commit is required.' }
  if ((Invoke-DeliveryGit $Repository @('rev-parse','HEAD')) -cne $Commit) { throw 'Checkout HEAD differs from requested commit.' }
  if (Invoke-DeliveryGit $Repository @('status','--porcelain=v1','--untracked-files=all')) { throw 'Checkout is dirty; promotion refused.' }
  $required = @('ops/delivery/Promote-Lab.ps1','ops/delivery/LabDelivery.psm1','ops/delivery/verify-image-archive.py','ops/delivery/check-http.mjs','compose.yaml','compose.db.yaml','compose.db-web.yaml','compose.logs.yaml')
  $null = Invoke-DeliveryGit $Repository (@('ls-files','--error-unmatch','--') + $required)
  foreach ($path in $required) {
    $file = Get-Item -LiteralPath (Join-Path $Repository $path)
    if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Trusted source file may not be a reparse point.' }
  }
}

function Get-LabReleaseChanges {
  param([string]$Repository, [string]$PreviousCommit, [string]$Commit)
  if ($PreviousCommit -cnotmatch '^[0-9a-f]{40}$' -or $Commit -cnotmatch '^[0-9a-f]{40}$') { throw 'Invalid release comparison commit.' }
  $raw = Invoke-DeliveryGit $Repository @('diff','--name-only','--no-renames',$PreviousCommit,$Commit,'--')
  $paths = @($raw -split '\r?\n' | Where-Object { $_ })
  return Get-LabReleaseChangeKinds $paths
}

function Get-LabReleaseChangeKinds {
  param([string[]]$Paths)
  $paths = @($Paths)
  $schema = @($paths | Where-Object { $_ -match '^ops/db/((?:migrations|catalog|operations)/|roles\.sql$|metadata\.sql$|migration-(start|end)\.sql$|apply\.sh$)' })
  $hostFiles = @($paths | Where-Object { $_ -match '^compose(?:\.db|\.db-web|\.logs|\.owner|\.preview|\.catalog-prod|\.catalog-editor|\.trading-performance|\.trading-editor)?\.yaml$|^ops/public-preview\.conf$' })
  $hostFiles += @($paths | Where-Object { $_ -cin @('compose.kis-reports.yaml','compose.lab-graph.yaml') })
  # Delivery/monitor/backup tooling updates are reported, not mislabelled as SQL migrations.
  $tools = @($paths | Where-Object { $_ -like 'ops/*' -and $_ -notin $schema -and $_ -notin $hostFiles })
  return @{ paths = $paths; schema = $schema; host = $hostFiles; tools = $tools }
}

function Write-DeliveryJson {
  param([string]$Path, $Value)
  $temporary = $Path + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
  try {
    [IO.File]::WriteAllText($temporary, (($Value | ConvertTo-Json -Depth 30) + "`n"), [Text.UTF8Encoding]::new($false))
    if ([IO.File]::Exists($Path)) { [IO.File]::Replace($temporary, $Path, [System.Management.Automation.Language.NullString]::Value) }
    else { [IO.File]::Move($temporary, $Path) }
  } finally { if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) } }
}

function Read-DeliveryJson {
  param([string]$Path)
  return ConvertFrom-DeliveryJson ([IO.File]::ReadAllText($Path))
}

function ConvertFrom-DeliveryJson {
  param([string]$Text)
  if ((Get-Command ConvertFrom-Json).Parameters.ContainsKey('DateKind')) {
    $parsed = ConvertFrom-Json -InputObject $Text -AsHashtable -NoEnumerate -DateKind String
  } else {
    $parsed = ConvertFrom-Json -InputObject $Text -AsHashtable -NoEnumerate
  }
  if ($parsed -is [array]) { return ,$parsed }
  return $parsed
}

function Get-DeliveryHash {
  param([string]$Path)
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Copy-LabDeliveryArtifact {
  param([string]$ArtifactDirectory, [string]$Destination, [string]$Commit, [string]$Repository)
  $directory = Get-Item -LiteralPath $ArtifactDirectory
  if (-not $directory.PSIsContainer -or ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'ArtifactDirectory must be a regular directory.' }
  $resolved = $directory.FullName.TrimEnd('\','/')
  $repoPath = [IO.Path]::GetFullPath($Repository).TrimEnd('\','/')
  if ($resolved.Equals($repoPath, [StringComparison]::OrdinalIgnoreCase) -or $resolved.StartsWith($repoPath + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Artifacts must be outside the trusted checkout.'
  }
  $entries = @(Get-ChildItem -LiteralPath $resolved -Force)
  if ($entries.Count -ne 2 -or @($entries | Where-Object { $_.Name -notin @('manifest.json','lab-web.tar.gz') -or $_.PSIsContainer -or ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) }).Count) {
    throw 'Artifact directory must contain exactly two regular expected files.'
  }
  if ((Get-Item -LiteralPath (Join-Path $resolved 'manifest.json')).Length -gt 65536) { throw 'Manifest exceeds size limit.' }
  if ((Get-Item -LiteralPath (Join-Path $resolved 'lab-web.tar.gz')).Length -gt 2GB) { throw 'Image archive exceeds size limit.' }
  [IO.Directory]::CreateDirectory($Destination) | Out-Null
  foreach ($name in @('manifest.json','lab-web.tar.gz')) {
    $inputFile = [IO.File]::Open((Join-Path $resolved $name), [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
    try {
      $outputFile = [IO.File]::Open((Join-Path $Destination $name), [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
      try { $inputFile.CopyTo($outputFile) } finally { $outputFile.Dispose() }
    } finally { $inputFile.Dispose() }
  }
  $manifest = Read-DeliveryJson (Join-Path $Destination 'manifest.json')
  if ($manifest.Count -ne 3 -or @('commit','imageId','sha256' | Where-Object { -not $manifest.ContainsKey($_) }).Count -ne 0 -or
      $manifest.commit -cne $Commit -or $manifest.imageId -cnotmatch '^sha256:[0-9a-f]{64}$' -or $manifest.sha256 -cnotmatch '^[0-9a-f]{64}$') {
    throw 'Invalid or mismatched release manifest.'
  }
  $archive = Join-Path $Destination 'lab-web.tar.gz'
  if ((Get-DeliveryHash $archive) -cne $manifest.sha256) { throw 'Image archive SHA256 mismatch.' }
  $artifact = @{ manifest = $manifest; archive = $archive; tag = "lab-web:git-$Commit" }
  $artifact.identity = Get-DeliveryArchiveIdentity $artifact
  return $artifact
}

function Get-DeliveryArchiveIdentity {
  param([hashtable]$Artifact)
  $manifest = $Artifact.manifest
  if ($manifest.commit -cnotmatch '^[0-9a-f]{40}$' -or $manifest.imageId -cnotmatch '^sha256:[0-9a-f]{64}$' -or
      $manifest.sha256 -cnotmatch '^[0-9a-f]{64}$' -or $Artifact.tag -cne "lab-web:git-$($manifest.commit)") { throw 'Invalid artifact identity contract.' }
  $file = Get-Item -LiteralPath $Artifact.archive
  if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.Length -gt 2GB) { throw 'Image archive must be a bounded regular file.' }
  if ((Get-DeliveryHash $file.FullName) -cne $manifest.sha256) { throw 'Image archive SHA256 mismatch.' }
  $verified = Invoke-DeliveryProcess (Get-DeliveryExecutable python) @((Join-Path $PSScriptRoot 'verify-image-archive.py'),$file.FullName,$manifest.commit,$manifest.imageId) @{} 180
  if ($verified.code -ne 0) { throw ('Image archive metadata validation failed: ' + $verified.error.Trim().Substring(0,[Math]::Min(256,$verified.error.Trim().Length))) }
  return ConvertFrom-DeliveryJson $verified.output
}

function Get-DeliveryImageInspection {
  param([string]$Reference)
  $reply = Invoke-DeliveryDocker @('image','inspect',$Reference) -AllowFailure
  if ($reply.code -ne 0) { return $null }
  $items = ConvertFrom-DeliveryJson $reply.output
  if ($items.Count -ne 1) { throw 'Local image inspection is ambiguous.' }
  $item = $items[0]
  $descriptor = $null
  if ($item.ContainsKey('Descriptor')) { $descriptor = $item.Descriptor }
  # Never emit Config.Env, history or other image config values.
  return @{ Id = $item.Id; Descriptor = $descriptor; RootFS = $item.RootFS; Os = $item.Os; Architecture = $item.Architecture }
}

function Resolve-DeliveryLocalIdentity {
  param([hashtable]$Identity, [hashtable]$Inspection)
  if (-not $Inspection -or $Inspection.Id -cnotmatch '^sha256:[0-9a-f]{64}$' -or
      $Inspection.Id -cnotin @($Identity.acceptedImageIds)) { throw 'Local image ID is not cryptographically proven by the archive.' }
  if ($Inspection.Os -cne $Identity.os -or $Inspection.Architecture -cne $Identity.architecture -or $Inspection.RootFS.Type -cne 'layers') { throw 'Local image platform or rootfs type differs from the archive.' }
  $actualLayers = @($Inspection.RootFS.Layers)
  $expectedLayers = @($Identity.diffIds)
  if ($actualLayers.Count -ne $expectedLayers.Count -or ($actualLayers -join '|') -cne ($expectedLayers -join '|')) { throw 'Local ordered rootfs layers differ from the verified archive bytes.' }
  if ($Inspection.Descriptor) {
    $descriptor = $Identity.rootDescriptor
    if (-not $descriptor -or $Inspection.Descriptor.digest -cne $descriptor.digest -or
        $Inspection.Descriptor.mediaType -cne $descriptor.mediaType -or $Inspection.Descriptor.size -ne $descriptor.size) { throw 'Local OCI descriptor differs from the byte-verified archive descriptor.' }
    if ($Inspection.Id -cne $Identity.configId -and $Inspection.Id -cne $descriptor.digest) { throw 'Local OCI ID does not match the verified descriptor.' }
  } elseif ($Inspection.Id -cne $Identity.configId) { throw 'An OCI local image ID requires a verified inspect descriptor.' }
  return @{ imageId = $Inspection.Id; localImageId = $Inspection.Id; artifactImageId = $Identity.imageId
    configId = $Identity.configId; descriptor = $Identity.rootDescriptor; diffIds = $expectedLayers }
}

function Resolve-LabLoadedImage {
  param([hashtable]$Artifact)
  $proof = Get-DeliveryArchiveIdentity $Artifact
  $inspection = Get-DeliveryImageInspection $Artifact.tag
  if (-not $inspection) { throw 'The verified commit tag is not loaded locally.' }
  $identity = Resolve-DeliveryLocalIdentity $proof $inspection
  $Artifact.localImageId = $identity.localImageId
  return $identity
}

function Import-LabDeliveryImage {
  param([hashtable]$Artifact)
  # Recompute proof from archive bytes even when a caller supplies cached metadata.
  $proof = Get-DeliveryArchiveIdentity $Artifact
  $existing = Get-DeliveryImageInspection $Artifact.tag
  if ($existing) {
    try { $identity = Resolve-DeliveryLocalIdentity $proof $existing }
    catch { throw ('Immutable commit tag points to an unverified local image: ' + $_.Exception.Message) }
    $Artifact.localImageId = $identity.localImageId
    $identity.reused = $true
    return $identity
  }
  try { $null = Invoke-DeliveryDocker @('image','load','--input',$Artifact.archive) @{} 180 }
  catch {
    # A timed-out CLI may still have completed server-side. Verify the tag before
    # declaring success; never blindly reload or accept a different image.
    if (-not (Get-DeliveryImageInspection $Artifact.tag)) { throw }
  }
  $actual = Get-DeliveryImageInspection $Artifact.tag
  if (-not $actual) { throw 'Loaded commit tag is missing.' }
  $identity = Resolve-DeliveryLocalIdentity $proof $actual
  $Artifact.localImageId = $identity.localImageId
  $identity.reused = $false
  return $identity
}

function Get-DeliveryContainer {
  param([string]$Project, [string]$Service)
  $listed = Invoke-DeliveryDocker @('container','ls','--all','--quiet','--no-trunc','--filter',"label=com.docker.compose.project=$Project",'--filter',"label=com.docker.compose.service=$Service")
  $ids = @($listed.output -split '\r?\n' | Where-Object { $_ -match '^[0-9a-f]{64}$' })
  if ($ids.Count -ne 1) { throw "Expected exactly one $Project/$Service container." }
  $inspected = Invoke-DeliveryDocker @('container','inspect',$ids[0])
  $items = ConvertFrom-DeliveryJson $inspected.output
  $item = $items[0]
  if ($item.Config.Labels['com.docker.compose.project'] -cne $Project -or $item.Config.Labels['com.docker.compose.service'] -cne $Service -or -not $item.State.Running) {
    throw 'Container identity or running state mismatch.'
  }
  return $item
}

function Invoke-LabHttpValidation {
  param([int]$Port, [string]$Mode = 'candidate')
  $reply = Invoke-DeliveryProcess (Get-DeliveryExecutable node) @((Join-Path $PSScriptRoot 'check-http.mjs'),"http://127.0.0.1:$Port/",$Mode) @{} 90
  if ($reply.code -ne 0) { throw 'HTTP public/readiness/permission validation failed.' }
}

function Test-LabDeliveryCandidate {
  param([string]$ImageId, [string]$Commit)
  $db = Get-DeliveryContainer 'lab-dev' 'db'
  $networks = @($db.NetworkSettings.Networks.Keys)
  if ($networks.Count -ne 1) { throw 'Development database network is ambiguous.' }
  $network = Invoke-DeliveryDocker @('network','inspect',$networks[0])
  $networkInfo = (ConvertFrom-DeliveryJson $network.output)[0]
  if ($networkInfo.Labels['com.docker.compose.project'] -cne 'lab-dev') { throw 'Expected lab-dev database network.' }
  $secret = @($db.Mounts | Where-Object { $_.Destination -ceq '/run/secrets/db_public_password' -and $_.Type -eq 'bind' -and -not $_.RW })
  if ($secret.Count -ne 1 -or -not (Test-Path -LiteralPath $secret[0].Source -PathType Leaf)) { throw 'Development public secret mount is missing.' }
  $sql = "SELECT current_user = 'lab_public' AND NOT (SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls FROM pg_roles WHERE rolname=current_user) AND has_table_privilege('published.projects','SELECT') AND NOT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND c.relkind IN ('r','p','v','m','f') AND (has_table_privilege(c.oid,'INSERT') OR has_table_privilege(c.oid,'UPDATE') OR has_table_privilege(c.oid,'DELETE') OR has_table_privilege(c.oid,'TRUNCATE'))) AND NOT has_database_privilege(current_database(),'TEMP');"
  $shell = 'export PGPASSWORD="$(cat /run/secrets/db_public_password)"; exec psql -X -h 127.0.0.1 -U lab_public -d lab -At -v ON_ERROR_STOP=1 -c "$1"'
  $permission = Invoke-DeliveryDocker @('exec',$db.Id,'sh','-c',$shell,'lab-public-permission',$sql)
  if ($permission.output -cne 't') { throw 'Development database role is not public read-only.' }
  $name = 'lab-ci-candidate-' + [Guid]::NewGuid().ToString('N')
  $id = $null
  try {
    $created = Invoke-DeliveryDocker @('container','create','--name',$name,'--label',"io.lab.delivery.candidate=$Commit",'--network',$networks[0],
      '--publish','127.0.0.1::3000','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges:true','--memory','512m','--cpus','1','--pids-limit','160',
      '--env','NODE_ENV=production','--env','HOSTNAME=0.0.0.0','--env','PORT=3000','--env',('LAB_DB_HOST=' + $db.Name.TrimStart('/')),
      '--env','LAB_DB_PUBLIC_PASSWORD_FILE=/run/secrets/db_public_password','--mount',("type=bind,source=$($secret[0].Source),target=/run/secrets/db_public_password,readonly"),$ImageId)
    $id = $created.output
    if ($id -cnotmatch '^[0-9a-f]{64}$') { throw 'Candidate container ID missing.' }
    $null = Invoke-DeliveryDocker @('container','start',$id)
    $details = Invoke-DeliveryDocker @('container','inspect',$id)
    $candidate = (ConvertFrom-DeliveryJson $details.output)[0]
    $port = [int]$candidate.NetworkSettings.Ports['3000/tcp'][0].HostPort
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $passed = $false
    while ($timer.Elapsed.TotalSeconds -lt 90) {
      try { Invoke-LabHttpValidation $port; $passed = $true; break }
      catch { Start-Sleep -Seconds 2 }
    }
    if (-not $passed) { throw 'Candidate failed readiness and HTTP verification.' }
    return @{ result = 'passed'; port = $port; imageId = $ImageId }
  } finally {
    # Exact ID created above only; no compose down, pruning or volume deletion.
    if ($id -and $id -cmatch '^[0-9a-f]{64}$') {
      $check = Invoke-DeliveryDocker @('container','inspect','--format','{{index .Config.Labels "io.lab.delivery.candidate"}}',$id) -AllowFailure
      if ($check.code -eq 0 -and $check.output -ceq $Commit) {
        $null = Invoke-DeliveryDocker @('container','rm','--force',$id)
      }
    }
  }
}

function Get-DeliveryStack {
  param([string]$Repository, [string]$RuntimeRoot)
  $web = Get-DeliveryContainer 'lab-prod' 'web'
  if ($web.Config.Labels['io.lab.recovery.enabled'] -cne 'true') { throw 'Production web has not opted into recovery.' }
  $binding = @($web.NetworkSettings.Ports['3000/tcp'])
  if ($binding.Count -ne 1 -or $binding[0].HostIp -cne '127.0.0.1' -or $binding[0].HostPort -cne '13180') { throw 'Unexpected production HTTP binding; manual host change required.' }
  $names = @($web.Config.Labels['com.docker.compose.project.config_files'] -split ',' | ForEach-Object { [IO.Path]::GetFileName($_) })
  $required = @('compose.yaml','compose.db.yaml','compose.db-web.yaml','compose.logs.yaml')
  $allowed = $required + @('compose.owner.yaml','compose.preview.yaml','compose.catalog-prod.yaml','compose.trading-performance.yaml')
  $allowed += @('compose.kis-reports.yaml','compose.lab-graph.yaml')
  if (@($names | Where-Object { $_ -notin $allowed }).Count -or @($required | Where-Object { $_ -notin $names }).Count -or $names.Count -ne @($names | Select-Object -Unique).Count) { throw 'Unrecognized production Compose stack.' }
  $null = Invoke-DeliveryGit $Repository (@('ls-files','--error-unmatch','--') + $names)
  $standardRoot = [IO.Path]::GetFullPath((Join-Path $env:USERPROFILE '.lab-server/lab-prod'))
  if ([IO.Path]::GetFullPath($RuntimeRoot) -ine $standardRoot) { throw 'Production runtime root differs from the registered standard path.' }
  $dbEnv = Join-Path $env:USERPROFILE '.lab-server/database/lab-prod/compose.db.env'
  if (-not (Test-Path -LiteralPath $dbEnv -PathType Leaf)) { throw 'Production DB path file missing; no initialization is performed.' }
  $environment = @{ LAB_IMAGE = $web.Config.Image; LAB_PORT = '13180'; LAB_EVENTS_DIR = (Join-Path $RuntimeRoot 'events') }
  $envMap = @{}
  foreach ($entry in $web.Config.Env) { $pair = $entry -split '=',2; $envMap[$pair[0]] = $pair[1] }
  if ('compose.trading-performance.yaml' -in $names) {
    $snapshotRoot = [IO.Path]::GetFullPath((Join-Path $env:USERPROFILE '.lab-server/trading-performance/snapshot'))
    $snapshotMount = @($web.Mounts | Where-Object { $_.Destination -ceq '/var/lib/lab-trading-snapshot' })
    if ('compose.catalog-prod.yaml' -notin $names -or $snapshotMount.Count -ne 1 -or $snapshotMount[0].Type -cne 'bind' -or $snapshotMount[0].RW -or
        [IO.Path]::GetFullPath($snapshotMount[0].Source) -ine $snapshotRoot -or $envMap.LAB_TRADING_PUBLIC_METRICS -notin @('0','1') -or
        $envMap.LAB_TRADING_SNAPSHOT_DIR -cne '/var/lib/lab-trading-snapshot' -or -not (Test-Path -LiteralPath $snapshotRoot -PathType Container)) {
      throw 'Trading performance snapshot mount or visibility differs from the registered local policy.'
    }
    $environment.LAB_TRADING_SNAPSHOT_ROOT = $snapshotRoot
    $environment.LAB_TRADING_PUBLIC_METRICS = $envMap.LAB_TRADING_PUBLIC_METRICS
  }
  $preservedFiles = @{}
  if ('compose.kis-reports.yaml' -in $names) {
    $reportFile = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'KisAiTrading/production/paper/data/lab-report-token'))
    $mount = @($web.Mounts | Where-Object { $_.Destination -ceq '/run/secrets/kis_report_reader' })
    if ('compose.owner.yaml' -notin $names -or $mount.Count -ne 1 -or $mount[0].Type -cne 'bind' -or $mount[0].RW -or
        [IO.Path]::GetFullPath($mount[0].Source) -ine $reportFile -or -not (Test-Path -LiteralPath $reportFile -PathType Leaf)) {
      throw 'KIS reports require the owner configuration and the private read-only production paper report token file.'
    }
    $environment.LAB_KIS_REPORT_READER_FILE = $reportFile
    $preservedFiles[$reportFile] = Get-DeliveryHash $reportFile
  }
  if ('compose.lab-graph.yaml' -in $names) {
    $keyFile = [IO.Path]::GetFullPath((Join-Path $RuntimeRoot 'openai-key'))
    $mount = @($web.Mounts | Where-Object { $_.Destination -ceq '/run/secrets/openai_key' })
    if ($mount.Count -ne 1 -or $mount[0].Type -cne 'bind' -or $mount[0].RW -or
        [IO.Path]::GetFullPath($mount[0].Source) -ine $keyFile -or -not (Test-Path -LiteralPath $keyFile -PathType Leaf)) {
      throw 'The knowledge graph requires its private read-only API key file in the registered runtime.'
    }
    $environment.LAB_OPENAI_KEY_SOURCE = $keyFile
    $preservedFiles[$keyFile] = Get-DeliveryHash $keyFile
  }
  if ('compose.owner.yaml' -in $names) {
    $environment.LAB_OWNER_FILE = Join-Path $RuntimeRoot 'owner.json'
    if (-not (Test-Path -LiteralPath $environment.LAB_OWNER_FILE -PathType Leaf)) { throw 'Existing owner configuration missing.' }
    $environment.LAB_OWNER_ORIGIN = $envMap.LAB_OWNER_ORIGIN
    $preservedFiles[$environment.LAB_OWNER_FILE] = Get-DeliveryHash $environment.LAB_OWNER_FILE
  }
  $gateway = $null
  if ('compose.preview.yaml' -in $names) {
    $gateway = Get-DeliveryContainer 'lab-prod' 'public-gateway'
    $proxy = @($gateway.Mounts | Where-Object { $_.Destination -ceq '/etc/nginx/nginx.conf' -and $_.Type -eq 'bind' -and -not $_.RW })
    if ($proxy.Count -ne 1) { throw 'Existing preview proxy mount missing.' }
    $proxyPath = [IO.Path]::GetFullPath($proxy[0].Source)
    if (-not $proxyPath.StartsWith($standardRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Preview proxy is outside the registered runtime.' }
    $environment.LAB_PUBLIC_PROXY_CONFIG = $proxyPath
    $preservedFiles[$proxyPath] = Get-DeliveryHash $proxyPath
  }
  $arguments = @('compose','--env-file',$dbEnv,'--project-directory',$Repository,'-p','lab-prod')
  foreach ($name in $names) { $arguments += @('-f',(Join-Path $Repository $name)) }
  $hashReply = Invoke-DeliveryDocker ($arguments + @('config','--hash','web')) $environment
  if ($hashReply.output -cnotmatch '^web\s+([0-9a-f]{64})$' -or $Matches[1] -cne $web.Config.Labels['com.docker.compose.config-hash']) {
    throw 'Rendered web configuration differs from the running host configuration; manual reconciliation required.'
  }
  $configPath = Join-Path $RuntimeRoot 'monitor/config.json'
  $monitor = Read-DeliveryJson $configPath
  $targets = @($monitor.targets | Where-Object { $_.project -ceq 'lab-prod' -and $_.service -ceq 'web' })
  if ($targets.Count -ne 1 -or $targets[0].expectedImageId -cne $web.Image -or $monitor.dockerContext -cne 'desktop-linux' -or
      $monitor.stateDirectory -ine (Join-Path $RuntimeRoot 'recovery-state')) { throw 'Existing monitor allowlist is not aligned with the running web.' }
  $others = @{}
  $listed = Invoke-DeliveryDocker @('container','ls','--all','--quiet','--no-trunc','--filter','label=com.docker.compose.project=lab-prod')
  foreach ($id in @($listed.output -split '\r?\n' | Where-Object { $_ -and $_ -cne $web.Id })) {
    $data = Invoke-DeliveryDocker @('container','inspect','--format','{{json .State.StartedAt}}',$id)
    $others[$id] = $data.output
  }
  return @{ web = $web; arguments = $arguments; environment = $environment; monitor = $monitor
    monitorPath = $configPath; monitorHash = (Get-DeliveryHash $configPath); preservedFiles = $preservedFiles
    otherContainers = $others; gateway = $gateway; runtimeRoot = $RuntimeRoot }
}

function Assert-DeliveryPreserved {
  param([hashtable]$Stack)
  foreach ($id in $Stack.otherContainers.Keys) {
    $reply = Invoke-DeliveryDocker @('container','inspect','--format','{{json .State.StartedAt}}',$id)
    if ($reply.output -cne $Stack.otherContainers[$id]) { throw 'A non-web production container changed during deployment.' }
  }
  foreach ($path in $Stack.preservedFiles.Keys) {
    if ((Get-DeliveryHash $path) -cne $Stack.preservedFiles[$path]) { throw 'Owner or preview configuration changed concurrently.' }
  }
}

function Get-DeliveryPublicOwnerOrigin {
  param([string]$Setting)
  if (-not $Setting) { return $null }
  $settings = @($Setting.Split(','))
  if ($settings.Count -gt 2 -or @($settings | Select-Object -Unique).Count -ne $settings.Count) { throw 'Invalid owner origin list; manual configuration reconciliation required.' }
  $primary = $null
  for ($index = 0; $index -lt $settings.Count; $index++) {
    $origin = $null
    if (-not [Uri]::TryCreate($settings[$index], [UriKind]::Absolute, [ref]$origin)) { throw 'Invalid owner origin; manual configuration reconciliation required.' }
    $loopback = $origin.Host -in @('localhost','127.0.0.1','[::1]')
    if ($settings[$index] -cne $origin.GetLeftPart([UriPartial]::Authority) -or $origin.UserInfo -or $origin.AbsolutePath -cne '/' -or $origin.Query -or $origin.Fragment -or $origin.Host.Contains('*') -or
        ($index -gt 0 -and -not $loopback) -or ($origin.Scheme -cne 'https' -and -not ($origin.Scheme -ceq 'http' -and $loopback))) {
      throw 'Invalid owner origin; manual configuration reconciliation required.'
    }
    if ($index -eq 0 -and -not $loopback) { $primary = $origin }
  }
  return $primary
}

function Invoke-DeliveryGatewayProbe {
  param([string]$WebId,[string]$GatewayName,[string]$Path,[string]$Authority,[string]$ForwardedAuthority = '')
  # BusyBox wget suppresses Cache-Control on 401/404. Read real headers with
  # Node's native HTTP client in the existing web, including raw encoded paths.
  $script = @'
const http=require('node:http');let received=false;
const headers={Host:process.argv[3]||'127.0.0.1:8080'};
if(process.argv[4])headers['X-Forwarded-Host']=process.argv[4];
const req=http.request({hostname:process.argv[1],port:8080,path:process.argv[2],method:'GET',headers,timeout:5000,maxHeaderSize:8192},res=>{
 received=true;process.stdout.write('HTTP/'+res.httpVersion+' '+res.statusCode+'\nCache-Control: '+(res.headers['cache-control']||'')+'\n');res.destroy();
});
req.on('timeout',()=>{if(!received)process.exitCode=2;req.destroy();});
req.on('error',()=>{if(!received)process.exitCode=2;});req.end();
'@
  return Invoke-DeliveryDocker @('exec',$WebId,'node','-e',$script,$GatewayName,$Path,$Authority,$ForwardedAuthority) -AllowFailure
}

function Test-DeliveryProduction {
  param([hashtable]$Stack, [string]$ImageId)
  $web = Get-DeliveryContainer 'lab-prod' 'web'
  if ($web.Image -cne $ImageId) { throw 'Production web does not use the expected actual image ID.' }
  Invoke-LabHttpValidation 13180 'production'
  if ($Stack.gateway) {
    $setting = if ($Stack.environment.ContainsKey('LAB_OWNER_ORIGIN')) { $Stack.environment.LAB_OWNER_ORIGIN } else { '' }
    $publicOwner = Get-DeliveryPublicOwnerOrigin $setting
    # Only the configured exact public authority is sent. Never infer it from a
    # wildcard, source template, incoming Host, forwarded header or tunnel log.
    $authority = if ($publicOwner) { $publicOwner.Authority } else { '127.0.0.1:8080' }
    $gatewayName = $Stack.gateway.Name.TrimStart('/')
    $loginStatus = if ($publicOwner) { 200 } else { 404 }
    $adminStatus = if ($publicOwner) { 401 } else { 404 }
    $cases = @(@('/',200), @('/projects',200), @('/admin',$adminStatus), @('/admin/logs',$adminStatus), @('/login',$loginStatus), @('/health/live',404), @('/health/ready',404), @('/api',404), @('/api/auth',404), @('/admin/restart',404), @('/admin/logs/export',404), @('/%2e%2e/admin','(?:400|404)'))
    if ($publicOwner) { $cases += @(@('/login/submit',405), @('/logout',405)) }
    foreach ($case in $cases) {
      $matched = $false
      $attempts = 1
      if ($case[1] -eq 200) { $attempts = 10 } # Existing Nginx DNS cache can outlive the web replacement.
      for ($attempt = 0; $attempt -lt $attempts; $attempt++) {
        $response = Invoke-DeliveryGatewayProbe $web.Id $gatewayName $case[0] $authority
        $reply = $response.output + "`n" + $response.error
        if ($response.code -eq 0 -and $reply -match ('HTTP/1\.[01] ' + $case[1] + '(?: |\r|\n)') -and (-not $publicOwner -or $reply -match '(?i)Cache-Control:\s*[^\r\n]*no-store')) { $matched = $true; break }
        if ($attempt + 1 -lt $attempts) { Start-Sleep -Seconds 2 }
      }
      if (-not $matched) { throw "Public gateway permission boundary verification failed for $($case[0])." }
    }
    if ($publicOwner) {
      foreach ($path in @('/login','/admin','/admin/logs')) {
        $response = Invoke-DeliveryGatewayProbe $web.Id $gatewayName $path 'untrusted.example.invalid' $publicOwner.Authority
        if ($response.code -ne 0 -or ($response.output + "`n" + $response.error) -notmatch 'HTTP/1\.[01] 404(?: |\r|\n)') { throw 'Public gateway accepted an unconfigured Host or forwarded authority.' }
      }
    }
  }
  Assert-DeliveryPreserved $Stack
}

function Set-DeliveryWebImage {
  param([hashtable]$Stack, [string]$ImageId)
  if ($ImageId -cnotmatch '^sha256:[0-9a-f]{64}$') { throw 'Only an immutable actual image ID may be activated.' }
  $environment = $Stack.environment.Clone(); $environment.LAB_IMAGE = $ImageId
  $null = Invoke-DeliveryDocker ($Stack.arguments + @('up','--detach','--no-deps','--no-build','--pull','never','--force-recreate','--wait','--wait-timeout','90','web')) $environment 120
}

function Invoke-DeliveryTransition {
  param([string]$PreviousImageId, [string]$ImageId, [scriptblock]$Apply,
    [scriptblock]$Verify, [scriptblock]$SetAllowlist, [scriptblock]$RestoreAllowlist)
  $attempted = $false
  try {
    $attempted = $true
    & $Apply $ImageId
    & $Verify $ImageId
    & $SetAllowlist $ImageId
    & $Verify $ImageId
    return @{ outcome = 'activated'; imageId = $ImageId }
  } catch {
    $reason = $_
    if ($attempted) {
      try {
        & $Apply $PreviousImageId
        & $RestoreAllowlist
        & $Verify $PreviousImageId
      } catch { throw 'Promotion failed and rollback requires manual recovery; maintenance remains active.' }
    }
    throw ('Promotion failed; previous actual image ID and monitor allowlist were restored. Cause: ' + $reason.Exception.Message)
  }
}

function Invoke-DeliveryCutoverHook {
  param([scriptblock]$Hook)
  if ($Hook) {
    $answers = @(& $Hook)
    if (@($answers | Where-Object { $_ -is [bool] -and -not $_ }).Count) { throw 'BeforeCutover rejected promotion.' }
  }
}

function Get-DeliveryDecision {
  param($Last, [hashtable]$Manifest, [Parameter(Mandatory)][hashtable]$Identity)
  $localId = $Identity.localImageId
  if ($Last -and $Last.commit -ceq $Manifest.commit) {
    if ($Last.imageId -cne $localId) { throw 'Same commit has a different verified local image ID.' }
    if ($Last.ContainsKey('artifactImageId') -and $Last.artifactImageId -cne $Manifest.imageId) { throw 'Same commit has a different CI artifact image ID.' }
    if ($Identity -and $Last.ContainsKey('configId') -and $Last.configId -cne $Identity.configId) { throw 'Same commit has a different verified config ID.' }
    return 'already-active'
  }
  return 'candidate-required'
}

function New-DeliveryReleaseRecord {
  param([string]$Commit, [hashtable]$Identity, [string]$ArtifactSha256, [string]$PreviousCommit, [string]$PreviousImageId = '')
  if ($Commit -cnotmatch '^[0-9a-f]{40}$' -or $PreviousCommit -cnotmatch '^[0-9a-f]{40}$' -or $ArtifactSha256 -cnotmatch '^[0-9a-f]{64}$') { throw 'Invalid release record provenance.' }
  foreach ($field in @('localImageId','artifactImageId','configId')) {
    if ($Identity[$field] -cnotmatch '^sha256:[0-9a-f]{64}$') { throw 'Release records require a verified local/CI/config identity.' }
  }
  $record = @{ commit = $Commit; imageId = $Identity.localImageId; artifactImageId = $Identity.artifactImageId
    configId = $Identity.configId; artifactSha256 = $ArtifactSha256; previousCommit = $PreviousCommit
    completedUtc = [datetime]::UtcNow.ToString('o') }
  if ($PreviousImageId) {
    if ($PreviousImageId -cnotmatch '^sha256:[0-9a-f]{64}$') { throw 'Invalid previous local image ID.' }
    $record.previousImageId = $PreviousImageId
  }
  return $record
}

function Invoke-LabPromotion {
  param([string]$Repository, [string]$ArtifactDirectory, [string]$Commit, [string]$RuntimeRoot,
    [scriptblock]$BeforeCutover, [switch]$CandidateOnly, [switch]$EnableKisReportReader)
  if (Test-Path -LiteralPath (Join-Path $RuntimeRoot 'control/manual-stop.json')) { throw 'Operator stopped lab-prod/web; resume through Lab Server Control before deployment.' }
  Assert-LabDeliverySource $Repository $Commit
  $deliveryRoot = Join-Path $RuntimeRoot 'delivery'
  [IO.Directory]::CreateDirectory($deliveryRoot) | Out-Null
  $lock = $null; $guard = $null; $markerOwned = $false; $changed = $false; $settled = $false; $stage = $null
  $markerPath = Join-Path $RuntimeRoot 'recovery-state/maintenance.lab-prod.web.json'
  $pendingPath = Join-Path $deliveryRoot 'pending.json'
  $lastPath = Join-Path $deliveryRoot 'last-success.json'
  try {
    try { $lock = [IO.File]::Open((Join-Path $deliveryRoot 'promotion.lock'), 'OpenOrCreate','ReadWrite','None') }
    catch { throw 'Another Lab promotion holds the deployment lock.' }
    if (Test-Path -LiteralPath $pendingPath) { throw 'An unfinished promotion journal exists; inspect and recover it manually.' }
    $previousCommit = 'a579272e6c4b7d67be20f69b7a800d3a485229db'
    $last = $null
    if (Test-Path -LiteralPath $lastPath) {
      $last = Read-DeliveryJson $lastPath
      if ($last.commit -cnotmatch '^[0-9a-f]{40}$' -or $last.imageId -cnotmatch '^sha256:[0-9a-f]{64}$') { throw 'Invalid previous release record; manual review required.' }
      $previousCommit = $last.commit
    }
    $changes = Get-LabReleaseChanges $Repository $previousCommit $Commit
    $installReader = $EnableKisReportReader -and $changes.host.Count -eq 1 -and $changes.host[0] -ceq 'compose.kis-reports.yaml'
    if ($changes.schema.Count -or ($changes.host.Count -and -not $installReader)) {
      throw ('Manual infrastructure/schema release required. Protected changed paths: ' + (($changes.schema + $changes.host) -join ', '))
    }
    $endpoint = Invoke-DeliveryDocker @('context','inspect','desktop-linux','--format','{{.Endpoints.docker.Host}}')
    if ($endpoint.output -cne 'npipe:////./pipe/dockerDesktopLinuxEngine') { throw 'Unexpected Docker endpoint.' }
    $stack = Get-DeliveryStack $Repository $RuntimeRoot
    $nextStack = $stack
    if ($installReader) {
      $readerFile = Join-Path $env:LOCALAPPDATA 'KisAiTrading/production/paper/data/lab-report-token'
      if (-not ($stack.arguments -like '*compose.owner.yaml') -or ($stack.arguments -like '*compose.kis-reports.yaml') -or
          -not (Test-Path -LiteralPath $readerFile -PathType Leaf)) { throw 'The first report mount requires an existing owner-only web and a provisioned report credential.' }
      $nextStack = $stack.Clone()
      $nextStack.arguments = $stack.arguments + @('-f',(Join-Path $Repository 'compose.kis-reports.yaml'))
      $nextStack.environment = $stack.environment.Clone()
      $nextStack.environment.LAB_KIS_REPORT_READER_FILE = [IO.Path]::GetFullPath($readerFile)
    }
    if ($last -and $last.imageId -cne $stack.web.Image) { throw 'Actual production image differs from the last successful release record.' }
    $stage = Join-Path $deliveryRoot ('staging-' + [Guid]::NewGuid().ToString('N'))
    $artifact = Copy-LabDeliveryArtifact $ArtifactDirectory $stage $Commit $Repository
    $identity = Import-LabDeliveryImage $artifact
    $imageId = $identity.localImageId
    if ($installReader -and $imageId -ceq $stack.web.Image) { throw 'First report mount requires the new owner reports image and a distinct rollback image.' }
    if ($stack.arguments -like '*compose.catalog-prod.yaml') {
      foreach ($compatible in @($stack.web.Image,$imageId) | Select-Object -Unique) {
        $contract = Invoke-DeliveryDocker @('image','inspect','--format','{{index .Config.Labels "io.lab.catalog.contract"}}',$compatible)
        if ($contract.output -cne '1') { throw 'The active catalog requires a compatible candidate and rollback image.' }
      }
    }
    if ((Get-DeliveryDecision $last $artifact.manifest $identity) -ceq 'already-active') {
      Test-DeliveryProduction $stack $last.imageId
      return @{ outcome = 'already-active'; commit = $Commit; imageId = $last.imageId; artifactImageId = $identity.artifactImageId; configId = $identity.configId }
    }
    $candidate = Test-LabDeliveryCandidate $imageId $Commit
    if ($CandidateOnly) { return @{ outcome = 'candidate-passed'; commit = $Commit; imageId = $imageId; artifactImageId = $identity.artifactImageId; configId = $identity.configId } }
    Invoke-DeliveryCutoverHook $BeforeCutover
    Assert-LabDeliverySource $Repository $Commit
    $current = Get-DeliveryContainer 'lab-prod' 'web'
    if ($current.Id -cne $stack.web.Id -or $current.Image -cne $stack.web.Image -or (Get-DeliveryHash $stack.monitorPath) -cne $stack.monitorHash) { throw 'Production or monitor changed during candidate verification.' }
    Assert-DeliveryPreserved $stack
    $guardPath = Join-Path $RuntimeRoot 'recovery-state/watchdog.lock'
    try { $guard = [IO.File]::Open($guardPath,'OpenOrCreate','ReadWrite','None') }
    catch { throw 'Recovery cycle is active; retry promotion later.' }
    foreach ($path in @((Join-Path $RuntimeRoot 'recovery-state/maintenance.json'),$markerPath)) {
      if (Test-Path -LiteralPath $path) { throw 'Existing operator maintenance is active; promotion refused.' }
    }
    $token = [Guid]::NewGuid().ToString('N')
    Write-DeliveryJson $markerPath @{ untilUtc = [datetime]::UtcNow.AddMinutes(15).ToString('o'); deliveryToken = $token }
    $markerOwned = $true
    $monitorBackup = [IO.File]::ReadAllBytes($stack.monitorPath)
    [IO.File]::WriteAllBytes((Join-Path $stage 'monitor-before.json'),$monitorBackup)
    Write-DeliveryJson $pendingPath @{ commit = $Commit; imageId = $imageId; artifactImageId = $identity.artifactImageId; configId = $identity.configId; artifactSha256 = $artifact.manifest.sha256; previousCommit = $previousCommit; previousImageId = $stack.web.Image; stage = $stage; token = $token }
    $guard.Dispose(); $guard = $null
    $owned = @{ originalHash = $stack.monitorHash; updatedHash = '' }
    $moduleContext = $MyInvocation.MyCommand.Module
    $apply = {
      param($id)
      $context = if ($id -ceq $imageId) { $nextStack } else { $stack }
      & $moduleContext { param($context,$image) Set-DeliveryWebImage $context $image } $context $id
    }.GetNewClosure()
    $verify = {
      param($id)
      & $moduleContext { param($context,$image) Test-DeliveryProduction $context $image } $stack $id
      if ($installReader -and $id -ceq $imageId) {
        $web = Get-DeliveryContainer 'lab-prod' 'web'
        $null = Invoke-DeliveryDocker @('exec',$web.Id,'node','-e',
          'const fs=require("node:fs"); if(!/^[a-f0-9]{64}$/.test(fs.readFileSync("/run/secrets/kis_report_reader","utf8"))) process.exit(1)')
      }
    }.GetNewClosure()
    $setAllowlist = {
      param($id)
      & $moduleContext {
      param($stack,$owned,$id)
      if ((Get-DeliveryHash $stack.monitorPath) -cne $owned.originalHash) { throw 'Monitor changed concurrently.' }
      $config = Read-DeliveryJson $stack.monitorPath
      $target = @($config.targets | Where-Object { $_.project -ceq 'lab-prod' -and $_.service -ceq 'web' })[0]
      $target.expectedImageId = $id
      Write-DeliveryJson $stack.monitorPath $config
      $owned.updatedHash = Get-DeliveryHash $stack.monitorPath
      } $stack $owned $id
    }.GetNewClosure()
    $restoreAllowlist = {
      & $moduleContext {
      param($stack,$owned,$monitorBackup)
      $hash = Get-DeliveryHash $stack.monitorPath
      if ($hash -notin @($owned.originalHash,$owned.updatedHash)) { throw 'Concurrent monitor edit requires manual recovery.' }
      if ($hash -cne $owned.originalHash) {
        $temporary = $stack.monitorPath + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
        try {
          [IO.File]::WriteAllBytes($temporary,$monitorBackup)
          [IO.File]::Replace($temporary,$stack.monitorPath,[System.Management.Automation.Language.NullString]::Value)
        } finally { if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) } }
      }
      if ((Get-DeliveryHash $stack.monitorPath) -cne $owned.originalHash) { throw 'Monitor rollback checksum mismatch.' }
      } $stack $owned $monitorBackup
    }.GetNewClosure()
    $changed = $true
    $result = Invoke-DeliveryTransition $stack.web.Image $imageId $apply $verify $setAllowlist $restoreAllowlist
    if ((Get-DeliveryHash $stack.monitorPath) -cne $owned.updatedHash) { throw 'Monitor changed after activation.' }
    $record = New-DeliveryReleaseRecord $Commit $identity $artifact.manifest.sha256 $previousCommit $stack.web.Image
    if ($installReader) { $record.manuallyCompleted = $true; $record.reviewedHostPaths = @('compose.kis-reports.yaml') }
    $record.sessionImpact = 'web replacement clears in-memory sessions'
    Write-DeliveryJson $lastPath $record
    $settled = $true
    try { [IO.File]::Delete($pendingPath) } catch { Write-Warning 'Activated release journal needs manual cleanup.' }
    return @{ outcome = $result.outcome; commit = $Commit; imageId = $imageId; artifactImageId = $identity.artifactImageId; configId = $identity.configId; operatorToolsChanged = $changes.tools; sessionImpact = 'Owner may need to sign in again.' }
  } catch {
    if ($changed -and -not $settled) {
      try {
        $actual = Get-DeliveryContainer 'lab-prod' 'web'
        if ($actual.Image -cne $stack.web.Image) { & $apply $stack.web.Image }
        & $restoreAllowlist
        Test-DeliveryProduction $stack $stack.web.Image
        $settled = $true
        [IO.File]::Delete($pendingPath)
      } catch { Write-Warning 'Rollback needs manual recovery; journal and maintenance marker were preserved.' }
    }
    throw
  } finally {
    if ($null -ne $guard) { $guard.Dispose() }
    if ($markerOwned -and ($settled -or -not $changed)) {
      try {
        $marker = Read-DeliveryJson $markerPath
        if ($marker.deliveryToken -ceq $token) { [IO.File]::Delete($markerPath) }
      } catch { Write-Warning 'Deployment maintenance marker requires manual review.' }
    }
    if ($null -ne $lock) { $lock.Dispose() }
    if ($stage -and -not (Test-Path -LiteralPath $pendingPath)) {
      foreach ($name in @('lab-web.tar.gz','manifest.json','monitor-before.json')) {
        $path = Join-Path $stage $name
        if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
      }
      if ([IO.Directory]::Exists($stage)) { [IO.Directory]::Delete($stage) }
    }
  }
}

Export-ModuleMember -Function Invoke-DeliveryProcess, Invoke-DeliveryDocker, Assert-LabDeliverySource,
  Get-LabReleaseChanges, Copy-LabDeliveryArtifact, Import-LabDeliveryImage, Test-LabDeliveryCandidate,
  Get-DeliveryContainer, Invoke-LabHttpValidation, Write-DeliveryJson, Read-DeliveryJson, Get-DeliveryHash
Export-ModuleMember -Function Invoke-LabPromotion, Invoke-DeliveryTransition
Export-ModuleMember -Function Get-LabReleaseChangeKinds
Export-ModuleMember -Function Invoke-DeliveryCutoverHook, Get-DeliveryDecision
Export-ModuleMember -Function Resolve-DeliveryLocalIdentity, Resolve-LabLoadedImage
Export-ModuleMember -Function New-DeliveryReleaseRecord
