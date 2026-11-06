#requires -Version 7.0
[CmdletBinding()]
param([string]$SourceImage = 'lab-web:first-preview', [string]$ArtifactDirectory = '', [string]$ExpectedCommit = '')
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Import-Module (Join-Path $PSScriptRoot '../LabDelivery.psm1') -Force
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
$root = Join-Path ([IO.Path]::GetTempPath()) ('lab-delivery-artifact-smoke-' + [Guid]::NewGuid().ToString('N'))
$inputDirectory = Join-Path $root 'input'
$stage = Join-Path $root 'stage'
[IO.Directory]::CreateDirectory($inputDirectory) | Out-Null
$commit = [Convert]::ToHexString([Security.Cryptography.SHA1]::HashData([Text.Encoding]::UTF8.GetBytes([Guid]::NewGuid().ToString()))).ToLowerInvariant()
$tag = "lab-web:git-$commit"
$tagCreated = $false
$before = Get-DeliveryContainer 'lab-prod' 'web'
$source = $null
try {
  if ($ArtifactDirectory) {
    $inputManifest = Read-DeliveryJson (Join-Path $ArtifactDirectory 'manifest.json')
    $commit = $inputManifest.commit
    if ($commit -cnotmatch '^[0-9a-f]{40}$' -or ($ExpectedCommit -and $commit -cne $ExpectedCommit)) { throw 'Real artifact commit does not match the requested CI revision.' }
    $tag = "lab-web:git-$commit"
    # Keep transport zip and original CI files untouched; select only the two contract files.
    foreach ($name in @('lab-web.tar.gz','manifest.json')) {
      $file = Get-Item -LiteralPath (Join-Path $ArtifactDirectory $name)
      if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'CI input must contain regular artifact files.' }
      [IO.File]::Copy($file.FullName,(Join-Path $inputDirectory $name),$false)
    }
  } else {
  $source = Invoke-DeliveryDocker @('image','inspect','--format','{{.Id}}',$SourceImage)
  $existing = Invoke-DeliveryDocker @('image','inspect',$tag) -AllowFailure
  if ($existing.code -eq 0) { throw 'Random test image tag already exists; refusing to overwrite it.' }
  $null = Invoke-DeliveryDocker @('image','tag',$source.output,$tag)
  $tagCreated = $true
  $tarPath = Join-Path $root 'image.tar'
  $null = Invoke-DeliveryDocker @('image','save','--output',$tarPath,$tag) @{} 180
  $archivePath = Join-Path $inputDirectory 'lab-web.tar.gz'
  $inputFile = [IO.File]::OpenRead($tarPath)
  try {
    $outputFile = [IO.File]::Create($archivePath)
    try {
      $compressor = [IO.Compression.GZipStream]::new($outputFile,[IO.Compression.CompressionLevel]::Fastest,$true)
      try { $inputFile.CopyTo($compressor) } finally { $compressor.Dispose() }
    } finally { $outputFile.Dispose() }
  } finally { $inputFile.Dispose() }
  Write-DeliveryJson (Join-Path $inputDirectory 'manifest.json') @{ commit = $commit; imageId = $source.output; sha256 = (Get-DeliveryHash $archivePath) }
  }
  $artifact = Copy-LabDeliveryArtifact $inputDirectory $stage $commit $repository
  $identity = Import-LabDeliveryImage $artifact
  $retry = Import-LabDeliveryImage $artifact
  if (-not $retry.reused -or $retry.localImageId -cne $identity.localImageId -or $retry.configId -cne $identity.configId) { throw 'Verified import retry was not idempotent.' }
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $candidate = Test-LabDeliveryCandidate $identity.localImageId $commit
  $clock.Stop()
  $after = Get-DeliveryContainer 'lab-prod' 'web'
  if ($after.Id -cne $before.Id -or $after.State.StartedAt -cne $before.State.StartedAt -or $after.Image -cne $before.Image) { throw 'Production changed during the independent candidate test.' }
  [pscustomobject]@{ result = 'passed'; archiveVerified = $true; loadedImageId = $identity.localImageId
    artifactImageId = $identity.artifactImageId; configId = $identity.configId; commit = $commit; retryReused = $retry.reused
    candidate = $candidate.result; candidateSeconds = [Math]::Round($clock.Elapsed.TotalSeconds,3)
    productionContainerPreserved = $true; realGitHubArtifact = [bool]$ArtifactDirectory } | ConvertTo-Json -Compress
} finally {
  if ($tagCreated) {
    $current = Invoke-DeliveryDocker @('image','inspect','--format','{{.Id}}',$tag) -AllowFailure
    if ($current.code -eq 0 -and $current.output -ceq $source.output) { $null = Invoke-DeliveryDocker @('image','rm',$tag) }
  }
  foreach ($directory in @($inputDirectory,$stage)) {
    foreach ($name in @('lab-web.tar.gz','manifest.json')) {
      $path = Join-Path $directory $name
      if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
    }
    if ([IO.Directory]::Exists($directory)) { [IO.Directory]::Delete($directory) }
  }
  $tarPath = Join-Path $root 'image.tar'
  if ([IO.File]::Exists($tarPath)) { [IO.File]::Delete($tarPath) }
  if ([IO.Directory]::Exists($root)) { [IO.Directory]::Delete($root) }
}
