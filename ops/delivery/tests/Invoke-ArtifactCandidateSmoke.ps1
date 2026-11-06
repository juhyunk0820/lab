#requires -Version 7.0
[CmdletBinding()]
param([string]$SourceImage = 'lab-web:first-preview')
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
$source = Invoke-DeliveryDocker @('image','inspect','--format','{{.Id}}',$SourceImage)
try {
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
  $artifact = Copy-LabDeliveryArtifact $inputDirectory $stage $commit $repository
  Import-LabDeliveryImage $artifact
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $candidate = Test-LabDeliveryCandidate $source.output $commit
  $clock.Stop()
  $after = Get-DeliveryContainer 'lab-prod' 'web'
  if ($after.Id -cne $before.Id -or $after.State.StartedAt -cne $before.State.StartedAt -or $after.Image -cne $before.Image) { throw 'Production changed during the independent candidate test.' }
  [pscustomobject]@{ result = 'passed'; archiveVerified = $true; loadedImageId = $artifact.manifest.imageId
    candidate = $candidate.result; candidateSeconds = [Math]::Round($clock.Elapsed.TotalSeconds,3)
    productionContainerPreserved = $true; realGitHubArtifact = $false } | ConvertTo-Json -Compress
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
