#requires -Version 7.0
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$ArtifactDirectory,
  [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Commit,
  [scriptblock]$BeforeCutover,
  [switch]$CandidateOnly,
  [switch]$EnableKisReportReader
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Import-Module (Join-Path $PSScriptRoot 'LabDelivery.psm1') -Force
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$runtime = Join-Path $env:USERPROFILE '.lab-server/lab-prod'
$result = Invoke-LabPromotion -Repository $repo -ArtifactDirectory $ArtifactDirectory -Commit $Commit `
  -RuntimeRoot $runtime -BeforeCutover $BeforeCutover -CandidateOnly:$CandidateOnly -EnableKisReportReader:$EnableKisReportReader
$result | ConvertTo-Json -Depth 8 -Compress
