#requires -Version 5.1
$ErrorActionPreference='Stop'
Import-Module (Join-Path $PSScriptRoot '../LabControl.psm1') -Force -DisableNameChecking
$module=Get-Module LabControl
$temp=Join-Path ([IO.Path]::GetTempPath()) ('lab-control-test-'+[Guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($temp)|Out-Null
$state=@{root=$temp;running=$true;dbRunning=$true;healthy=$true;ready=$true;webId=('a'*64);expected=('a'*64);image=('sha256:'+('b'*64));commands=(New-Object 'System.Collections.Generic.List[string]');busy=$false;waitFail=$false}
$passed=0
function Check($Value,$Message){if(-not $Value){throw $Message};$script:passed++;'PASS: '+$Message}
try {
 # Run the actual JSON/identity reader before replacing higher-level I/O.
 $originalDocker=& $module {${function:Invoke-ControlDocker}}
 try {
  & $module {
   $script:readerProject='lab-prod'
   function script:Invoke-ControlDocker {
    param([string[]]$Arguments,[int]$Timeout=10)
    if($Arguments[0] -ceq 'ps'){return ('a'*64)}
    if($Arguments[0] -cne 'inspect' -or $Arguments[2] -cne '{{json .}}'){throw 'Single-object inspect required.'}
    return (@{Id=('a'*64);Config=@{Labels=@{'com.docker.compose.project'=$script:readerProject;'com.docker.compose.service'='web';'com.docker.compose.oneoff'='False'}};State=@{Status='running'}}|ConvertTo-Json -Depth 6 -Compress)
   }
  }
  $read=& $module {Get-ControlContainer 'web'}
  Check ($read -is [hashtable] -and $read.Id -ceq ('a'*64)) 'single-object Docker JSON is compatible with PowerShell 5.1 and 7'
  & $module {$script:readerProject='other-project'}
  $failed=$false;try{$null=& $module {Get-ControlContainer 'web'}}catch{$failed=$_.Exception.Message -eq 'UNEXPECTED_CONTAINER'}
  Check $failed 'actual identity reader refuses another project label'
 }finally{& $module {param($f) Set-Item Function:script:Invoke-ControlDocker $f;Remove-Variable -Scope Script readerProject} $originalDocker}
 & $module {
  param($s)
  $script:controlTest=$s
  function script:Get-ControlPaths {return @{root=$script:controlTest.root;runtime=$script:controlTest.root;marker=(Join-Path $script:controlTest.root 'manual-stop.json');poll=(Join-Path $script:controlTest.root 'poll.lock');promotion=(Join-Path $script:controlTest.root 'promotion.lock');watchdog=(Join-Path $script:controlTest.root 'watchdog.lock')}}
  function script:Test-ControlEngine {return $true}
  function script:Assert-ControlEndpoint {}
  function script:Start-ControlEngine {}
  function script:Get-ControlBusy {return $script:controlTest.busy}
  function script:Assert-ControlWeb {param($w) if($w.Id -cne $script:controlTest.expected){throw 'UNREGISTERED_WEB_IMAGE'}}
  function script:Test-ControlHttp {param($Kind) if($Kind -ceq 'live'){return $script:controlTest.healthy};return $script:controlTest.ready}
  function script:Wait-ControlHttp {if($script:controlTest.waitFail){throw 'WEB_NOT_READY'}}
  function script:Get-ControlContainer {
   param($Service)
   if($Service -ceq 'web'){return @{Id=$script:controlTest.webId;Image=$script:controlTest.image;State=@{Status=$(if($script:controlTest.running){'running'}else{'exited'})}}}
   if($Service -ceq 'db'){return @{Id=('c'*64);State=@{Status=$(if($script:controlTest.dbRunning){'running'}else{'exited'})};Mounts=@(@{Type='volume';Name='lab-prod_pgdata'})}}
   return @{State=@{Status='running'}}
  }
  function script:Invoke-ControlDocker {
   param([string[]]$Arguments,[int]$Timeout=10)
   $script:controlTest.commands.Add(($Arguments -join ' '))
   if($Arguments[0] -ceq 'stop'){
    if(-not(Test-Path -LiteralPath (Join-Path $script:controlTest.root 'manual-stop.json'))){throw 'Stop marker must be durable first.'}
    $script:controlTest.running=$false
   }
   elseif($Arguments[0] -in @('start','restart')){
    if($Arguments[-1] -ceq $script:controlTest.webId){$script:controlTest.running=$true;$script:controlTest.healthy=$true}else{$script:controlTest.dbRunning=$true}
   }
   return ''
  }
 } $state
 $null=Invoke-LabControlAction Start
 Check ($state.commands.Count -eq 0) 'starting a healthy web is a no-op'
 $null=Invoke-LabControlAction Stop
 Check (-not $state.running -and (Test-Path -LiteralPath (Join-Path $temp 'manual-stop.json'))) 'manual stop is persistent before the web stop'
 Check ($state.commands.Count -eq 1 -and $state.commands[0] -eq ('stop --time 20 '+('a'*64))) 'stop targets only the verified Lab web, never DB or shared engine'
 $null=Invoke-LabControlAction Stop
 Check ($state.commands.Count -eq 1) 'repeated stop does not issue another Docker stop'
 $null=Invoke-LabControlAction Start
 Check ($state.running -and -not(Test-Path -LiteralPath (Join-Path $temp 'manual-stop.json'))) 'start clears manual mode only after readiness'
 $state.commands.Clear();$state.running=$false;$state.dbRunning=$false
 $null=Invoke-LabControlAction Start
 Check ($state.commands.Count -eq 3 -and $state.commands[0] -eq 'volume inspect lab-prod_pgdata' -and $state.commands[1] -eq ('start '+('c'*64)) -and $state.commands[2] -eq ('start '+('a'*64))) 'start uses existing DB volume then starts only the existing web'
 $null=Invoke-LabControlAction Stop;$state.waitFail=$true
 $failed=$false;try{$null=Invoke-LabControlAction Start}catch{$failed=$_.Exception.Message -eq 'WEB_NOT_READY'}
 Check ($failed -and (Test-Path -LiteralPath (Join-Path $temp 'manual-stop.json'))) 'failed readiness retains manual stop; deployment cannot race a failed start'
 $state.waitFail=$false;$null=Invoke-LabControlAction Start
 $state.expected=('d'*64);$state.commands.Clear();$failed=$false
 try{$null=Invoke-LabControlAction Stop}catch{$failed=$_.Exception.Message -eq 'UNREGISTERED_WEB_IMAGE'}
 Check ($failed -and $state.commands.Count -eq 0) 'unexpected web identity is refused without mutation'
 $state.expected=$state.webId;$state.busy=$true;$failed=$false
 try{$null=Invoke-LabControlAction Stop}catch{$failed=$_.Exception.Message -eq 'CONTROL_BUSY'}
 Check $failed 'deployment or maintenance prevents concurrent local control'
 $state.busy=$false
 $lock=[IO.File]::Open((Join-Path $temp 'poll.lock'),'OpenOrCreate','ReadWrite','None')
 try{$failed=$false;try{$null=Invoke-LabControlAction Stop}catch{$failed=$_.Exception.Message -eq 'CONTROL_BUSY'};Check $failed 'delivery lock contention refuses control'}finally{$lock.Dispose()}
 [IO.File]::WriteAllText((Join-Path $temp 'manual-stop.json'),'{"version":1,"project":"another","service":"web","writer":"LabServerControl/v1"}')
 $failed=$false;try{$null=Invoke-LabControlAction Start}catch{$failed=$_.Exception.Message -eq 'INVALID_MANUAL_STOP'}
 Check $failed 'a marker for another project is not removed'
 $repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
 $release=[IO.File]::ReadAllText((Join-Path $repo 'ops/release/Invoke-LabDelivery.ps1'))
 $promotion=[IO.File]::ReadAllText((Join-Path $repo 'ops/delivery/LabDelivery.psm1'))
 Check ($release.IndexOf('manual-stop.json') -lt $release.IndexOf('$headers=Get-LabApiHeaders -Repository $repo')) 'scheduled delivery checks operator stop before network or deployment'
 Check ($promotion.Contains("'control/manual-stop.json'")) 'direct promotion also honors operator stop'
 'PASS: '+$passed+' control assertions; all Docker and HTTP I/O were synthetic.'
}finally{
 $full=[IO.Path]::GetFullPath($temp);$parent=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
 if([IO.Path]::GetDirectoryName($full) -ine $parent -or [IO.Path]::GetFileName($full) -notlike 'lab-control-test-*'){throw 'Unexpected test cleanup path.'}
 Remove-Item -LiteralPath $full -Recurse -Force
 Remove-Module LabControl -Force
}
