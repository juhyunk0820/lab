# Install or refresh only the lab-prod/web monitor, in the current interactive user session.
[CmdletBinding()]
param([string]$ExpectedImage = 'lab-web:local', [int]$Port = 13180)

$ErrorActionPreference = 'Stop'
$project = 'lab-prod'
$root = Join-Path $env:USERPROFILE '.lab-server\lab-prod'
$runtime = Join-Path $root 'monitor'
$runner = Join-Path $runtime 'Monitor-Lab.ps1'
$name = 'LabServer-lab-prod-web-monitor'
$legacyArgs = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' + $runner + '"'
$existing = Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
$powershellPath = (Get-Command powershell.exe -CommandType Application).Source
$wscript = (Get-Command wscript.exe -CommandType Application).Source
$actionArgs = '//B //Nologo "' + (Join-Path $runtime 'Start-LabTask.vbs') + '" "' + $powershellPath + '" Monitor-Lab.ps1'
if ($existing -and ($existing.Actions.Count -ne 1 -or -not (
    ($existing.Actions[0].Execute -ieq $powershellPath -and $existing.Actions[0].Arguments -ceq $legacyArgs) -or
    ($existing.Actions[0].Execute -ieq $wscript -and $existing.Actions[0].Arguments -ceq $actionArgs)))) {
    throw 'A different scheduled task uses this name. Inspect it manually.'
}
$ids = @(docker --context desktop-linux ps -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.service=web' --filter 'label=io.lab.recovery.enabled=true')
if ($LASTEXITCODE -ne 0 -or $ids.Count -ne 1) { throw 'Expected exactly one running, opted-in lab-prod/web.' }
$imageId = docker --context desktop-linux image inspect --format '{{.Id}}' $ExpectedImage
if ($LASTEXITCODE -ne 0 -or $imageId -cnotmatch '^sha256:[0-9a-f]{64}$') { throw 'Cannot resolve expected image.' }
$actual = docker --context desktop-linux inspect --format '{{.Image}}' $ids[0]
if ($LASTEXITCODE -ne 0 -or $imageId -cne $actual) { throw 'Deployed image differs from the expected release.' }
if ($existing -and $existing.State -eq 'Running') { Stop-ScheduledTask -TaskName $name }

$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'recovery\config.example.json') -Raw | ConvertFrom-Json
$config.stateDirectory = Join-Path $root 'recovery-state'
$config.targets = @([ordered]@{
    project = $project; service = 'web'; expectedImageId = $imageId; containerPort = 3000
    url = "http://127.0.0.1:$Port/health/live"; expectedJson = @{ status = 'ok'; service = 'lab-web' }
})
[IO.Directory]::CreateDirectory($runtime) | Out-Null
[IO.Directory]::CreateDirectory((Join-Path $root 'events')) | Out-Null
foreach ($file in @('Start-LabTask.vbs','Monitor-Lab.ps1','collect-events.mjs','recovery\Watch-LabRecovery.ps1','recovery\LabRecovery.psm1')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $runtime -Force
}
$config | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $runtime 'config.json') -Encoding UTF8
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $wscript -Argument $actionArgs -WorkingDirectory $runtime
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $name
Get-ScheduledTask -TaskName $name | Select-Object TaskName,State
