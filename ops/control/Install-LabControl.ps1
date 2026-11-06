#requires -Version 5.1
[CmdletBinding()]
param([switch]$ValidateOnly)
$ErrorActionPreference='Stop'
$root=Join-Path $env:USERPROFILE '.lab-server/lab-prod/control'
for($parent=New-Object IO.DirectoryInfo($root);$parent -and $parent.FullName.Length -ge $env:USERPROFILE.Length;$parent=$parent.Parent){
 if($parent.Exists -and ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Control runtime ancestors must not be reparse points.'}
}
function New-ControlDirectoryAcl {
 $acl=New-Object Security.AccessControl.DirectorySecurity
 $acl.SetAccessRuleProtection($true,$false)
 $inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
 foreach($sid in @([Security.Principal.WindowsIdentity]::GetCurrent().User,(New-Object Security.Principal.SecurityIdentifier('S-1-5-18')))){
  $rule=New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl',$inherit,'None','Allow')
  $acl.AddAccessRule($rule)
 }
 return $acl
}
if($ValidateOnly){
 $acl=New-ControlDirectoryAcl
 if($acl.Access.Count -ne 2 -or -not $acl.AreAccessRulesProtected){throw 'ACL_CONSTRUCTION_FAILED'}
 $shell=New-Object -ComObject WScript.Shell
 [Runtime.InteropServices.Marshal]::ReleaseComObject($shell)|Out-Null
 'Installer construction passed; no files, ACLs or shortcuts were changed.'
 return
}
$agent=Join-Path $env:USERPROFILE '.lab-server/delivery/agent/Invoke-LabDelivery.ps1'
if(-not(Test-Path -LiteralPath $agent) -or -not([IO.File]::ReadAllText($agent).Contains('manual-stop.json'))){throw 'Install the tested delivery agent with manual-stop support first: ops/release/Enable-LabDelivery.ps1 (PowerShell 7).'}
foreach($path in @($root,(Join-Path $root 'replies'))){
 [IO.Directory]::CreateDirectory($path)|Out-Null
 $item=Get-Item -LiteralPath $path
 if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Control directory must not be a reparse point.'}
 $acl=New-ControlDirectoryAcl
 if($item.PSObject.Methods['SetAccessControl']){$item.SetAccessControl($acl)}else{[IO.FileSystemAclExtensions]::SetAccessControl($item,$acl)}
}
foreach($name in @('Open-LabControl.ps1','Invoke-Control.ps1','LabControl.psm1','LabRecovery.psm1')){
 $source=if($name -ceq 'LabRecovery.psm1'){Join-Path $PSScriptRoot '../recovery/LabRecovery.psm1'}else{Join-Path $PSScriptRoot $name}
 $target=Join-Path $root $name
 $temp=Join-Path $root ([Guid]::NewGuid().ToString('N')+'.tmp')
 try {
  [IO.File]::Copy($source,$temp,$false)
  if(Test-Path -LiteralPath $target){[IO.File]::Replace($temp,$target,[System.Management.Automation.Language.NullString]::Value)}else{[IO.File]::Move($temp,$target)}
 }finally{if(Test-Path -LiteralPath $temp){[IO.File]::Delete($temp)}}
}
$desktop=[Environment]::GetFolderPath('DesktopDirectory')
$shortcutPath=Join-Path $desktop 'Lab 서버 관리.lnk'
$exe=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$arguments='-NoLogo -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "'+(Join-Path $root 'Open-LabControl.ps1')+'"'
$shell=New-Object -ComObject WScript.Shell
$shortcut=$shell.CreateShortcut($shortcutPath)
if((Test-Path -LiteralPath $shortcutPath) -and ($shortcut.TargetPath -ine $exe -or $shortcut.Arguments -cne $arguments)){throw 'Another desktop shortcut uses this name; it was preserved.'}
$shortcut.TargetPath=$exe;$shortcut.Arguments=$arguments;$shortcut.WorkingDirectory=$root
$shortcut.IconLocation=(Join-Path $env:SystemRoot 'System32/shell32.dll')+',15'
$shortcut.Description='Juhkang Lab 웹 켜기·끄기·상태 확인'
$shortcut.Save()
[pscustomobject]@{installed=$true;desktopShortcut=$shortcutPath;runtime=$root;requiresCodex=$false}|ConvertTo-Json -Compress
