import { createInterface } from "node:readline/promises";
import { OwnerSetupError, prepareDestination, registerOwner, safeFailure } from "./owner-credentials.mjs";

function readPrivatePipe() {
  return new Promise((accept, reject) => {
    let data = "";
    let bytes = 0;
    const timer = setTimeout(() => finish(new OwnerSetupError("INPUT_TIMEOUT")), 10_000);
    function finish(error) {
      clearTimeout(timer);
      process.stdin.off("data", onData); process.stdin.off("end", onEnd); process.stdin.off("error", onError);
      process.stdin.pause();
      if (error) reject(error);
      // Windows PowerShell 5.1 prepends a byte order mark when its console input is UTF-8.
      else { try { accept(JSON.parse(data.replace(/^\uFEFF+/, ""))); } catch { reject(new OwnerSetupError("INVALID_INPUT")); } }
      data = "";
    }
    function onData(chunk) { bytes += Buffer.byteLength(chunk); if (bytes > 8192) finish(new OwnerSetupError("INPUT_TOO_LARGE")); else data += chunk; }
    function onEnd() { finish(); }
    function onError() { finish(new OwnerSetupError("INVALID_INPUT")); }
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", onData); process.stdin.once("end", onEnd); process.stdin.once("error", onError);
  });
}

function readMasked(prompt) {
  return new Promise((accept, reject) => {
    const characters = [];
    const previousRaw = process.stdin.isRaw;
    process.stdout.write(prompt);
    process.stdin.setRawMode(true); process.stdin.setEncoding("utf8"); process.stdin.resume();
    function finish(error) {
      process.stdin.off("data", onData); process.stdin.off("end", onEnd);
      process.stdin.setRawMode(Boolean(previousRaw)); process.stdin.pause();
      process.stdout.write("\n");
      if (error) reject(error); else accept(characters.join(""));
      characters.fill("");
    }
    function onEnd() { finish(new OwnerSetupError("CANCELLED")); }
    function onData(chunk) {
      if (chunk.startsWith("\u001b")) return;
      for (const character of chunk) {
        if (character === "\r" || character === "\n") { finish(); return; }
        if (character === "\u0003" || character === "\u0004") { finish(new OwnerSetupError("CANCELLED")); return; }
        if (character === "\u007f" || character === "\b") { if (characters.length) { characters.pop(); process.stdout.write("\b \b"); } }
        else if (character >= " " && characters.length < 4096) { characters.push(character); process.stdout.write("*"); }
      }
    }
    process.stdin.on("data", onData); process.stdin.once("end", onEnd);
  });
}

const pipeMode = process.argv[2] === "--stdin-json";
const output = process.argv[pipeMode ? 3 : 2];
try {
  let input;
  if (pipeMode) {
    if (process.stdin.isTTY) throw new OwnerSetupError("NON_INTERACTIVE");
    input = await readPrivatePipe();
  } else {
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new OwnerSetupError("NON_INTERACTIVE");
    await prepareDestination(output);
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    let username;
    try { username = (await terminal.question("오너 아이디 (영문·숫자·_.-, 3~64자): ")).trim(); }
    finally { terminal.close(); }
    if (!/^[A-Za-z0-9_.-]{3,64}$/.test(username)) throw new OwnerSetupError("INVALID_ID");
    process.stdout.write("비밀번호는 별표(*)로만 표시합니다. 입력 후 Enter를 누르세요. Ctrl+C로 취소할 수 있습니다.\n");
    const password = await readMasked("비밀번호 (유니코드 문자 기준 10~32자): ");
    const confirmation = await readMasked("비밀번호 다시 입력: ");
    input = { username, password, confirmation };
    process.stdout.write("입력이 완료됐습니다. 보안 해시와 파일 권한을 준비하고 있습니다…\n");
  }
  const result = await registerOwner(output, input);
  input = null;
  process.stdout.write(pipeMode ? `${JSON.stringify(result)}\n` : `${result.message}\n저장 위치: ${result.path}\n`);
} catch (error) {
  const result = safeFailure(error);
  if (pipeMode) process.stdout.write(`${JSON.stringify(result)}\n`);
  else process.stderr.write(`${result.message} (${result.code})\n`);
  process.exitCode = 1;
}
