#requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('lab-dev', 'lab-prod', 'lab-db-rehearsal-source', 'lab-db-rehearsal-restore', 'lab-db-backup-restore')][string]$Environment,
    [string]$RuntimeRoot = (Join-Path $env:USERPROFILE '.lab-server/database'),
    [string]$ImportSecretsFrom
)
$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$runtimeBase = [IO.Path]::GetFullPath($RuntimeRoot)
foreach ($excluded in @($repoRoot, $env:OneDrive, $env:OneDriveConsumer, $env:OneDriveCommercial)) {
    if ($excluded) {
        $excludedPath = [IO.Path]::GetFullPath($excluded).TrimEnd('\', '/')
        if ($runtimeBase.Equals($excludedPath, [StringComparison]::OrdinalIgnoreCase) -or $runtimeBase.StartsWith($excludedPath + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'DB runtime must be outside the checkout and OneDrive.'
        }
    }
}
$runtimePath = Join-Path $runtimeBase $Environment
[void][IO.Directory]::CreateDirectory($runtimePath)
# Restrict this dedicated directory only; leave parent directories unchanged.
$acl = Get-Acl -LiteralPath $runtimePath
$acl.SetAccessRuleProtection($true, $false)
foreach ($existingRule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($existingRule) }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
foreach ($principal in @($identity, (New-Object Security.Principal.SecurityIdentifier('S-1-5-18')))) {
    $rule = New-Object Security.AccessControl.FileSystemAccessRule($principal, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $acl.AddAccessRule($rule)
}
# Apply the DACL only. Set-Acl may also attempt protected audit/owner sections on rerun.
$accessOnly = New-Object Security.AccessControl.DirectorySecurity
$accessOnly.SetSecurityDescriptorSddlForm($acl.GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]::Access), [Security.AccessControl.AccessControlSections]::Access)
[IO.FileSystemAclExtensions]::SetAccessControl((Get-Item -LiteralPath $runtimePath), $accessOnly)
$secretPath = Join-Path $runtimePath 'secrets'
[void][IO.Directory]::CreateDirectory($secretPath)
$secretNames = @('admin-password', 'public-password', 'editor-password')
if ($ImportSecretsFrom) {
    $sourceDirectory = [IO.Path]::GetFullPath($ImportSecretsFrom)
    # Preflight all three before copying any; never substitute new random credentials.
    foreach ($name in $secretNames) {
        $sourceFile = Join-Path $sourceDirectory $name
        if (-not (Test-Path -LiteralPath $sourceFile -PathType Leaf)) { throw "Missing source secret $name; nothing generated." }
        if (([IO.File]::ReadAllText($sourceFile)).Trim() -notmatch '^[0-9a-f]{64}$') { throw "Source secret $name has an unexpected format." }
        $targetFile = Join-Path $secretPath $name
        if ((Test-Path -LiteralPath $targetFile) -and ((Get-FileHash -LiteralPath $targetFile -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $sourceFile -Algorithm SHA256).Hash)) {
            throw "Existing destination secret $name differs; both files preserved."
        }
    }
    foreach ($name in $secretNames) {
        $sourceFile = Join-Path $sourceDirectory $name
        $targetFile = Join-Path $secretPath $name
        if (-not (Test-Path -LiteralPath $targetFile)) {
            # Copy bytes into a new file so the destination inherits its restricted ACL.
            $inputStream = [IO.File]::OpenRead($sourceFile)
            try {
                $outputStream = [IO.File]::Open($targetFile, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
                try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose() }
            } finally { $inputStream.Dispose() }
        }
        if ((Get-FileHash -LiteralPath $sourceFile -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $targetFile -Algorithm SHA256).Hash) { throw "Secret copy verification failed for $name." }
    }
    Write-Output "Imported $Environment secrets byte-for-byte; hashes matched, values not displayed."
}
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try {
    foreach ($name in $secretNames) {
        $path = Join-Path $secretPath $name
        if (Test-Path -LiteralPath $path) {
            if (([IO.File]::ReadAllText($path)).Trim() -notmatch '^[0-9a-f]{64}$') { throw "Existing secret $name has an unexpected format; preserved, not replaced." }
            continue
        }
        $bytes = New-Object byte[] 32
        $rng.GetBytes($bytes)
        $value = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        $stream = [IO.File]::Open($path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try { $encoded = [Text.Encoding]::ASCII.GetBytes($value); $stream.Write($encoded, 0, $encoded.Length) } finally { $stream.Dispose() }
    }
} finally { $rng.Dispose(); $value = $null; $encoded = $null }
# Immutable code snapshot: production containers never mount the development checkout.
$files = @(Get-ChildItem -LiteralPath $PSScriptRoot -File -Recurse | Where-Object { $_.Extension -in @('.sh', '.sql') } | Sort-Object FullName)
$manifest = ($files | ForEach-Object { $_.FullName.Substring($PSScriptRoot.Length) + ':' + (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }) -join "`n"
$sha = [Security.Cryptography.SHA256]::Create()
try { $snapshotId = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($manifest))).Replace('-', '').ToLowerInvariant().Substring(0, 16) } finally { $sha.Dispose() }
$toolsPath = Join-Path $runtimePath "artifacts/$snapshotId"
if (-not (Test-Path -LiteralPath $toolsPath)) {
    [void][IO.Directory]::CreateDirectory($toolsPath)
    foreach ($file in $files) {
        $relative = $file.FullName.Substring($PSScriptRoot.Length).TrimStart('\', '/')
        $target = Join-Path $toolsPath $relative
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
        # Docker's /bin/sh and psql need portable LF, independent of Git autocrlf.
        [IO.File]::WriteAllText($target, [IO.File]::ReadAllText($file.FullName).Replace("`r`n", "`n"), (New-Object Text.UTF8Encoding($false)))
    }
}
$envPath = Join-Path $runtimePath 'compose.db.env'
$lines = @(
    '# Paths only. Existing passwords are preserved by Initialize-LabDatabase.ps1.',
    ('LAB_DB_SECRET_DIR="' + $secretPath.Replace('\', '/') + '"'),
    ('LAB_DB_TOOLS_DIR="' + $toolsPath.Replace('\', '/') + '"'),
    'LAB_DB_IMAGE=postgres:18.6-bookworm@sha256:f1ea2a1a4fb7b68d4836be1fdcb8a6466a89b072158bf9d97663600538c294c5'
)
[IO.File]::WriteAllText($envPath, (($lines -join "`n") + "`n"), (New-Object Text.UTF8Encoding($false)))
Write-Output "Prepared $Environment. Secrets preserved or created; values not displayed."
Write-Output "Compose env file: $envPath"
