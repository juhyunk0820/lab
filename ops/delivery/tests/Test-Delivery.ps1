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
$changes = Get-LabReleaseChangeKinds @('ops/delivery/Promote-Lab.ps1','ops/Enable-LabMonitor.ps1','ops/db/Backup-LabDatabase.ps1','web/app/page.tsx')
Assert-DeliveryTest ($changes.schema.Count -eq 0 -and $changes.host.Count -eq 0 -and $changes.tools.Count -eq 3) 'operator tooling changes are not mislabeled as schema migrations'
$changes = Get-LabReleaseChangeKinds @('ops/db/migrations/002_posts.sql','ops/db/roles.sql','compose.preview.yaml')
Assert-DeliveryTest ($changes.schema.Count -eq 2 -and $changes.host.Count -eq 1) 'SQL migrations and persistent host configuration remain manual boundaries'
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
