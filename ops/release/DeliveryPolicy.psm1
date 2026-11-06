#requires -Version 7.0
Set-StrictMode -Version Latest

function Read-DeliveryProfile {
  param([Parameter(Mandatory)][string]$Path)
  $file = Get-Item -LiteralPath $Path -ErrorAction Stop
  if ($file.PSIsContainer -or $file.Length -gt 64KB -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Delivery profile must be a bounded regular JSON file.' }
  $value = Get-Content -LiteralPath $file.FullName -Raw | ConvertFrom-Json -AsHashtable
  if ($value.version -ne 1 -or $value.id -cnotmatch '^[a-z][a-z0-9-]{0,31}$' -or
      $value.repository -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$' -or
      $value.workflow -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_.-]*\.ya?ml$' -or
      $value.artifactPrefix -cnotmatch '^[a-z][a-z0-9-]{0,63}$' -or
      $value.image -cnotmatch '^[a-z][a-z0-9/_.-]{0,99}$' -or
      $value.platform -cnotmatch '^linux/(amd64|arm64)$' -or
      $value.adapter -cnotmatch '^[a-z][a-z0-9-]{0,31}$') { throw 'Invalid delivery project profile.' }
  foreach ($branch in @($value.branches.development,$value.branches.production)) {
    if ($branch -cnotmatch '^[A-Za-z0-9][A-Za-z0-9/_-]{0,99}$' -or $branch.Contains('//') -or $branch.EndsWith('/')) { throw 'Invalid configured branch.' }
  }
  if ($value.branches.production -ceq $value.branches.development) { throw 'Development and production must differ.' }
  return $value
}

function Assert-DeliveryPlan {
  param([hashtable]$Plan, [hashtable]$Profile, [string]$Commit, $Run)
  if ($Commit -cnotmatch '^[a-f0-9]{40}$' -or $Plan.version -ne 1 -or
      $Plan.project -cne $Profile.id -or $Plan.repository -cne $Profile.repository -or
      $Plan.commit -cne $Commit -or $Plan.workflow -cne ('.github/workflows/' + $Profile.workflow) -or
      $Plan.event -cne 'push' -or $Plan.ref -cne ('refs/heads/' + $Profile.branches.production) -or
      $Plan.deploy -isnot [bool] -or [string]$Plan.runId -cne [string]$Run.id -or
      [string]$Plan.runAttempt -cne [string]$Run.run_attempt) { throw 'Release plan identity does not match the registered project, successful push and tested commit.' }
  if (-not $Plan.deploy -and ($Plan.reason -cne 'documentation-only' -or $null -ne $Plan.imageArtifact)) { throw 'Only a verified documentation-only change can skip deployment.' }
  if ($Plan.deploy -and $Plan.imageArtifact -cne ("$($Profile.artifactPrefix)-$Commit")) { throw 'Release plan image identity differs.' }
}

function Test-DocumentationPaths {
  param([string[]]$Paths)
  $rulesPath=if(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'documentation-paths.json')){Join-Path $PSScriptRoot 'documentation-paths.json'}else{Join-Path $PSScriptRoot '../pipeline/documentation-paths.json'}
  $rules=Get-Content -LiteralPath $rulesPath -Raw|ConvertFrom-Json
  if($rules.version -ne 1 -or $rules.patterns.Count -lt 1 -or $rules.patterns.Count -gt 20){throw 'Invalid registered documentation rules.'}
  if(-not $Paths -or $Paths.Count -gt 50000){return $false}
  foreach($path in $Paths){
    if(-not $path -or $path.Length -gt 4096 -or $path -match '[\\:\x00-\x1f\x7f]' -or $path.StartsWith('/') -or @($path.Split('/')|Where-Object{$_ -in @('','.','..')}).Count){return $false}
    $allowed=$false
    foreach($pattern in $rules.patterns){
      if([regex]::IsMatch($path,$pattern,[Text.RegularExpressions.RegexOptions]::CultureInvariant,[TimeSpan]::FromMilliseconds(100))){$allowed=$true;break}
    }
    if(-not $allowed){return $false}
  }
  return $true
}

Export-ModuleMember -Function Read-DeliveryProfile,Assert-DeliveryPlan,Test-DocumentationPaths
