import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdtemp, readFile, rm, symlink, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const worker = fileURLToPath(new URL("./setup-owner.mjs", import.meta.url));
const password = `검사-${randomBytes(18).toString("base64url")}`;
const values = { username: "qa-owner", password, confirmation: password };
function childResult(command, args, data) {
  return new Promise((accept, reject) => {
    const child = spawn(command, args, { cwd: repo, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("temporary registration test timed out")); }, 30_000);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString("utf8"); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("exit", (code) => { clearTimeout(timer); accept({ code, stdout, stderr }); });
    child.stdin.on("error", () => {});
    child.stdin.end(data ?? "");
  });
}
async function register(path, input = values) {
  const result = await childResult(process.execPath, [worker, "--stdin-json", path], JSON.stringify(input));
  assert.ok(!result.stdout.includes(password) && !result.stderr.includes(password), "no plaintext appears in output");
  return { ...result, reply: JSON.parse(result.stdout) };
}

test("a byte order mark before the piped form does not reject a valid registration", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lab-owner-bom-test-"));
  try {
    const result = await childResult(process.execPath, [worker, "--stdin-json", join(directory, "owner.json")], `\uFEFF${JSON.stringify(values)}`);
    assert.equal(JSON.parse(result.stdout).code, "CREATED");
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("registration uses a private pipe, protects files and returns safe actionable errors", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "lab-owner-install-test-"));
  const destination = join(directory, "new-parent", "owner.json");
  const alias = join(directory, "repo-alias");
  let madeAlias = false;
  try {
    await t.test("the same PowerShell 5.1 helper used by GUI passes UTF-8 through private stdin", async () => {
      const script = `
$ErrorActionPreference = 'Stop'
try {
. (Join-Path (Get-Location) 'ops/owner/worker-pipe.ps1')
$reader = [IO.StreamReader]::new([Console]::OpenStandardInput(), [Text.UTF8Encoding]::new($false))
$data = $reader.ReadToEnd() | ConvertFrom-Json
$job = Start-OwnerRegistrationWorker -NodePath $data.node -WorkerPath $data.worker -OutputPath $data.output -Values @{ username=$data.username; password=$data.password; confirmation=$data.confirmation }
$job.Process.WaitForExit()
$text = $job.Output.GetAwaiter().GetResult()
$code = $job.Process.ExitCode
if ($code -eq 0) {
  $acl = [IO.File]::GetAccessControl($data.output)
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $rules = @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
  if (-not $acl.AreAccessRulesProtected) { throw 'TEST_ACL_INHERITED' }
  if ($rules.Count -ne 1) { throw 'TEST_ACL_COUNT' }
  if (-not $acl.GetOwner([Security.Principal.SecurityIdentifier]).Equals($sid)) { throw 'TEST_ACL_OWNER' }
  foreach ($rule in $rules) {
    if (-not $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Equals($sid)) { throw 'TEST_ACL_OTHERS' }
    if ($rule.IsInherited -or $rule.AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow -or
        $rule.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or
        $rule.InheritanceFlags -ne [Security.AccessControl.InheritanceFlags]::None -or
        $rule.PropagationFlags -ne [Security.AccessControl.PropagationFlags]::None) { throw 'TEST_ACL_RIGHTS' }
  }
}
$job.Process.Dispose()
[Console]::Write($text)
exit $code
} catch {
  $reason = if ($_.Exception.Message -match '^TEST_ACL_[A-Z]+$') { $_.Exception.Message } else { 'PS_TEST_' + $_.FullyQualifiedErrorId + '_' + $_.Exception.GetType().Name }
  [Console]::Error.WriteLine($reason)
  exit 3
}
`;
      const result = await childResult("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], JSON.stringify({ node: process.execPath, worker, output: destination, ...values }));
      const reason = result.stderr.match(/(?:TEST_ACL_[A-Z]+|PS_TEST_[^\r\n]+)/)?.[0] ?? "worker-result";
      assert.ok(result.code === 0, `Windows PowerShell private pipe and ACL check succeed (${reason})`);
      assert.ok(!result.stdout.includes(password) && !result.stderr.includes(password));
      assert.equal(JSON.parse(result.stdout).code, "CREATED");
      const stored = JSON.parse(await readFile(destination, "utf8"));
      const expected = scryptSync(password, Buffer.from(stored.password.salt, "hex"), 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
      assert.ok(timingSafeEqual(expected, Buffer.from(stored.password.hash, "hex")), "temporary UTF-8 password verifies");
      assert.ok(!JSON.stringify(stored).includes(password));
      assert.equal(stored.version, 1);
      assert.deepEqual(stored.passwordPolicy, { version: 1, minCodePoints: 10, maxCodePoints: 32 });
    });
    await t.test("existing credentials are never overwritten and receive a specific reason", async () => {
      const before = await readFile(destination);
      const result = await register(destination);
      assert.equal(result.reply.code, "ALREADY_EXISTS");
      assert.equal(result.code, 1);
      assert.ok(before.equals(await readFile(destination)));
    });
    await t.test("bad ID, short password and mismatched confirmation have distinct safe reasons", async () => {
      for (const [input, expected] of [[{ ...values, username: "!" }, "INVALID_ID"], [{ ...values, password: "short" }, "PASSWORD_LENGTH"], [{ ...values, confirmation: "different" }, "PASSWORD_MISMATCH"]]) {
        const result = await register(join(directory, "invalid.json"), input);
        assert.equal(result.reply.code, expected);
        assert.ok(result.reply.message.length > 15);
      }
    });
    await t.test("registration enforces 9/10/32/33 Unicode code-point boundaries and accepts CI's 32 chars", async () => {
      for (const length of [9, 10, 32, 33]) {
        const value = "😀".repeat(length);
        const result = await register(join(directory, `boundary-${length}.json`), { username: "qa-owner", password: value, confirmation: value });
        assert.equal(result.reply.code, length === 10 || length === 32 ? "CREATED" : "PASSWORD_LENGTH");
      }
      const ciValue = randomBytes(24).toString("base64url");
      assert.equal([...ciValue].length, 32);
      assert.equal((await register(join(directory, "ci.json"), { username: "qa-owner", password: ciValue, confirmation: ciValue })).reply.code, "CREATED");
    });
    await t.test("repository paths and realpath aliases are refused", async () => {
      const direct = await register(join(repo, "owner-should-never-exist.json"));
      assert.equal(direct.reply.code, "REPO_PATH");
      await symlink(repo, alias, "junction"); madeAlias = true;
      const aliased = await register(join(alias, "owner-should-never-exist.json"));
      assert.equal(aliased.reply.code, "REPO_PATH");
    });
    await t.test("invalid pipe input and a non-interactive CLI exit with explicit reasons", async () => {
      const malformed = await childResult(process.execPath, [worker, "--stdin-json", join(directory, "invalid.json")], "invalid-json");
      assert.equal(JSON.parse(malformed.stdout).code, "INVALID_INPUT");
      const terminal = await childResult(process.execPath, [worker, destination], "");
      assert.equal(terminal.code, 1);
      assert.ok(terminal.stderr.includes("NON_INTERACTIVE") && terminal.stderr.includes("Register-Owner.cmd"));
    });
    await t.test("original GUI button delegate saves once and closes on Windows PowerShell and pwsh 7", async () => {
      const gui = fileURLToPath(new URL("./Register-Owner.ps1", import.meta.url));
      for (const command of ["powershell.exe", "pwsh.exe"]) {
        const target = join(directory, `${command}-gui`, "owner.json");
        const result = await childResult(command, ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", gui, "-SelfTest", "-OutputPath", target], "");
        const diagnostic = result.stderr.match(/\[진단: [^\]]+\]/)?.[0] ?? "see safe GUI test status";
        assert.ok(result.code === 0, `${command} original GUI save/close (${diagnostic})`);
        assert.ok(result.stdout.includes("GUI_BUTTON_TEST_OK"));
        const record = JSON.parse(await readFile(target, "utf8"));
        assert.equal(record.version, 1);
        assert.equal(record.passwordPolicy.maxCodePoints, 32);
      }
    });
  } finally {
    if (madeAlias) await unlink(alias);
    const cleanup = resolve(directory);
    assert.ok(dirname(cleanup) === resolve(tmpdir()) && basename(cleanup).startsWith("lab-owner-install-test-"));
    await rm(cleanup, { recursive: true, force: true });
  }
});
