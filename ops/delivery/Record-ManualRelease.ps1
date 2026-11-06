#requires -Version 7.0
# Record an already completed manual infrastructure/schema release. No activation.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$ArtifactDirectory,
  [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Commit,
  [switch]$ConfirmedManualInfrastructureRelease
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $ConfirmedManualInfrastructureRelease) { throw 'Explicit confirmation of completed manual infrastructure/schema work is required.' }
Import-Module (Join-Path $PSScriptRoot 'LabDelivery.psm1') -Force
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
Assert-LabDeliverySource $repository $Commit
$runtime = Join-Path $env:USERPROFILE '.lab-server/lab-prod'
$deliveryRoot = Join-Path $runtime 'delivery'
[IO.Directory]::CreateDirectory($deliveryRoot) | Out-Null
$lock = [IO.File]::Open((Join-Path $deliveryRoot 'promotion.lock'),'OpenOrCreate','ReadWrite','None')
$stage = Join-Path $deliveryRoot ('manual-validation-' + [Guid]::NewGuid().ToString('N'))
try {
  if (Test-Path -LiteralPath (Join-Path $deliveryRoot 'pending.json')) { throw 'Recover the unfinished promotion journal before recording a manual release.' }
  $artifact = Copy-LabDeliveryArtifact $ArtifactDirectory $stage $Commit $repository
  $identity = Resolve-LabLoadedImage $artifact
  $module = Get-Module LabDelivery
  $stack = & $module { param($repo,$root) Get-DeliveryStack $repo $root } $repository $runtime
  if ($stack.web.Image -cne $identity.localImageId) { throw 'The already running production image differs from the verified local artifact identity.' }
  & $module { param($context,$image) Test-DeliveryProduction $context $image } $stack $identity.localImageId
  $lastPath = Join-Path $deliveryRoot 'last-success.json'
  $previousCommit = 'a579272e6c4b7d67be20f69b7a800d3a485229db'
  if (Test-Path -LiteralPath $lastPath) { $previousCommit = (Read-DeliveryJson $lastPath).commit }
  $changes = Get-LabReleaseChanges $repository $previousCommit $Commit
  Write-DeliveryJson $lastPath @{ commit = $Commit; imageId = $identity.localImageId; artifactImageId = $identity.artifactImageId; configId = $identity.configId; artifactSha256 = $artifact.manifest.sha256; previousCommit = $previousCommit
    completedUtc = [datetime]::UtcNow.ToString('o'); manuallyCompleted = $true; reviewedSchemaPaths = $changes.schema; reviewedHostPaths = $changes.host }
  @{ outcome = 'manual-release-recorded'; commit = $Commit; imageId = $identity.localImageId; artifactImageId = $identity.artifactImageId; configId = $identity.configId } | ConvertTo-Json -Compress
} finally {
  foreach ($name in @('lab-web.tar.gz','manifest.json')) {
    $path = Join-Path $stage $name
    if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
  }
  if ([IO.Directory]::Exists($stage)) { [IO.Directory]::Delete($stage) }
  $lock.Dispose()
}
