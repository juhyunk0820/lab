import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, open, realpath, stat, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
export const messages = Object.freeze({
  CREATED: "오너 자격 파일을 저장했습니다. 이 창을 닫고 운영 앱을 다시 기동한 뒤 로그인하세요.",
  OUTPUT_REQUIRED: "저장소 밖의 절대 저장 경로를 지정하세요.",
  REPO_PATH: "Git 저장소 안에는 자격 파일을 저장할 수 없습니다. 저장소 밖 경로를 사용하세요.",
  INVALID_ID: "아이디는 영문·숫자·밑줄·마침표·하이픈으로 3~64자를 입력하세요.",
  PASSWORD_LENGTH: "비밀번호는 유니코드 문자 기준 10~32자로 입력하세요.",
  PASSWORD_MISMATCH: "비밀번호와 재확인이 일치하지 않습니다. 두 칸을 다시 입력하세요.",
  ALREADY_EXISTS: "이미 자격 파일이 있습니다. 기존 파일을 덮어쓰지 않았습니다. 현재 계정으로 로그인하거나 별도의 복구 절차를 사용하세요.",
  ACCESS_DENIED: "저장 폴더 또는 파일에 접근 권한이 없습니다. 현재 사용자가 쓸 수 있는 저장소 밖 경로를 확인하세요.",
  OUTPUT_PARENT: "저장 폴더를 준비하지 못했습니다. 경로와 드라이브 연결을 확인하세요.",
  ACL_FAILED: "파일 접근 권한을 현재 사용자로 제한하지 못했습니다. 자격 정보는 저장하지 않았습니다.",
  CRYPTO_FAILED: "보안 해시 계산에 실패했습니다. Node.js 실행 환경과 메모리를 확인하세요.",
  WRITE_FAILED: "자격 파일을 끝까지 쓰지 못했습니다. 디스크 여유와 파일 권한을 확인하세요.",
  CLEANUP_FAILED: "저장이 실패했고 불완전한 파일을 정리하지 못했습니다. 파일 상태를 확인한 뒤 다시 등록하세요.",
  INVALID_INPUT: "등록 입력을 읽지 못했습니다. 등록 창에서 다시 시도하세요.",
  INPUT_TOO_LARGE: "등록 입력이 너무 큽니다. 아이디와 비밀번호 길이를 확인하세요.",
  INPUT_TIMEOUT: "등록 입력을 받지 못했습니다. 등록 창에서 다시 시도하세요.",
  NON_INTERACTIVE: "개인 대화형 터미널에서 실행하거나 Register-Owner.cmd 등록 창을 사용하세요.",
  CANCELLED: "등록을 취소했습니다. 자격 파일을 만들지 않았습니다.",
});

export class OwnerSetupError extends Error {
  constructor(code) { super(messages[code] ?? messages.WRITE_FAILED); this.code = code; }
}

export function safeFailure(error) {
  const code = error instanceof OwnerSetupError ? error.code
    : error?.code === "EEXIST" ? "ALREADY_EXISTS"
    : ["EACCES", "EPERM", "EROFS"].includes(error?.code) ? "ACCESS_DENIED"
    : ["ENOENT", "ENOTDIR", "EINVAL", "ENAMETOOLONG"].includes(error?.code) ? "OUTPUT_PARENT" : "WRITE_FAILED";
  return { ok: false, code, message: messages[code] ?? messages.WRITE_FAILED };
}

function outsideRepository(target, root) {
  const part = relative(root, target);
  if (!part.startsWith(`..${sep}`) && !isAbsolute(part)) throw new OwnerSetupError("REPO_PATH");
}

export async function prepareDestination(output) {
  if (typeof output !== "string" || !isAbsolute(output)) throw new OwnerSetupError("OUTPUT_REQUIRED");
  const absolute = resolve(output);
  const root = await realpath(repo);
  outsideRepository(absolute, resolve(repo));
  // Check an existing ancestor before mkdir, then realpath again after it.
  let ancestor = dirname(absolute);
  let actualAncestor;
  while (!actualAncestor) {
    try { actualAncestor = await realpath(ancestor); }
    catch (error) {
      if (error.code !== "ENOENT" || dirname(ancestor) === ancestor) throw error;
      ancestor = dirname(ancestor);
    }
  }
  outsideRepository(resolve(actualAncestor, relative(ancestor, absolute)), root);
  await mkdir(dirname(absolute), { recursive: true, mode: 0o700 });
  const target = join(await realpath(dirname(absolute)), basename(absolute));
  outsideRepository(target, root);
  try { await stat(target); throw new OwnerSetupError("ALREADY_EXISTS"); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  return target;
}

// A grant replacement only changes that principal's ACEs; other explicit ACEs
// can survive on hosted Windows. Install a new protected DACL, then verify the
// persisted ACL by SID before registerOwner writes any credential bytes.
export function setWindowsOwnerFileAcl(target) {
  if (process.platform !== "win32" || typeof target !== "string" || !isAbsolute(target) || !process.env.SystemRoot) throw new OwnerSetupError("ACL_FAILED");
  const script = `
$ErrorActionPreference = 'Stop'
try {
  $reader = [IO.StreamReader]::new([Console]::OpenStandardInput(), [Text.UTF8Encoding]::new($false))
  $path = ($reader.ReadToEnd() | ConvertFrom-Json).path
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
  if ($null -eq $sid) { throw 'No current user SID.' }
  $acl = [Security.AccessControl.FileSecurity]::new()
  $acl.SetAccessRuleProtection($true, $false)
  $acl.SetOwner($sid)
  $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid, [Security.AccessControl.FileSystemRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow)
  $acl.AddAccessRule($rule)
  [IO.File]::SetAccessControl($path, $acl)
  $stored = [IO.File]::GetAccessControl($path)
  $rules = @($stored.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
  if (-not $stored.AreAccessRulesProtected -or $rules.Count -ne 1) { throw 'Unexpected DACL shape.' }
  if (-not $stored.GetOwner([Security.Principal.SecurityIdentifier]).Equals($sid)) { throw 'Unexpected file owner.' }
  $actual = $rules[0]
  $actualSid = $actual.IdentityReference.Translate([Security.Principal.SecurityIdentifier])
  if (-not $actualSid.Equals($sid) -or $actual.IsInherited -or
      $actual.AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow -or
      $actual.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or
      $actual.InheritanceFlags -ne [Security.AccessControl.InheritanceFlags]::None -or
      $actual.PropagationFlags -ne [Security.AccessControl.PropagationFlags]::None) { throw 'Unexpected file permissions.' }
  exit 0
} catch { exit 1 }
`;
  try {
    const powershell = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    execFileSync(powershell, ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], {
      input: JSON.stringify({ path: target }), encoding: "utf8", stdio: ["pipe", "ignore", "ignore"], windowsHide: true, timeout: 15_000,
    });
  } catch { throw new OwnerSetupError("ACL_FAILED"); }
}

export async function registerOwner(output, input) {
  if (!input || typeof input.username !== "string" || !/^[A-Za-z0-9_.-]{3,64}$/.test(input.username.trim())) throw new OwnerSetupError("INVALID_ID");
  if (typeof input.password !== "string" || [...input.password].length < 10 || [...input.password].length > 32) throw new OwnerSetupError("PASSWORD_LENGTH");
  if (typeof input.confirmation !== "string") throw new OwnerSetupError("PASSWORD_MISMATCH");
  const first = Buffer.from(input.password);
  const second = Buffer.from(input.confirmation);
  const matches = first.length === second.length && timingSafeEqual(first, second);
  first.fill(0); second.fill(0);
  if (!matches) throw new OwnerSetupError("PASSWORD_MISMATCH");
  const target = await prepareDestination(output);
  const salt = randomBytes(32);
  let key;
  try { key = await new Promise((accept, reject) => scrypt(input.password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }, (error, derived) => error ? reject(error) : accept(derived))); }
  catch { throw new OwnerSetupError("CRYPTO_FAILED"); }
  let created = false;
  try {
    const handle = await open(target, "wx", 0o600);
    created = true;
    try {
      if (process.platform === "win32") {
        setWindowsOwnerFileAcl(target);
      }
      await handle.writeFile(`${JSON.stringify({ version: 1, username: input.username.trim(), passwordPolicy: { version: 1, minCodePoints: 10, maxCodePoints: 32 }, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: key.toString("hex") } })}\n`);
      await handle.sync();
    } finally { await handle.close(); }
    return { ok: true, code: "CREATED", message: messages.CREATED, path: target };
  } catch (error) {
    if (created) {
      try { await unlink(target); } catch { throw new OwnerSetupError("CLEANUP_FAILED"); }
    }
    throw error;
  } finally { key.fill(0); }
}
