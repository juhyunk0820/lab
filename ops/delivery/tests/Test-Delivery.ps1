#requires -Version 7.0
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Import-Module (Join-Path $PSScriptRoot '../LabDelivery.psm1') -Force
$passed = 0
function Assert-DeliveryTest {
  param([bool]$Condition, [string]$Message)
  if (-not $Condition) { throw "FAIL: $Message" }
  $script:passed++; Write-Output "PASS: $Message"
}
$old = 'sha256:' + ('a' * 64)
$new = 'sha256:' + ('b' * 64)
$module = Get-Module LabDelivery
$privateResult = & $module {
  $context = $ExecutionContext.SessionState.Module
  $callback = { & $context { Get-DeliveryExecutable git } }.GetNewClosure()
  & $callback
}
Assert-DeliveryTest ([IO.Path]::GetFileNameWithoutExtension($privateResult) -eq 'git') 'deferred callbacks retain access to the trusted module private functions'
foreach ($failure in @('none','apply','verify','allowlist','second-verify')) {
  $fake = @{ active = $old; allowlist = $old; applies = [Collections.Generic.List[string]]::new(); verifies = 0 }
  $apply = {
    param($id)
    $fake.applies.Add($id); $fake.active = $id
    if ($failure -eq 'apply' -and $id -ceq $new) { throw 'Injected ambiguous apply timeout.' }
  }.GetNewClosure()
  $verify = {
    param($id)
    $fake.verifies++
    if ($id -ceq $new -and ($failure -eq 'verify' -or ($failure -eq 'second-verify' -and $fake.verifies -eq 2))) { throw 'Injected validation failure.' }
    if ($fake.active -cne $id) { throw 'Wrong actual image ID.' }
  }.GetNewClosure()
  $allow = { param($id) $fake.allowlist = $id; if ($failure -eq 'allowlist') { throw 'Injected allowlist update failure.' } }.GetNewClosure()
  $restore = { $fake.allowlist = $old }.GetNewClosure()
  $failed = $false
  try { $null = Invoke-DeliveryTransition $old $new $apply $verify $allow $restore } catch { $failed = $true }
  if ($failure -eq 'none') {
    Assert-DeliveryTest (-not $failed -and $fake.active -ceq $new -and $fake.allowlist -ceq $new -and $fake.applies.Count -eq 1) 'success activates the tested ID and updates allowlist once'
  } else {
    Assert-DeliveryTest ($failed -and $fake.active -ceq $old -and $fake.allowlist -ceq $old -and $fake.applies[-1] -ceq $old) "$failure failure restores the actual previous image ID and allowlist"
  }
}
$failed = $false
try { $null = Invoke-DeliveryTransition $old $new { throw 'apply and rollback fail' } {} {} {} } catch { $failed = $_.Exception.Message -like '*manual recovery*' }
Assert-DeliveryTest $failed 'rollback failure is explicit and requires manual recovery'
$failed = $false
try { Invoke-DeliveryCutoverHook { return $false } } catch { $failed = $true }
Assert-DeliveryTest $failed 'remote main recheck hook can reject cutover'
$failed = $false
try { Invoke-DeliveryCutoverHook { throw 'remote main advanced' } } catch { $failed = $true }
Assert-DeliveryTest $failed 'remote recheck exception rejects cutover'
Invoke-DeliveryCutoverHook { return $true }
Assert-DeliveryTest $true 'remote recheck can approve without exposing its output'
$manifest = @{ commit = ('c' * 40); imageId = $new }
$classicIdentity = @{ localImageId = $new; configId = $new }
Assert-DeliveryTest ((Get-DeliveryDecision @{ commit = ('c' * 40); imageId = $new } $manifest $classicIdentity) -ceq 'already-active') 'same SHA and ID selects the verification-only idempotent path'
$failed = $false
try { $null = Get-DeliveryDecision @{ commit = ('c' * 40); imageId = $old } $manifest $classicIdentity } catch { $failed = $true }
Assert-DeliveryTest $failed 'same SHA with another image is rejected'
$configId = 'sha256:' + ('c' * 64)
$runtimeId = 'sha256:' + ('d' * 64)
$layerId = 'sha256:' + ('e' * 64)
$proof = @{ imageId = $configId; configId = $configId; os = 'linux'; architecture = 'amd64'; diffIds = @($layerId)
  acceptedImageIds = @($configId,$runtimeId); rootDescriptor = @{ digest = $runtimeId; size = 1616; mediaType = 'application/vnd.oci.image.manifest.v1+json' } }
$inspection = @{ Id = $runtimeId; Os = 'linux'; Architecture = 'amd64'; RootFS = @{ Type = 'layers'; Layers = @($layerId) }
  Descriptor = @{ digest = $runtimeId; size = 1616; mediaType = 'application/vnd.oci.image.manifest.v1+json' } }
$mapped = Resolve-DeliveryLocalIdentity $proof $inspection
Assert-DeliveryTest ($mapped.localImageId -ceq $runtimeId -and $mapped.artifactImageId -ceq $configId -and $mapped.configId -ceq $configId) 'CI config ID maps to the proven local OCI ID'
$classic = $inspection.Clone(); $classic.Id = $configId; $classic.Descriptor = $null
Assert-DeliveryTest ((Resolve-DeliveryLocalIdentity $proof $classic).localImageId -ceq $configId) 'classic local config ID stays valid with exact rootfs proof'
foreach ($condition in @('id','digest','size','media-type','missing-descriptor','layer','platform')) {
  $changed = $inspection.Clone(); $changed.Descriptor = $inspection.Descriptor.Clone(); $changed.RootFS = $inspection.RootFS.Clone()
  switch ($condition) {
    'id' { $changed.Id = $old }
    'digest' { $changed.Descriptor.digest = $old }
    'size' { $changed.Descriptor.size++ }
    'media-type' { $changed.Descriptor.mediaType = 'application/vnd.docker.distribution.manifest.v2+json' }
    'missing-descriptor' { $changed.Descriptor = $null }
    'layer' { $changed.RootFS.Layers = @($old) }
    'platform' { $changed.Architecture = 'arm64' }
  }
  $failed = $false
  try { $null = Resolve-DeliveryLocalIdentity $proof $changed } catch { $failed = $true }
  Assert-DeliveryTest $failed "unproven local $condition is rejected"
}
$mappedManifest = @{ commit = ('f' * 40); imageId = $configId }
$mappedLast = @{ commit = ('f' * 40); imageId = $runtimeId; artifactImageId = $configId; configId = $configId }
Assert-DeliveryTest ((Get-DeliveryDecision $mappedLast $mappedManifest $mapped) -ceq 'already-active') 'same SHA is idempotent across CI config and local OCI identity formats'
$wrongLast = $mappedLast.Clone(); $wrongLast.artifactImageId = $old
$failed = $false
try { $null = Get-DeliveryDecision $wrongLast $mappedManifest $mapped } catch { $failed = $true }
Assert-DeliveryTest $failed 'same SHA rejects changed CI artifact identity even if local ID is unchanged'
$releaseRecord = New-DeliveryReleaseRecord ('f' * 40) $mapped ('a' * 64) ('0' * 40) $old
Assert-DeliveryTest ($releaseRecord.imageId -ceq $runtimeId -and $releaseRecord.artifactImageId -ceq $configId -and $releaseRecord.configId -ceq $configId -and $releaseRecord.previousImageId -ceq $old) 'shared normal/manual release record keeps local runtime and CI identities separate'
Assert-DeliveryTest ((Get-DeliveryDecision $releaseRecord $mappedManifest $mapped) -ceq 'already-active') 'recorded mapped identity remains idempotent'

# Exercise import orchestration with module-local I/O doubles, never a real engine.
$originalDocker = & $module { ${function:Invoke-DeliveryDocker} }
$originalProof = & $module { ${function:Get-DeliveryArchiveIdentity} }
$importState = @{ loaded = $false; loads = 0; inspect = $inspection; timeout = $false }
try {
  & $module {
    param($state,$archiveProof)
    $script:DeliveryImportTestState = $state
    $script:DeliveryImportTestProof = $archiveProof
    function script:Get-DeliveryArchiveIdentity { param($Artifact) return $script:DeliveryImportTestProof }
    function script:Invoke-DeliveryDocker {
      param([string[]]$Arguments,[hashtable]$Environment=@{},[int]$Timeout=30,[switch]$AllowFailure)
      if ($Arguments[0] -eq 'image' -and $Arguments[1] -eq 'inspect') {
        if (-not $script:DeliveryImportTestState.loaded) { return @{ code=1; output=''; error='' } }
        return @{ code=0; output=(ConvertTo-Json -InputObject @($script:DeliveryImportTestState.inspect) -Depth 10); error='' }
      }
      if ($Arguments[0] -eq 'image' -and $Arguments[1] -eq 'load') {
        $script:DeliveryImportTestState.loads++
        $script:DeliveryImportTestState.loaded=$true
        if ($script:DeliveryImportTestState.timeout) { throw 'Injected CLI timeout after server-side load.' }
        return @{ code=0; output='loaded'; error='' }
      }
      throw 'Unexpected test Docker command.'
    }
  } $importState $proof
  $fakeArtifact = @{ manifest=$mappedManifest; tag=('lab-web:git-' + ('f' * 40)); archive='not-a-real-archive' }
  $firstImport = Import-LabDeliveryImage $fakeArtifact
  $secondImport = Import-LabDeliveryImage $fakeArtifact
  Assert-DeliveryTest ($importState.loads -eq 1 -and -not $firstImport.reused -and $secondImport.reused -and $fakeArtifact.localImageId -ceq $runtimeId) 'new mapped import loads once and retry verifies/reuses the exact OCI image'
  $manualIdentity = Resolve-LabLoadedImage $fakeArtifact
  Assert-DeliveryTest ($importState.loads -eq 1 -and $manualIdentity.localImageId -ceq $runtimeId) 'manual identity resolution validates without loading or replacing anything'
  $importState.inspect = $inspection.Clone(); $importState.inspect.Id=$old
  $failed=$false
  try { $null=Import-LabDeliveryImage $fakeArtifact } catch { $failed=$true }
  Assert-DeliveryTest ($failed -and $importState.loads -eq 1) 'an unproven existing commit tag is refused without overwriting it'
  $importState.inspect=$inspection; $importState.loaded=$false; $importState.timeout=$true; $importState.loads=0
  $ambiguous = Import-LabDeliveryImage $fakeArtifact
  Assert-DeliveryTest ($importState.loads -eq 1 -and $ambiguous.localImageId -ceq $runtimeId) 'ambiguous load timeout succeeds only after descriptor and layer proof'
} finally {
  & $module {
    param($dockerFunction,$proofFunction)
    Set-Item -Path Function:script:Invoke-DeliveryDocker -Value $dockerFunction
    Set-Item -Path Function:script:Get-DeliveryArchiveIdentity -Value $proofFunction
    Remove-Variable -Scope Script -Name DeliveryImportTestState,DeliveryImportTestProof -ErrorAction SilentlyContinue
  } $originalDocker $originalProof
}
$changes = Get-LabReleaseChangeKinds @('ops/delivery/Promote-Lab.ps1','ops/Enable-LabMonitor.ps1','ops/db/Backup-LabDatabase.ps1','web/app/page.tsx')
Assert-DeliveryTest ($changes.schema.Count -eq 0 -and $changes.host.Count -eq 0 -and $changes.tools.Count -eq 3) 'operator tooling changes are not mislabeled as schema migrations'
$changes = Get-LabReleaseChangeKinds @('ops/db/migrations/002_posts.sql','ops/db/roles.sql','compose.preview.yaml')
Assert-DeliveryTest ($changes.schema.Count -eq 2 -and $changes.host.Count -eq 1) 'SQL migrations and persistent host configuration remain manual boundaries'
$changes = Get-LabReleaseChangeKinds @('ops/public-preview.conf')
Assert-DeliveryTest ($changes.host.Count -eq 1 -and $changes.tools.Count -eq 0) 'public gateway policy still requires a manual infrastructure release'
$changes = Get-LabReleaseChangeKinds @('compose.trading-performance.yaml','compose.trading-editor.yaml')
Assert-DeliveryTest ($changes.host.Count -eq 2 -and $changes.schema.Count -eq 0) 'both trading performance mounts require a manual infrastructure release'

$changes = Get-LabReleaseChangeKinds @('compose.kis-reports.yaml')
Assert-DeliveryTest ($changes.host.Count -eq 1 -and $changes.schema.Count -eq 0) 'private KIS report token mount requires a manual infrastructure release'
$changes = Get-LabReleaseChangeKinds @('compose.lab-graph.yaml')
Assert-DeliveryTest ($changes.host.Count -eq 1 -and $changes.schema.Count -eq 0) 'knowledge graph API key mount requires a manual infrastructure release'
$publicOwner = & $module { Get-DeliveryPublicOwnerOrigin 'https://owner.qa.test,http://127.0.0.1:13180' }
Assert-DeliveryTest ($publicOwner.Authority -ceq 'owner.qa.test') 'public owner probes use the exact configured HTTPS authority with an explicit loopback fallback'
$localOwner = & $module { Get-DeliveryPublicOwnerOrigin 'http://127.0.0.1:13180' }
Assert-DeliveryTest ($null -eq $localOwner) 'existing loopback-only configuration retains a public read-only boundary'
foreach ($invalid in @('https://*.trycloudflare.com','https://owner.qa.test,https://other.qa.test','http://owner.qa.test','https://owner.qa.test/','https://owner.qa.test,http://127.0.0.1:1,http://localhost:2','https://owner.qa.test,','https://owner.qa.test#fragment')) {
  $failed = $false
  try { $null = & $module { param($setting) Get-DeliveryPublicOwnerOrigin $setting } $invalid } catch { $failed = $true }
  Assert-DeliveryTest $failed 'gateway verification rejects malformed, wildcard or extra remote origins'
}

# Exercise production boundary orchestration with module-local synthetic I/O.
# No Docker engine, running container, owner file, real environment or logs.
$originalDocker = & $module { ${function:Invoke-DeliveryDocker} }
$originalContainer = & $module { ${function:Get-DeliveryContainer} }
$originalHttp = & $module { ${function:Invoke-LabHttpValidation} }
$originalPreserved = & $module { ${function:Assert-DeliveryPreserved} }
$probeState = @{ image = $new; public = $true; requests = [Collections.Generic.List[object]]::new(); dropNoStorePath = ''; acceptUntrusted = $false }
try {
  & $module {
    param($state)
    $script:PublicOwnerProbeTest = $state
    function script:Get-DeliveryContainer { param($Project,$Service) return @{ Id = 'synthetic-web'; Image = $script:PublicOwnerProbeTest.image } }
    function script:Invoke-LabHttpValidation { param($Port,$Mode) }
    function script:Assert-DeliveryPreserved { param($Stack) }
    function script:Invoke-DeliveryDocker {
      param([string[]]$Arguments,[hashtable]$Environment=@{},[int]$Timeout=30,[switch]$AllowFailure)
      if ($Arguments[0] -cne 'exec' -or $Arguments[1] -cne 'synthetic-web' -or $Arguments[2] -cne 'node' -or $Arguments[5] -cne 'synthetic-gateway') { throw 'Unexpected production test command.' }
      $path = $Arguments[6]
      $trusted = $Arguments[7] -ceq 'owner.qa.test'
      $untrusted = $Arguments[7] -ceq 'untrusted.example.invalid'
      $script:PublicOwnerProbeTest.requests.Add(@{ path = $path; trusted = $trusted; untrusted = $untrusted; arguments = $Arguments })
      $status = 404
      if ($path -in @('/','/projects')) { $status = 200 }
      elseif ($path -in @('/login','/admin','/admin/logs') -and (($trusted -and $script:PublicOwnerProbeTest.public) -or ($untrusted -and $script:PublicOwnerProbeTest.acceptUntrusted))) { $status = if ($path -eq '/login') { 200 } else { 401 } }
      elseif ($path -in @('/login/submit','/logout') -and $trusted -and $script:PublicOwnerProbeTest.public) { $status = 405 }
      $cache = if ($path -ceq $script:PublicOwnerProbeTest.dropNoStorePath) { '' } else { "Cache-Control: private, no-store`n" }
      return @{ output = "HTTP/1.1 $status Test`n$cache"; error = ''; code = 0 }
    }
  } $probeState
  $fakeStack = @{ gateway = @{ Id = 'synthetic-gateway'; Name = '/synthetic-gateway' }; environment = @{ LAB_OWNER_ORIGIN = 'https://owner.qa.test,http://127.0.0.1:13180' } }
  & $module { param($stack,$image) Test-DeliveryProduction $stack $image } $fakeStack $new
  Assert-DeliveryTest (@($probeState.requests | Where-Object { $_.path -in @('/login','/admin','/admin/logs') -and $_.trusted }).Count -eq 3) 'new public boundary probes login 200 and anonymous admin 401 with only the exact public Host'
  Assert-DeliveryTest (@($probeState.requests | Where-Object { $_.untrusted -and $_.arguments[8] -ceq 'owner.qa.test' }).Count -eq 3) 'forwarded Host spoofing is independently required to remain closed'
  $probeState.dropNoStorePath = '/admin'
  $failed = $false
  try { & $module { param($stack,$image) Test-DeliveryProduction $stack $image } $fakeStack $new } catch { $failed = $true }
  Assert-DeliveryTest $failed 'public owner response without no-store fails deployment verification'
  $probeState.dropNoStorePath = ''; $probeState.acceptUntrusted = $true
  $failed = $false
  try { & $module { param($stack,$image) Test-DeliveryProduction $stack $image } $fakeStack $new } catch { $failed = $true }
  Assert-DeliveryTest $failed 'an unconfigured Host accepted through forwarded authority fails deployment verification'
  $probeState.acceptUntrusted = $false; $probeState.public = $false; $probeState.requests.Clear()
  $fakeStack.environment.LAB_OWNER_ORIGIN = 'http://127.0.0.1:13180'
  & $module { param($stack,$image) Test-DeliveryProduction $stack $image } $fakeStack $new
  Assert-DeliveryTest (@($probeState.requests | Where-Object { $_.trusted -or $_.untrusted }).Count -eq 0) 'legacy public-only gateway checks remain compatible without a configured public owner origin'
} finally {
  & $module {
    param($dockerFunction,$containerFunction,$httpFunction,$preservedFunction)
    Set-Item -Path Function:script:Invoke-DeliveryDocker -Value $dockerFunction
    Set-Item -Path Function:script:Get-DeliveryContainer -Value $containerFunction
    Set-Item -Path Function:script:Invoke-LabHttpValidation -Value $httpFunction
    Set-Item -Path Function:script:Assert-DeliveryPreserved -Value $preservedFunction
    Remove-Variable -Scope Script -Name PublicOwnerProbeTest -ErrorAction SilentlyContinue
  } $originalDocker $originalContainer $originalHttp $originalPreserved
}
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
$failed = $false
try { Assert-LabDeliverySource $repo ('0' * 40) } catch { $failed = $true }
Assert-DeliveryTest $failed 'checkout SHA mismatch is rejected before any Docker mutation'
$actualHead = & git -C $repo rev-parse HEAD
$failed = $false
$dirtyProbe = Join-Path $PSScriptRoot ('source-dirty-' + [Guid]::NewGuid().ToString('N') + '.txt')
$probeStream = [IO.File]::Open($dirtyProbe,'CreateNew','Write','None')
$probeStream.Dispose()
try {
  try { Assert-LabDeliverySource $repo $actualHead } catch { $failed = $_.Exception.Message -like '*dirty*' }
} finally { [IO.File]::Delete($dirtyProbe) }
Assert-DeliveryTest $failed 'an explicit untracked probe makes the checkout ineligible for deployment'
$temporary = Join-Path ([IO.Path]::GetTempPath()) ('lab-delivery-policy-' + [Guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($temporary) | Out-Null
try {
  $path = Join-Path $temporary 'state.json'
  Write-DeliveryJson $path @{ imageId = $old }
  Write-DeliveryJson $path @{ imageId = $new }
  Assert-DeliveryTest ((Read-DeliveryJson $path).imageId -ceq $new) 'atomic release record replacement works'
  Write-DeliveryJson $path $releaseRecord
  $roundTrip = Read-DeliveryJson $path
  Assert-DeliveryTest ($roundTrip.imageId -ceq $runtimeId -and $roundTrip.artifactImageId -ceq $configId -and (Get-DeliveryDecision $roundTrip $mappedManifest $mapped) -ceq 'already-active') 'mapped release provenance survives disk roundtrip for normal and manual records'
  $inputDirectory = Join-Path $temporary 'input'
  [IO.Directory]::CreateDirectory($inputDirectory) | Out-Null
  [IO.File]::WriteAllText((Join-Path $inputDirectory 'lab-web.tar.gz'),'deliberately-not-an-image')
  Write-DeliveryJson (Join-Path $inputDirectory 'manifest.json') @{ commit = ('c' * 40); imageId = $new; sha256 = ('0' * 64) }
  $failed = $false
  try { $null = Copy-LabDeliveryArtifact $inputDirectory (Join-Path $temporary 'bad-hash') ('c' * 40) $repo } catch { $failed = $_.Exception.Message -like '*SHA256 mismatch*' }
  Assert-DeliveryTest $failed 'compressed artifact hash mismatch is rejected before image load'
  $failed = $false
  try { $null = Copy-LabDeliveryArtifact $inputDirectory (Join-Path $temporary 'bad-commit') ('d' * 40) $repo } catch { $failed = $_.Exception.Message -like '*mismatched*manifest*' }
  Assert-DeliveryTest $failed 'artifact commit mismatch is rejected before image load'
  $first = [IO.File]::Open((Join-Path $temporary 'lock'),'OpenOrCreate','ReadWrite','None')
  try {
    $failed = $false
    try { $second = [IO.File]::Open((Join-Path $temporary 'lock'),'OpenOrCreate','ReadWrite','None'); $second.Dispose() } catch { $failed = $true }
    Assert-DeliveryTest $failed 'exclusive deployment lock prevents concurrent promotion'
  } finally { $first.Dispose() }
} finally {
  foreach ($directory in @('input','bad-hash','bad-commit')) {
    $folder = Join-Path $temporary $directory
    foreach ($name in @('lab-web.tar.gz','manifest.json')) {
      $file = Join-Path $folder $name
      if ([IO.File]::Exists($file)) { [IO.File]::Delete($file) }
    }
    if ([IO.Directory]::Exists($folder)) { [IO.Directory]::Delete($folder) }
  }
  foreach ($name in @('state.json','lock')) { [IO.File]::Delete((Join-Path $temporary $name)) }
  [IO.Directory]::Delete($temporary)
}
Write-Output "PASS: $passed delivery assertions; production was not switched"
