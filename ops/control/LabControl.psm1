#requires -Version 5.1
Set-StrictMode -Version 2.0
$recovery=Join-Path $PSScriptRoot 'LabRecovery.psm1'
if(-not(Test-Path -LiteralPath $recovery)){$recovery=Join-Path $PSScriptRoot '../recovery/LabRecovery.psm1'}
Import-Module $recovery -Force -DisableNameChecking

function Get-ControlPaths {
 $runtime=Join-Path $env:USERPROFILE '.lab-server/lab-prod'
 return @{root=(Join-Path $runtime 'control');runtime=$runtime;marker=(Join-Path $runtime 'control/manual-stop.json');
  monitor=(Join-Path $runtime 'monitor/config.json');poll=(Join-Path $env:USERPROFILE '.lab-server/delivery/poll.lock');
  promotion=(Join-Path $runtime 'delivery/promotion.lock');watchdog=(Join-Path $runtime 'recovery-state/watchdog.lock');
  docker=(Join-Path $env:ProgramFiles 'Docker/Docker/resources/bin/docker.exe');desktop=(Join-Path $env:ProgramFiles 'Docker/Docker/Docker Desktop.exe')}
}
function Invoke-ControlDocker {
 param([string[]]$Arguments,[int]$Timeout=10)
 $p=Get-ControlPaths
 $r=Invoke-LabProcess $p.docker (@('--context','desktop-linux')+$Arguments) $Timeout
 if($r.ExitCode -ne 0){throw 'DOCKER_COMMAND_FAILED'}
 return $r.Out
}
function Assert-ControlEndpoint {
 $endpoint=Invoke-ControlDocker @('context','inspect','desktop-linux','--format','{{.Endpoints.docker.Host}}')
 if($endpoint -cne 'npipe:////./pipe/dockerDesktopLinuxEngine'){throw 'UNEXPECTED_DOCKER_ENDPOINT'}
}
function Test-ControlEngine {
 try {Assert-ControlEndpoint;$null=Invoke-ControlDocker @('version','--format','{{.Server.Version}}') 5;return $true}catch{return $false}
}
function Get-ControlContainer {
 param([ValidateSet('web','db','public-gateway','preview-tunnel')][string]$Service)
 $ids=@((Invoke-ControlDocker @('ps','--all','--quiet','--no-trunc','--filter','label=com.docker.compose.project=lab-prod','--filter',('label=com.docker.compose.service='+$Service))) -split '\r?\n'|Where-Object {$_})
 if($ids.Count -ne 1 -or $ids[0] -cnotmatch '^[0-9a-f]{64}$'){throw 'CONTAINER_MISSING_OR_AMBIGUOUS'}
 # A single JSON object avoids PowerShell 5.1's single-element-array wrapping.
 $item=ConvertTo-LabHashtable ((Invoke-ControlDocker @('inspect','--format','{{json .}}',$ids[0]))|ConvertFrom-Json)
 if($item -isnot [hashtable]){throw 'UNEXPECTED_CONTAINER'}
 if($item.Config.Labels['com.docker.compose.project'] -cne 'lab-prod' -or $item.Config.Labels['com.docker.compose.service'] -cne $Service -or $item.Config.Labels['com.docker.compose.oneoff'] -cne 'False'){throw 'UNEXPECTED_CONTAINER'}
 return $item
}
function Assert-ControlWeb {
 param($Web)
 $p=Get-ControlPaths
 $monitor=ConvertTo-LabHashtable (Get-Content -LiteralPath $p.monitor -Raw -Encoding UTF8|ConvertFrom-Json)
 $targets=@($monitor.targets|Where-Object {$_.project -ceq 'lab-prod' -and $_.service -ceq 'web'})
 if($targets.Count -ne 1 -or $targets[0].expectedImageId -cne $Web.Image -or $monitor.dockerContext -cne 'desktop-linux' -or $Web.Config.Labels['io.lab.recovery.enabled'] -cne 'true'){throw 'UNREGISTERED_WEB_IMAGE'}
 if($Web.HostConfig.RestartPolicy.Name -cne 'unless-stopped'){throw 'UNEXPECTED_RESTART_POLICY'}
 $ports=@($Web.HostConfig.PortBindings['3000/tcp'])
 if($ports.Count -ne 1 -or $ports[0].HostIp -cne '127.0.0.1' -or $ports[0].HostPort -cne '13180'){throw 'UNEXPECTED_WEB_PORT'}
}
function Test-ControlHttp {
 param([ValidateSet('live','ready')][string]$Kind)
 $state=if($Kind -eq 'live'){'ok'}else{'ready'}
 return Test-LabHttp @{url=('http://127.0.0.1:13180/health/'+$Kind);expectedJson=@{status=$state;service='lab-web'}} 3
}
function Read-ControlMarker {
 $p=Get-ControlPaths
 if(-not(Test-Path -LiteralPath $p.marker)){return $null}
 $file=Get-Item -LiteralPath $p.marker
 if($file.Length -gt 2048 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'INVALID_MANUAL_STOP'}
 $m=ConvertTo-LabHashtable (Get-Content -LiteralPath $p.marker -Raw -Encoding UTF8|ConvertFrom-Json)
 if($m.version -ne 1 -or $m.project -cne 'lab-prod' -or $m.service -cne 'web' -or $m.writer -cne 'LabServerControl/v1'){throw 'INVALID_MANUAL_STOP'}
 return $m
}
function Write-ControlMarker {
 $p=Get-ControlPaths
 $null=Read-ControlMarker
 $value=@{version=1;project='lab-prod';service='web';writer='LabServerControl/v1';requestedAtUtc=[DateTime]::UtcNow.ToString('o')}
 $temp=Join-Path $p.root ([Guid]::NewGuid().ToString('N')+'.tmp')
 try {
  [IO.File]::WriteAllText($temp,($value|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  if(Test-Path -LiteralPath $p.marker){[IO.File]::Replace($temp,$p.marker,[System.Management.Automation.Language.NullString]::Value)}else{[IO.File]::Move($temp,$p.marker)}
 }finally{if(Test-Path -LiteralPath $temp){[IO.File]::Delete($temp)}}
}
function Get-ControlBusy {
 $p=Get-ControlPaths
 foreach($name in @('delivery/pending.json','recovery-state/maintenance.json','recovery-state/maintenance.lab-prod.web.json')){if(Test-Path -LiteralPath (Join-Path $p.runtime $name)){return $true}}
 return $false
}
function Get-LabControlStatus {
 $p=Get-ControlPaths
 $s=@{version=1;project='lab-prod';engine=$false;web='unknown';db='unknown';gateway='unknown';tunnel='unknown';live=$false;ready=$false;manualStop=(Test-Path -LiteralPath $p.marker);busy=(Get-ControlBusy);atUtc=[DateTime]::UtcNow.ToString('o');error=''}
 try {
  $s.engine=Test-ControlEngine
  if(-not $s.engine){return $s}
  $web=Get-ControlContainer 'web';Assert-ControlWeb $web
  $s.web=$web.State.Status
  foreach($pair in @(@('db','db'),@('gateway','public-gateway'),@('tunnel','preview-tunnel'))){try{$s[$pair[0]]=(Get-ControlContainer $pair[1]).State.Status}catch{$s[$pair[0]]='unknown'}}
  if($s.web -ceq 'running'){$s.live=Test-ControlHttp 'live';$s.ready=Test-ControlHttp 'ready'}
  $null=Read-ControlMarker
 }catch{$s.error=$_.Exception.Message;if($s.error -notmatch '^[A-Z_]+$'){$s.error='STATUS_FAILED'}}
 return $s
}
function Start-ControlEngine {
 if(Test-ControlEngine){return}
 $p=Get-ControlPaths
 if(-not(Test-Path -LiteralPath $p.desktop -PathType Leaf)){throw 'DOCKER_DESKTOP_NOT_FOUND'}
 Start-Process -FilePath $p.desktop -WindowStyle Hidden|Out-Null
 $until=[DateTime]::UtcNow.AddSeconds(150)
 do {Start-Sleep -Seconds 2;if(Test-ControlEngine){return}}while([DateTime]::UtcNow -lt $until)
 throw 'ENGINE_NOT_READY'
}
function Wait-ControlHttp {
 $until=[DateTime]::UtcNow.AddSeconds(60)
 do {if((Test-ControlHttp 'live') -and (Test-ControlHttp 'ready')){return};Start-Sleep -Seconds 2}while([DateTime]::UtcNow -lt $until)
 throw 'WEB_NOT_READY'
}
function Assert-ControlSameWeb {
 param($Web)
 $current=Get-ControlContainer 'web';Assert-ControlWeb $current
 if($current.Id -cne $Web.Id -or $current.Image -cne $Web.Image){throw 'WEB_CHANGED'}
}
function Invoke-LabControlAction {
 param([Parameter(Mandatory)][ValidateSet('Start','Stop')][string]$Action)
 $p=Get-ControlPaths
 if(-not(Test-Path -LiteralPath $p.root -PathType Container)){throw 'CONTROL_NOT_INSTALLED'}
 $locks=New-Object 'System.Collections.Generic.List[IDisposable]'
 try {
  foreach($path in @((Join-Path $p.root 'action.lock'),$p.poll,$p.promotion,$p.watchdog)){
   try {$locks.Add([IO.File]::Open($path,'OpenOrCreate','ReadWrite','None'))}catch{throw 'CONTROL_BUSY'}
  }
  if(Get-ControlBusy){throw 'CONTROL_BUSY'}
  $null=Read-ControlMarker
  if($Action -ceq 'Start'){Start-ControlEngine}else{if(-not(Test-ControlEngine)){throw 'ENGINE_NOT_READY'}}
  Assert-ControlEndpoint
  $web=Get-ControlContainer 'web';Assert-ControlWeb $web
  if($Action -ceq 'Stop'){
   Write-ControlMarker
   Assert-ControlSameWeb $web
   if($web.State.Status -in @('running','restarting')){$null=Invoke-ControlDocker @('stop','--time','20',$web.Id) 30}
   $after=Get-ControlContainer 'web'
   if($after.Id -cne $web.Id -or $after.State.Status -notin @('exited','created')){throw 'WEB_DID_NOT_STOP'}
  }else{
   $db=Get-ControlContainer 'db'
   if($db.State.Status -cne 'running'){
    $volume=@($db.Mounts|Where-Object {$_.Type -ceq 'volume' -and $_.Name -ceq 'lab-prod_pgdata'})
    if($volume.Count -ne 1){throw 'EXISTING_DB_VOLUME_REQUIRED'}
    $null=Invoke-ControlDocker @('volume','inspect','lab-prod_pgdata')
    $null=Invoke-ControlDocker @('start',$db.Id) 30
   }
   Assert-ControlSameWeb $web
   if($web.State.Status -in @('exited','created')){$null=Invoke-ControlDocker @('start',$web.Id) 30}
   elseif($web.State.Status -ceq 'running'){
    if(-not(Test-ControlHttp 'live')){$null=Invoke-ControlDocker @('restart','--time','20',$web.Id) 40}
   }else{throw 'WEB_STATE_REQUIRES_REVIEW'}
   Wait-ControlHttp
   Assert-ControlSameWeb $web
   if(Test-Path -LiteralPath $p.marker){$null=Read-ControlMarker;[IO.File]::Delete($p.marker)}
  }
  return Get-LabControlStatus
 }finally{for($i=$locks.Count-1;$i -ge 0;$i--){$locks[$i].Dispose()}}
}
Export-ModuleMember -Function Get-LabControlStatus,Invoke-LabControlAction
