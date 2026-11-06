[CmdletBinding()]
param([switch]$IncludeRestrictedCounts)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:USERPROFILE '.lab-server/github-public'
$token = Join-Path $root 'token'
if (-not (Test-Path -LiteralPath $token -PathType Leaf)) { throw 'Register the dedicated public token first.' }
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
$pwsh = (Get-Command pwsh -CommandType Application | Select-Object -First 1).Source
$repo = Split-Path (Split-Path $PSScriptRoot)
$collector = Join-Path $root 'collector/ops/github-public/collect-calendar.mjs'
$core = Join-Path $root 'collector/web/lib/github-contributions-core.mjs'
foreach ($path in @($collector, $core)) { [IO.Directory]::CreateDirectory((Split-Path $path)) | Out-Null }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'collect-calendar.mjs') -Destination $collector -Force
Copy-Item -LiteralPath (Join-Path $repo 'web/lib/github-contributions-core.mjs') -Destination $core -Force
$output = Join-Path $env:USERPROFILE '.lab-server/lab-prod/events/github-contributions.json'
$runner = Join-Path $root 'Run-Collector.ps1'
$quoted = @($node, $collector, $token, $output) | ForEach-Object { "'" + $_.Replace("'", "''") + "'" }
$scopeArgument = if ($IncludeRestrictedCounts) { " '--include-restricted-counts'" } else { '' }
[IO.File]::WriteAllText($runner, ("& " + ($quoted -join ' ') + $scopeArgument + " >`$null 2>`$null`nexit `$LASTEXITCODE`n"), [Text.UTF8Encoding]::new($false))
$account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $pwsh -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -File "' + $runner + '"')
$triggers = @((New-ScheduledTaskTrigger -AtLogOn -User $account), (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval ([TimeSpan]::FromHours(1))))
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::FromMinutes(1)) -RestartCount 1 -RestartInterval ([TimeSpan]::FromMinutes(15)) -Hidden
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'Lab Public GitHub Calendar' -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Description 'Hourly aggregate public GitHub calendar; credential never enters web container.' -Force | Out-Null
Start-ScheduledTask -TaskName 'Lab Public GitHub Calendar'
Write-Output 'Registered public calendar collector (current-user logon and hourly, hidden).'
