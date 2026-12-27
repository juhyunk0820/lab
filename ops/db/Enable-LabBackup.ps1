#requires -Version 5.1
# Installs the daily backup as a hidden task of the current user and runs it once.
[CmdletBinding()]
param([string]$CopyTo = '', [ValidatePattern('^([01]\d|2[0-3]):[0-5]\d$')][string]$At = '05:30', [ValidateRange(3, 90)][int]$Keep = 14)
$ErrorActionPreference = 'Stop'
if ($CopyTo -and (-not [IO.Path]::IsPathRooted($CopyTo) -or $CopyTo -match '["%]')) { throw 'Use an absolute folder path for the second copy.' }
$name = 'Lab Daily Backup'
$database = Join-Path $env:USERPROFILE '.lab-server\database'
if (-not (Test-Path -LiteralPath (Join-Path $database 'lab-prod\backups') -PathType Container)) { throw 'Run Backup-LabDatabase.ps1 once first.' }
$agent = Join-Path $database 'backup-agent'
$script = Join-Path $agent 'Backup-LabDaily.ps1'
$existing = Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if ($existing -and ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Arguments -notlike ('*"' + $script + '"*'))) { throw 'A different scheduled task uses this name. Inspect it manually.' }
[void][IO.Directory]::CreateDirectory($agent)
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Backup-LabDaily.ps1') -Destination $script -Force
$arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $script + '" -Keep ' + $Keep
if ($CopyTo) { $arguments += ' -CopyTo "' + $CopyTo.TrimEnd('\') + '"' }
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -Argument $arguments
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -RestartCount 2 -RestartInterval (New-TimeSpan -Minutes 15) -Hidden
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Daily copy of the lab-prod database and photos.' -Force | Out-Null
Start-ScheduledTask -TaskName $name
Write-Output "Registered '$name' at $At and started it. Result: $(Join-Path $database 'lab-prod\backups\daily\latest.json')"
