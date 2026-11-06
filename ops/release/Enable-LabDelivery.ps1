#requires -Version 7.0
[CmdletBinding()]
param([string]$ProfilePath = (Join-Path $PSScriptRoot '../pipeline/projects/lab.json'))
$ErrorActionPreference='Stop'
Import-Module (Join-Path $PSScriptRoot 'DeliveryPolicy.psm1') -Force
$profile=Read-DeliveryProfile $ProfilePath
if($profile.adapter -cne 'lab-desktop' -or $profile.id -cne 'lab'){throw 'This desktop installer supports the registered Lab adapter.'}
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
    # Task Scheduler stops the wscript wrapper. Its hidden PowerShell child can
    # keep polling with an old in-memory GitHub module. The lock excludes cutover.
    $scriptPath = Join-Path $runtime 'Invoke-LabDelivery.ps1'
    $workerArgs = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "' + $scriptPath + '" -Watch'
    $currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $workers = Get-CimInstance Win32_Process -Filter "Name='pwsh.exe'"
    foreach ($worker in $workers) {
        if (-not $worker.ExecutablePath) { continue }
        $expected = '^' + [regex]::Escape('"' + $worker.ExecutablePath + '"') + '\s+' + [regex]::Escape($workerArgs) + '$'
        if ($worker.CommandLine -inotmatch $expected) { continue }
        $owner = Invoke-CimMethod -InputObject $worker -MethodName GetOwnerSid
        if ($owner.ReturnValue -ne 0 -or $owner.Sid -ne $currentSid) { throw 'Unexpected delivery worker owner.' }
        $process = Get-Process -Id $worker.ProcessId -ErrorAction SilentlyContinue
        if ($process -and $process.Path -ieq $worker.ExecutablePath -and
            [Math]::Abs(($process.StartTime - $worker.CreationDate).TotalMilliseconds) -lt 2) {
            $process.Kill()
            if (-not $process.WaitForExit(5000)) { throw 'The previous delivery worker did not exit.' }
        } elseif ($process) { throw 'Delivery worker changed during installation.' }
    }
    foreach ($file in 'GitHub.psm1','DeliveryPolicy.psm1','ReleaseVersion.psm1','../changelog/LabReleaseNotes.psm1','Invoke-LabDelivery.ps1','../Start-LabTask.vbs') {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $runtime -Force
    }
    Copy-Item -LiteralPath $ProfilePath -Destination (Join-Path $runtime 'project.json') -Force
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../pipeline/documentation-paths.json') -Destination (Join-Path $runtime 'documentation-paths.json') -Force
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
