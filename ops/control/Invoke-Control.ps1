#requires -Version 5.1
[CmdletBinding()]
param([Parameter(Mandatory)][ValidateSet('Start','Stop','Status')][string]$Action,[string]$ReplyPath)
$ErrorActionPreference='Stop'
Import-Module (Join-Path $PSScriptRoot 'LabControl.psm1') -Force -DisableNameChecking
$result=$null
try {
 $state=if($Action -ceq 'Status'){Get-LabControlStatus}else{Invoke-LabControlAction $Action}
 $result=@{ok=$true;action=$Action;state=$state;error=''}
}catch{
 $code=$_.Exception.Message
 if($code -notmatch '^[A-Z_]+$'){$code='CONTROL_FAILED'}
 $result=@{ok=$false;action=$Action;state=$null;error=$code}
}
if($ReplyPath){
 $replyRoot=[IO.Path]::GetFullPath((Join-Path $env:USERPROFILE '.lab-server/lab-prod/control/replies'))
 $full=[IO.Path]::GetFullPath($ReplyPath)
 if([IO.Path]::GetDirectoryName($full) -ine $replyRoot -or [IO.Path]::GetFileName($full) -cnotmatch '^[a-f0-9]{32}\.json$' -or (Test-Path -LiteralPath $full)){throw 'INVALID_REPLY_PATH'}
 [IO.File]::WriteAllText($full,($result|ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false))
}else{$result|ConvertTo-Json -Depth 6 -Compress}
if(-not $result.ok){exit 1}
