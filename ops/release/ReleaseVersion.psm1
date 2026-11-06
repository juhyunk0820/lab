#requires -Version 7.0
function Get-LabReleaseType {
  [CmdletBinding()]
  param([Parameter(Mandatory)][AllowEmptyCollection()][object[]]$Labels)
  $releaseLabels=@($Labels | ForEach-Object { if($_ -is [string]){$_}else{$_.name} } | Where-Object {$_ -clike 'release:*'})
  if($releaseLabels.Count -ne 1 -or $releaseLabels[0] -cnotin @('release:patch','release:minor','release:major')) {
    throw 'RELEASE_TYPE_REQUIRED: choose exactly one release:patch, release:minor or release:major label on the develop-to-main PR.'
  }
  return $releaseLabels[0].Substring(8)
}
Export-ModuleMember -Function Get-LabReleaseType
