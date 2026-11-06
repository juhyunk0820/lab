import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { execFileSync } from "node:child_process";
import { open, realpath, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

// Run manually in a private interactive terminal. No password or generated
// value is accepted in argv/environment, echoed, or printed to tool output.
const output = process.argv[2];
const repo = fileURLToPath(new URL("../../", import.meta.url));
const relativeTarget = output ? relative(repo, resolve(output)) : "";
if (!output || !isAbsolute(output) || (!relativeTarget.startsWith(`..${sep}`) && !isAbsolute(relativeTarget)) || !process.stdin.isTTY || !process.stdout.isTTY) {
  process.stderr.write("개인 대화형 터미널에서 실행하세요: node ops/owner/setup-owner.mjs <저장소 밖 절대 파일 경로>\n");
  process.exit(1);
}

let muted = false;
const terminal = new Writable({ write(chunk, _encoding, done) { if (!muted) process.stdout.write(chunk); done(); } });
const input = createInterface({ input: process.stdin, output: terminal, terminal: true });
let created = false;
try {
  const actualTarget = join(await realpath(dirname(output)), basename(output));
  const actualRelative = relative(await realpath(repo), actualTarget);
  if (!actualRelative.startsWith(`..${sep}`) && !isAbsolute(actualRelative)) throw new Error("저장소 안에는 자격 파일을 만들 수 없습니다.");
  const username = (await input.question("오너 아이디 (영문·숫자·_.-, 3~64자): ")).trim();
  if (!/^[A-Za-z0-9_.-]{3,64}$/.test(username)) throw new Error("아이디 형식을 확인하세요.");
  process.stdout.write("비밀번호 (15~128자, 입력 비표시): ");
  muted = true;
  const password = await input.question("");
  muted = false;
  process.stdout.write("\n비밀번호 다시 입력: ");
  muted = true;
  const repeat = await input.question("");
  muted = false;
  process.stdout.write("\n");
  if ([...password].length < 15 || password.length > 128 || Buffer.byteLength(password) > 512) throw new Error("비밀번호 길이를 확인하세요.");
  const first = Buffer.from(password);
  const second = Buffer.from(repeat);
  if (first.length !== second.length || !timingSafeEqual(first, second)) throw new Error("비밀번호가 일치하지 않습니다.");
  first.fill(0); second.fill(0);
  const salt = randomBytes(32);
  const key = await new Promise((accept, reject) => scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }, (error, derived) => error ? reject(error) : accept(derived)));
  const record = { version: 1, username, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: key.toString("hex") } };
  const handle = await open(output, "wx", 0o600);
  created = true;
  try {
    if (process.platform === "win32") {
      // Restrict the empty file BEFORE writing credential material.
      const identity = execFileSync("whoami.exe", ["/user", "/fo", "csv", "/nh"], { encoding: "utf8" });
      const sid = identity.match(/S-1-[0-9-]+/i)?.[0];
      if (!sid) throw new Error("파일 ACL을 설정하지 못했습니다.");
      execFileSync("icacls.exe", [output, "/inheritance:r", "/grant:r", `*${sid}:(F)`], { stdio: "ignore" });
    }
    await handle.writeFile(`${JSON.stringify(record)}\n`);
  } finally { await handle.close(); key.fill(0); }
  process.stdout.write("자격 파일을 저장했습니다. Compose secret으로 연결하고 실제 오너 로그인을 확인하세요.\n");
} catch (error) {
  muted = false;
  if (created) await unlink(output).catch(() => {});
  process.stderr.write(`${error.code === "EEXIST" ? "기존 파일을 덮어쓰지 않았습니다. 새 경로를 사용하세요." : "설치를 완료하지 못했습니다. 입력·경로·파일 권한을 확인하세요."}\n`);
  process.exitCode = 1;
} finally { input.close(); }
