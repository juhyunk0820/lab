import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, open, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { registerOwner, setWindowsOwnerFileAcl } from '../owner/owner-credentials.mjs';

function powershell(script, path) {
  const command = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return JSON.parse(execFileSync(command, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
    input: JSON.stringify({ path }), encoding: 'utf8', windowsHide: true, timeout: 15_000,
  }));
}

test('Windows owner DACL replaces surviving explicit ACEs and compares principals by SID', { skip: process.platform !== 'win32' }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'lab-owner-acl-test-'));
  const file = join(directory, 'non-secret-fixture.txt');
  const content = 'PUBLIC ACL REGRESSION FIXTURE; NO CREDENTIALS';
  let handle;
  try {
    handle = await open(file, 'wx', 0o600);
    await handle.writeFile(content);
    // Only this public, disposable fixture receives a foreign explicit ACE.
    // No credential data or real account file is used, and no allowlist is widened.
    const before = powershell(`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$path = ([IO.StreamReader]::new([Console]::OpenStandardInput(), [Text.UTF8Encoding]::new($false)).ReadToEnd() | ConvertFrom-Json).path
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = [Security.AccessControl.FileSecurity]::new()
$acl.SetAccessRuleProtection($true, $false)
$acl.SetOwner($sid)
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, [Security.AccessControl.FileSystemRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow))
$other = [Security.Principal.SecurityIdentifier]::new('S-1-1-0')
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($other, [Security.AccessControl.FileSystemRights]::Read, [Security.AccessControl.AccessControlType]::Allow))
[IO.File]::SetAccessControl($path, $acl)
$grant = '*' + $sid.Value + ':(F)'
& (Join-Path $env:SystemRoot 'System32/icacls.exe') $path /inheritance:r /grant:r $grant | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Legacy fixture operation failed.' }
$rules = @([IO.File]::GetAccessControl($path).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
$otherCount = @($rules | Where-Object { -not $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Equals($sid) }).Count
@{ legacyRetainsForeignAce = ($otherCount -gt 0) } | ConvertTo-Json -Compress
`, file);
    assert.equal(before.legacyRetainsForeignAce, true, 'the old grant replacement must reproduce the explicit-ACE regression');
    setWindowsOwnerFileAcl(file);
    const inspectAcl = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$path = ([IO.StreamReader]::new([Console]::OpenStandardInput(), [Text.UTF8Encoding]::new($false)).ReadToEnd() | ConvertFrom-Json).path
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = [IO.File]::GetAccessControl($path)
$rules = @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
$valid = $rules.Count -eq 1
foreach ($rule in $rules) {
  $valid = $valid -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Equals($sid) -and -not $rule.IsInherited -and
    $rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and
    $rule.FileSystemRights -eq [Security.AccessControl.FileSystemRights]::FullControl -and
    $rule.InheritanceFlags -eq [Security.AccessControl.InheritanceFlags]::None -and
    $rule.PropagationFlags -eq [Security.AccessControl.PropagationFlags]::None
}
@{ protected = $acl.AreAccessRulesProtected; ownerMatches = $acl.GetOwner([Security.Principal.SecurityIdentifier]).Equals($sid); rules = $rules.Count; currentSidOnlyFullControl = $valid } | ConvertTo-Json -Compress
`;
    const privateAcl = { protected: true, ownerMatches: true, rules: 1, currentSidOnlyFullControl: true };
    assert.deepEqual(powershell(inspectAcl, file), privateAcl);
    assert.equal(await readFile(file, 'utf8'), content, 'ACL replacement does not change file contents');
    await handle.close(); handle = undefined;

    const credential = join(directory, 'synthetic-owner.json');
    const input = { username: 'acl-test-owner', password: 'only-a-test-value-123', confirmation: 'only-a-test-value-123' };
    assert.equal((await registerOwner(credential, input)).code, 'CREATED');
    assert.deepEqual(powershell(inspectAcl, credential), privateAcl, 'the real registration path stores an owner-only file');
    const stored = await readFile(credential, 'utf8');
    assert.ok(!stored.includes(input.password), 'the synthetic password is not stored as plaintext');
    assert.equal(JSON.parse(stored).username, input.username);

    const failed = join(directory, 'failed-owner.json');
    const systemRoot = process.env.SystemRoot;
    try {
      process.env.SystemRoot = join(directory, 'missing-system-root');
      await assert.rejects(registerOwner(failed, input), { code: 'ACL_FAILED' });
    } finally { process.env.SystemRoot = systemRoot; }
    await assert.rejects(stat(failed), { code: 'ENOENT' }, 'failed ACL setup leaves no credential file');
  } finally {
    if (handle) await handle.close();
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()));
    assert.ok(basename(directory).startsWith('lab-owner-acl-test-'));
    await rm(directory, { recursive: true, force: true });
  }
});
