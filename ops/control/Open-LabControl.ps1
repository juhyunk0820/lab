#requires -Version 5.1
[CmdletBinding()]
param([switch]$ValidateOnly)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$mutex=$null;$owned=$false
if(-not $ValidateOnly){
 $mutex=New-Object Threading.Mutex($true,'Local\JuhkangLab.ServerControl.v1',[ref]$owned)
 if(-not $owned){
  Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class LabControlWindow {
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr FindWindow(string cls,string title);
 [DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr hwnd,int command);
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr hwnd);
}
'@
  $window=[LabControlWindow]::FindWindow($null,'Lab 서버 관리')
  if($window -ne [IntPtr]::Zero){[void][LabControlWindow]::ShowWindowAsync($window,9);[void][LabControlWindow]::SetForegroundWindow($window)}
  $mutex.Dispose();return
 }
}
$form=New-Object Windows.Forms.Form
$form.Text='Lab 서버 관리';$form.ClientSize=New-Object Drawing.Size(580,465)
$form.StartPosition='CenterScreen';$form.FormBorderStyle='FixedDialog';$form.MaximizeBox=$false
$form.AutoScaleMode='Dpi';$form.Font=New-Object Drawing.Font('Malgun Gothic',10)
$form.BackColor=[Drawing.Color]::FromArgb(249,250,251)
function Label-Control($Text,$X,$Y,$W,$H){
 $c=New-Object Windows.Forms.Label;$c.Text=$Text;$c.Location=New-Object Drawing.Point($X,$Y);$c.Size=New-Object Drawing.Size($W,$H);$form.Controls.Add($c);return $c
}
$title=Label-Control 'Juhkang Lab' 24 20 530 35
$title.Font=New-Object Drawing.Font('Malgun Gothic',17,[Drawing.FontStyle]::Bold)
[void](Label-Control '이 PC에서 Lab 웹을 켜고 끕니다.' 24 61 530 25)
$status=New-Object Windows.Forms.TextBox
$status.Location=New-Object Drawing.Point(24,100);$status.Size=New-Object Drawing.Size(530,152)
$status.Multiline=$true;$status.ReadOnly=$true;$status.TabStop=$false;$status.AccessibleName='Lab 서버 상태'
$status.BackColor=[Drawing.Color]::White;$status.BorderStyle='FixedSingle';$status.Text='상태를 확인하고 있습니다.'
$form.Controls.Add($status)
function Button-Control($Text,$X,$Y,$W,$Index){
 $b=New-Object Windows.Forms.Button;$b.Text=$Text;$b.AccessibleName=$Text;$b.Location=New-Object Drawing.Point($X,$Y);$b.Size=New-Object Drawing.Size($W,42);$b.TabIndex=$Index;$b.FlatStyle='Flat';$b.FlatAppearance.BorderColor=[Drawing.Color]::FromArgb(178,183,191);$b.BackColor=[Drawing.Color]::FromArgb(238,240,243);$form.Controls.Add($b);return $b
}
$start=Button-Control 'Lab 켜기 / 복구' 24 270 180 0
$stop=Button-Control 'Lab 끄기' 216 270 156 1
$open=Button-Control '사이트 열기' 384 270 170 2
$refresh=Button-Control '상태 새로 고침' 24 324 180 3
[void](Label-Control '끄기는 Lab 웹만 중지합니다. DB·다른 프로젝트·외부 연결은 유지합니다.' 24 378 535 40)
$addressNote=Label-Control '사이트 열기는 고정 HTTPS 공개 주소로 연결합니다.' 24 426 535 30
$addressNote.ForeColor=[Drawing.Color]::FromArgb(85,91,103)
$note=Label-Control '수동 중지 중에는 자동 배포도 대기합니다.' 216 324 340 45
$note.ForeColor=[Drawing.Color]::FromArgb(85,91,103)
$script:worker=$null;$script:reply='';$script:action='';$script:lastState=$null
$timer=New-Object Windows.Forms.Timer;$timer.Interval=250
$autoRefresh=New-Object Windows.Forms.Timer;$autoRefresh.Interval=30000
function Set-ControlBusy($Busy){$start.Enabled=-not $Busy;$stop.Enabled=-not $Busy;$refresh.Enabled=-not $Busy}
function Begin-Control($Action){
 if($script:worker){return}
 $script:action=$Action;Set-ControlBusy $true
 $status.Text=if($Action -ceq 'Stop'){'Lab 웹을 중지하고 있습니다…'}elseif($Action -ceq 'Start'){'Lab을 준비하고 있습니다. Docker 시작 시 시간이 걸릴 수 있습니다…'}else{'상태를 확인하고 있습니다…'}
 try {
  $replies=Join-Path $env:USERPROFILE '.lab-server/lab-prod/control/replies'
  $script:reply=Join-Path $replies ([Guid]::NewGuid().ToString('N')+'.json')
  $exe=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
  $file=Join-Path $PSScriptRoot 'Invoke-Control.ps1'
  $workerArguments='-NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "'+$file+'" -Action '+$Action+' -ReplyPath "'+$script:reply+'"'
  $info=New-Object Diagnostics.ProcessStartInfo;$info.FileName=$exe;$info.Arguments=$workerArguments;$info.UseShellExecute=$false;$info.CreateNoWindow=$true
  $script:worker=[Diagnostics.Process]::Start($info);$timer.Start()
 }catch{$script:worker=$null;$status.Text='실행하지 못했습니다. 설치 경로와 현재 Windows 계정 권한을 확인하세요.';Set-ControlBusy $false}
}
function Show-ControlResult($Reply){
 $labels=@{running='실행 중';exited='중지됨';created='중지됨';restarting='재시작 중';paused='일시 정지';unknown='확인 필요'}
 $errors=@{CONTROL_BUSY='배포·복구 작업이 진행 중입니다. 잠시 뒤 다시 눌러 주세요.';ENGINE_NOT_READY='Docker가 응답하지 않습니다. Docker Desktop 화면을 확인하세요.';DOCKER_DESKTOP_NOT_FOUND='Docker Desktop 설치 경로를 찾을 수 없습니다.';CONTAINER_MISSING_OR_AMBIGUOUS='기존 Lab 컨테이너를 찾지 못했습니다. 재배포가 필요합니다.';UNREGISTERED_WEB_IMAGE='등록된 운영 이미지와 달라 제어하지 않았습니다.';WEB_NOT_READY='웹 또는 DB 연결이 준비되지 않았습니다. 수동 중지 상태는 유지합니다.';INVALID_MANUAL_STOP='수동 중지 기록을 확인해야 합니다.';WEB_CHANGED='작업 중 웹이 바뀌어 중단했습니다.';EXISTING_DB_VOLUME_REQUIRED='기존 운영 DB 볼륨을 확인해야 합니다.';WEB_DID_NOT_STOP='중지를 확인하지 못했습니다. 상태를 다시 확인하세요.';UNEXPECTED_DOCKER_ENDPOINT='등록된 로컬 Docker 연결이 아닙니다.'}
 if(-not $Reply.ok){$message=$errors[$Reply.error];if(-not $message){$message='작업하지 못했습니다. 상태 새로 고침으로 확인하세요. ('+$Reply.error+')'};$status.Text=$message;return}
 $s=$Reply.state;$script:lastState=$s
 if(-not $s.engine){$status.Text="Docker가 꺼져 있거나 응답하지 않습니다.`r`nLab 켜기 / 복구를 누르면 Docker Desktop부터 시작합니다.";return}
 $web=$labels[$s.web];$db=$labels[$s.db]
 $headline=if($s.busy){'배포·복구 진행 중 · 잠시 기다려 주세요'}elseif($s.manualStop){'수동 중지 모드 · 자동 배포 대기'}elseif($s.live -and $s.ready){'Lab 정상 실행 중'}elseif($s.web -ceq 'running'){'웹 실행 중 · 연결 확인 필요'}elseif($s.web -in @('exited','created')){'Lab 웹 중지 상태'}else{'Lab 웹 상태 확인 필요'}
 $ready=if($s.ready){'정상'}else{'확인 필요'}
 $edge=if($s.gateway -ceq 'running' -and $s.tunnel -ceq 'running'){'실행 중'}else{'확인 필요'}
 $status.Text=$headline+"`r`n`r`n웹: "+$web+'    DB: '+$db+"`r`n로컬 웹·DB 연결: "+$ready+"`r`n외부 연결 서비스: "+$edge
 $status.AppendText(' · 확인 '+([DateTime]::Parse($s.atUtc).ToLocalTime().ToString('HH:mm:ss')))
 if($s.error){$status.AppendText("`r`n확인 필요: "+$s.error)}
 $stop.Enabled=$s.web -in @('running','restarting') -and -not $s.busy
 $start.Enabled=-not $s.busy
}
$timer.Add_Tick({
 if(-not $script:worker -or -not $script:worker.HasExited){return}
 $timer.Stop();$script:worker.Dispose();$script:worker=$null;Set-ControlBusy $false
 try{
  if(-not(Test-Path -LiteralPath $script:reply)) {throw 'NO_REPLY'}
  if((Get-Item -LiteralPath $script:reply).Length -gt 16384){throw 'INVALID_REPLY'}
  $reply=Get-Content -LiteralPath $script:reply -Raw -Encoding UTF8|ConvertFrom-Json
  Show-ControlResult $reply
 }catch{$status.Text='결과를 읽지 못했습니다. 상태 새로 고침으로 확인하세요.'}
 finally{if($script:reply -and (Test-Path -LiteralPath $script:reply)){[IO.File]::Delete($script:reply)}}
})
$start.Add_Click({Begin-Control 'Start'});$stop.Add_Click({Begin-Control 'Stop'});$refresh.Add_Click({Begin-Control 'Status'})
$open.Add_Click({Start-Process 'https://juhkang-lab.tail85afb5.ts.net/'})
$autoRefresh.Add_Tick({if(-not $script:worker){Begin-Control 'Status'}})
$form.Add_Shown({Begin-Control 'Status';$autoRefresh.Start()})
if($ValidateOnly){
 if($form.Controls.Count -lt 8 -or $start.Text -ne 'Lab 켜기 / 복구' -or $stop.Text -ne 'Lab 끄기'){throw 'UI_INVALID'}
 $form.Dispose();$timer.Dispose();$autoRefresh.Dispose();'GUI construction passed; no worker or server action was run.';return
}
try{[void]$form.ShowDialog()}finally{$timer.Dispose();$autoRefresh.Dispose();$form.Dispose();if($mutex){$mutex.ReleaseMutex();$mutex.Dispose()}}
