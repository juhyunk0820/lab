function Start-OwnerRegistrationWorker {
    param(
        [string]$NodePath,
        [string]$WorkerPath,
        [string]$OutputPath,
        [hashtable]$Values
    )
    if ($WorkerPath.Contains('"') -or $OutputPath.Contains('"')) { throw 'Invalid worker path.' }
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $NodePath
    $info.Arguments = '"' + $WorkerPath + '" --stdin-json "' + $OutputPath + '"'
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.StandardOutputEncoding = New-Object System.Text.UTF8Encoding($false)
    $info.StandardErrorEncoding = New-Object System.Text.UTF8Encoding($false)
    $child = New-Object System.Diagnostics.Process
    $child.StartInfo = $info
    try {
        [void]$child.Start()
        $outputTask = $child.StandardOutput.ReadToEndAsync()
        $errorTask = $child.StandardError.ReadToEndAsync()
        # .NET Framework has no ProcessStartInfo.StandardInputEncoding.
        # Use an explicit UTF-8 writer on the private pipe (Windows PowerShell 5.1).
        $writer = [System.IO.StreamWriter]::new($child.StandardInput.BaseStream, [System.Text.UTF8Encoding]::new($false))
        try {
            $registrationPayload = $Values | ConvertTo-Json -Compress
            $writer.WriteLine($registrationPayload)
        } finally { $registrationPayload = $null; $writer.Dispose() }
        return @{ Process = $child; Output = $outputTask; Errors = $errorTask }
    } catch {
        try { if (-not $child.HasExited) { $child.Kill() } } catch {}
        $child.Dispose()
        throw 'Owner registration worker could not start.'
    }
}
