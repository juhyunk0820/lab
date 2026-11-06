#requires -Version 7.0
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$runtime=Join-Path $env:USERPROFILE '.lab-server/delivery/agent'
$name='LabServer-lab-prod-web-delivery'
$exe=(Get-Process -Id $PID).Path
if ((Split-Path $exe -Leaf) -ine 'pwsh.exe') { throw 'Run this installer using PowerShell 7 on the desktop.' }
$wscript=(Get-Command wscript.exe -CommandType Application).Source
$arguments='//B //Nologo "' + (Join-Path $runtime 'Start-LabTask.vbs') + '" "' + $exe + '" Invoke-LabDelivery.ps1'
$existing=Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if ($existing -and ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Execute -ine $wscript -or $existing.Actions[0].Arguments -cne $arguments)) {
    throw 'Another task uses this name. Inspect its action before changing it.'
}
[IO.Directory]::CreateDirectory($runtime) | Out-Null
$stream=[IO.File]::Open((Join-Path (Split-Path $runtime) 'poll.lock'),'OpenOrCreate','ReadWrite','None')
try {
    if ($existing.State -eq 'Running') { Stop-ScheduledTask -TaskName $name }
    foreach ($file in 'GitHub.psm1','Invoke-LabDelivery.ps1','../Start-LabTask.vbs') {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $runtime -Force
    }
    $identity=[Security.Principal.WindowsIdentity]::GetCurrent().Name
    $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartInterval (New-TimeSpan -Minutes 1) -RestartCount 3
    $task=@{
        TaskName=$name; Action=(New-ScheduledTaskAction -Execute $wscript -Argument $arguments -WorkingDirectory $runtime)
        Trigger=(New-ScheduledTaskTrigger -AtLogOn -User $identity)
        Principal=(New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited)
        Settings=$settings; Force=$true
    }
    Register-ScheduledTask @task | Out-Null
} finally { $stream.Dispose() }
Start-ScheduledTask -TaskName $name
Get-ScheduledTask -TaskName $name | Select-Object TaskName,State
