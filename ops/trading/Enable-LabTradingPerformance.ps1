[CmdletBinding()]
param(
    [ValidateSet('Hourly','Daily')][string]$Interval = 'Hourly',
    [string]$NodeExecutable = (Join-Path $env:ProgramFiles 'nodejs/node.exe')
)
$ErrorActionPreference = 'Stop'
$taskName = 'Lab Personal Trading Performance'
$root = Join-Path $env:USERPROFILE '.lab-server/trading-performance'
$agent = Join-Path $root 'agent'
$output = Join-Path $root 'snapshot'
$source = Join-Path $env:LOCALAPPDATA 'ReplayTradingDesk/lab-export/personal-trading-performance.json'
$runner = Join-Path $agent 'Run-Refresh.ps1'
$taskShell = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $runner + '"'
if (-not [IO.Path]::IsPathRooted($NodeExecutable) -or -not (Test-Path -LiteralPath $NodeExecutable -PathType Leaf)) { throw 'Set the persistent Node.js 24 executable path.' }
$version = & $NodeExecutable --version
if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v24\.') { throw 'Run with Node.js 24.' }
$existing = Get-ScheduledTask -TaskName $taskName -TaskPath '\' -ErrorAction SilentlyContinue
if ($existing -and ($existing.Actions.Count -ne 1 -or $existing.Actions[0].Execute -ine $taskShell -or $existing.Actions[0].Arguments -cne $arguments)) {
    throw 'An unrelated task already uses the trading performance task name.'
}
if ($existing -and $existing.State -eq 'Running') { throw 'Retry when the current refresh finishes.' }
$repo = Split-Path (Split-Path $PSScriptRoot)
$refresh = Join-Path $agent 'ops/trading/refresh-performance.mjs'
$contract = Join-Path $agent 'web/lib/trading-snapshot.ts'
foreach ($path in @((Split-Path $refresh), (Split-Path $contract), $output)) { [IO.Directory]::CreateDirectory($path) | Out-Null }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'refresh-performance.mjs') -Destination $refresh -Force
Copy-Item -LiteralPath (Join-Path $repo 'web/lib/trading-snapshot.ts') -Destination $contract -Force
$quoted = @($NodeExecutable, $refresh, $source, (Join-Path $output 'current.json')) | ForEach-Object { "'" + $_.Replace("'", "''") + "'" }
[IO.File]::WriteAllText($runner, ("& " + ($quoted -join ' ') + " >`$null 2>`$null`nexit `$LASTEXITCODE`n"), [Text.UTF8Encoding]::new($true))
$account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
if ($Interval -eq 'Hourly') {
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval ([TimeSpan]::FromHours(1))
} else {
    $trigger = New-ScheduledTaskTrigger -Daily -At '07:10'
}
$action = New-ScheduledTaskAction -Execute $taskShell -Argument $arguments
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::FromMinutes(1)) -Hidden
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
Write-Output "Registered Lab trading performance refresh ($Interval)."
