#requires -Version 7.0
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidatePattern('^sha256:[0-9a-f]{64}$')][string]$PreviousImage,
  [Parameter(Mandatory)][ValidatePattern('^sha256:[0-9a-f]{64}$')][string]$CandidateImage
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
Import-Module (Join-Path $PSScriptRoot '../LabDelivery.psm1') -Force
if ($PreviousImage -ceq $CandidateImage) { throw 'Use two different immutable image IDs.' }
$id=[Guid]::NewGuid().ToString('N')
$name='lab-rollback-rehearsal-' + $id
$root=Join-Path ([IO.Path]::GetTempPath()) $name
[IO.Directory]::CreateDirectory($root)|Out-Null
$monitor=Join-Path $root 'monitor.json'
$before=Get-DeliveryContainer 'lab-prod' 'web'
$baseline=Invoke-DeliveryDocker @('container','ls','--all','--no-trunc','--format','{{.ID}}={{.State}}','--filter','label=com.docker.compose.project=lab-prod')
$state=@{active='';port='';fail=$false;updated=$false;history=[Collections.Generic.List[string]]::new()}
$clock=[Diagnostics.Stopwatch]::StartNew()
$removeRehearsal={
  $existing=Invoke-DeliveryDocker @('container','inspect','--format','{{index .Config.Labels "io.lab.rehearsal"}}',$name) -AllowFailure
  if ($existing.code -eq 0) {
    if ($existing.output -cne $id) { throw 'Rehearsal name belongs to another container.' }
    $null=Invoke-DeliveryDocker @('container','rm','--force',$name)
  }
}
$apply={
  param($image)
  & $removeRehearsal
  $null=Invoke-DeliveryDocker @('run','--detach','--name',$name,'--label',("io.lab.rehearsal=$id"),
    '--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','512m','--pids-limit','128',
    '--tmpfs','/tmp:rw,nosuid,nodev,size=32m','--publish','127.0.0.1::3000',
    '--env','HOSTNAME=0.0.0.0','--env','PORT=3000',$image)
  $raw=Invoke-DeliveryDocker @('container','inspect','--format','{{json .NetworkSettings.Ports}}',$name)
  $ports=ConvertFrom-Json $raw.output -AsHashtable
  $binding=@($ports['3000/tcp'])
  if($binding.Count -ne 1 -or $binding[0].HostIp -cne '127.0.0.1'){throw 'Unexpected rehearsal port'}
  $state.port=$binding[0].HostPort
  $state.active=$image
  $state.history.Add($image)
}.GetNewClosure()
$verify={
  param($image)
  $actual=Invoke-DeliveryDocker @('container','inspect','--format','{{.Image}}',$name)
  if($actual.output -cne $image){throw 'Rehearsal activated an unexpected image.'}
  $ready=$false
  for($i=0;$i -lt 35;$i++){
    try {
      $r=Invoke-WebRequest -Uri ("http://127.0.0.1:"+$state.port+'/health/live') -TimeoutSec 3
      if($r.StatusCode -eq 200 -and ($r.Content|ConvertFrom-Json).status -eq 'ok'){$ready=$true;break}
    } catch {}
    Start-Sleep -Milliseconds 300
  }
  if(-not $ready){throw 'Rehearsal app failed its real HTTP check.'}
  if($state.fail -and $image -ceq $CandidateImage -and $state.updated){throw 'Injected post-cutover verification failure after allowlist update.'}
}.GetNewClosure()
$allow={
  param($image)
  Write-DeliveryJson $monitor @{expectedImageId=$image}
  $state.updated=$true
}.GetNewClosure()
$restore={Write-DeliveryJson $monitor @{expectedImageId=$PreviousImage}}.GetNewClosure()
try {
  foreach($image in @($PreviousImage,$CandidateImage)){$null=Invoke-DeliveryDocker @('image','inspect',$image)}
  & $apply $PreviousImage
  Write-DeliveryJson $monitor @{expectedImageId=$PreviousImage}
  $success=Invoke-DeliveryTransition $PreviousImage $CandidateImage $apply $verify $allow $restore
  if($success.outcome -cne 'activated' -or (Read-DeliveryJson $monitor).expectedImageId -cne $CandidateImage){throw 'Success transition did not activate candidate.'}
  & $apply $PreviousImage
  & $restore
  $state.updated=$false;$state.fail=$true
  $failed=$false
  try{$null=Invoke-DeliveryTransition $PreviousImage $CandidateImage $apply $verify $allow $restore}
  catch{
    if($_.Exception.Message -notlike '*previous actual image ID and monitor allowlist were restored*'){throw}
    $failed=$true
  }
  if(-not $failed -or $state.active -cne $PreviousImage -or (Read-DeliveryJson $monitor).expectedImageId -cne $PreviousImage){throw 'Rollback did not restore image and monitor.'}
  & $verify $PreviousImage
  $after=Get-DeliveryContainer 'lab-prod' 'web'
  $now=Invoke-DeliveryDocker @('container','ls','--all','--no-trunc','--format','{{.ID}}={{.State}}','--filter','label=com.docker.compose.project=lab-prod')
  if($after.Id -cne $before.Id -or $after.Image -cne $before.Image -or $now.output -cne $baseline.output){throw 'Production changed during isolated rehearsal.'}
  [pscustomobject]@{result='passed';engine='Invoke-DeliveryTransition';success='actual container activation';failure='post-cutover HTTP verification';rollback='previous immutable image and allowlist restored';production='unchanged';seconds=[Math]::Round($clock.Elapsed.TotalSeconds,1)}|ConvertTo-Json -Compress
} finally {
  & $removeRehearsal
  if([IO.File]::Exists($monitor)){[IO.File]::Delete($monitor)}
  if([IO.Directory]::Exists($root) -and @([IO.Directory]::EnumerateFileSystemEntries($root)).Count -eq 0){[IO.Directory]::Delete($root)}
}
