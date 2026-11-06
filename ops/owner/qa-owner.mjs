import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

// Uses a freshly built standalone app, a separate loopback port, temporary
// credentials and process. No live server, real account, log source or database.
const repo = fileURLToPath(new URL("../../", import.meta.url));
const serverFile = resolve(repo, "web/.next/standalone/server.js");
await stat(serverFile).catch(() => { throw new Error("먼저 웹 담당의 standalone 빌드를 완료하세요."); });
const directory = await mkdtemp(join(tmpdir(), "lab-owner-http-"));
const file = join(directory, "owner.json");
const snapshot = join(directory, "events.json");
const listener = createServer();
await new Promise((accept, reject) => { listener.once("error", reject); listener.listen(0, "127.0.0.1", accept); });
const port = listener.address().port;
await new Promise((accept) => listener.close(accept));
const origin = `http://127.0.0.1:${port}`;
const minimumPolicy = process.argv.includes("--minimum-policy");
const password = minimumPolicy ? randomBytes(8).toString("base64url").slice(0, 10) : randomBytes(24).toString("base64url");
const username = "qa-owner";
const salt = randomBytes(32);
const hash = scryptSync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
const child = spawn(process.execPath, [serverFile], { cwd: dirname(serverFile), env: { ...process.env, HOSTNAME: "127.0.0.1", PORT: String(port), NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", LAB_OWNER_CREDENTIALS_FILE: file, LAB_OWNER_ORIGIN: origin, LAB_LOG_SNAPSHOT: snapshot }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
let startupOutput = "";
for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => { startupOutput = (startupOutput + data.toString()).slice(-4000); });
let checks = 0;
function check(condition, name) { assert.ok(condition, name); checks++; }
function checkTheme(response, html) {
  // Compatibility mode intentionally targets an older standalone build. It
  // verifies authentication only; the default QA still requires all theme checks.
  if (minimumPolicy) return;
  const scripts = [...html.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)];
  const csp = response.headers.get("Content-Security-Policy") ?? "";
  check(scripts.length === 2 && scripts.every((match) => csp.includes(`script-src 'nonce-${match[1]}'`)) && !csp.includes("unsafe-inline"), "theme scripts are nonce-restricted");
  check(html.includes('id="theme-toggle"') && html.includes("silver-a-theme") && html.includes('class="site-header"'), "public theme and header controls are present");
  check(!scripts.some((match) => /cookie|csrf|password|session|fetch\(/i.test(match[2])), "theme code does not access private state");
}
const fetchLocal = (path, options = {}) => fetch(`${origin}${path}`, { redirect: "manual", signal: AbortSignal.timeout(10_000), ...options });
function checkHome(response, html, owner) {
  check(response.status === 200 && html.includes("최근 작업 기록"), "everyone reaches the same public home");
  check(html.includes('data-owner-home="true"') === owner && html.includes('href="/admin"') === owner, owner ? "only verified owner sees admin navigation" : "anonymous or invalid session has no admin navigation");
  check(response.headers.get("Cache-Control")?.includes("no-store") && !response.headers.get("Cache-Control")?.includes("s-maxage"), "home is never shared or prerender-cached");
}
async function csrf() {
  const page = await fetchLocal("/login");
  return (await page.text()).match(/name="csrf" value="([A-Za-z0-9_-]+)"/)?.[1];
}
async function signIn(value = password, originHeader = origin) {
  return fetchLocal("/login/submit", { method: "POST", headers: { Origin: originHeader, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ username, password: value, csrf: await csrf() }) });
}
try {
  let ready = false;
  let probeResult = "not probed";
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) break;
    try { const status = (await fetchLocal("/login")).status; probeResult = `HTTP ${status}`; if (status === 200) { ready = true; break; } } catch (error) { probeResult = `${error.name}: ${error.cause?.code ?? error.message}`; }
    await delay(200);
  }
  if (!ready) throw new Error(`QA startup failed (${probeResult}): ${startupOutput.replaceAll(directory, "<QA_DIR>").replaceAll(password, "<redacted>").slice(-1600)}`);
  check(ready, "isolated standalone starts");
  check((await fetchLocal("/admin")).status === 503, "unconfigured default denial");
  const unconfiguredLogin = await fetchLocal("/login");
  const unconfiguredText = await unconfiguredLogin.text();
  check(unconfiguredText.includes("오너 로그인 미설정"), "unconfigured login notice");
  checkTheme(unconfiguredLogin, unconfiguredText);
  const unconfiguredHome = await fetchLocal("/");
  checkHome(unconfiguredHome, await unconfiguredHome.text(), false);
  await writeFile(file, JSON.stringify({ version: 1, username, passwordPolicy: { version: 1, minCodePoints: 10, maxCodePoints: 32 }, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") } }), { mode: 0o600 });
  check((await fetchLocal("/admin")).status === 401, "configured anonymous denied");
  check((await fetchLocal("/admin/logs", { headers: { "X-Role": "owner", Cookie: "lab_owner_session=forged" } })).status === 401, "forged identity denied");
  check((await signIn(password, "https://other.example")).status === 403, "cross-origin login denied");
  const wrong = await signIn("wrong-password");
  check(wrong.headers.get("Location") === "/login?error=invalid" && !wrong.headers.has("Set-Cookie"), "wrong password creates no session");
  const login = await signIn();
  const rawCookie = login.headers.get("Set-Cookie");
  check(login.status === 303 && login.headers.get("Location") === "/", "valid login redirects to common home");
  check(Boolean(rawCookie?.includes("HttpOnly") && rawCookie.includes("SameSite=Strict") && !rawCookie.includes("Secure")), "loopback cookie attributes");
  const cookie = rawCookie.split(";")[0];
  const home = await fetchLocal("/", { headers: { Cookie: cookie } });
  const homeText = await home.text();
  checkHome(home, homeText, true);
  check(!homeText.includes(password) && !homeText.includes(username) && !homeText.includes(cookie.split("=")[1]), "home serializes no owner identity, password or token");
  const [anonymousAgain, ownerAgain] = await Promise.all([fetchLocal("/"), fetchLocal("/", { headers: { Cookie: cookie } })]);
  checkHome(anonymousAgain, await anonymousAgain.text(), false);
  checkHome(ownerAgain, await ownerAgain.text(), true);
  const forgedHome = await fetchLocal("/?role=owner", { headers: { Cookie: "lab_owner_session=forged", "X-Role": "owner", Authorization: "Bearer forged" } });
  checkHome(forgedHome, await forgedHome.text(), false);
  const alreadySignedIn = await fetchLocal("/login", { headers: { Cookie: cookie } });
  check(alreadySignedIn.status === 303 && alreadySignedIn.headers.get("Location") === "/", "signed-in login URL also returns home");
  const [anonymousFlight, ownerFlight] = await Promise.all([fetchLocal("/", { headers: { RSC: "1" }, redirect: "follow" }), fetchLocal("/", { headers: { RSC: "1", Cookie: cookie }, redirect: "follow" })]);
  const publicFlightText = await anonymousFlight.text();
  const ownerFlightText = await ownerFlight.text();
  check(publicFlightText.includes('"isOwner":false') && ownerFlightText.includes('"isOwner":true'), `Flight rendering does not mix owner state across requests (${anonymousFlight.status}/${ownerFlight.status})`);
  const admin = await fetchLocal("/admin", { headers: { Cookie: cookie } });
  const adminText = await admin.text();
  check(admin.status === 200 && adminText.includes("오너 로그인됨"), "real session opens admin");
  checkTheme(admin, adminText);
  check(admin.headers.get("Cache-Control")?.includes("no-store") && admin.headers.get("Content-Security-Policy")?.includes("frame-ancestors 'none'"), "private no-store and frame boundary");
  check((await (await fetchLocal("/admin/logs", { headers: { Cookie: cookie } })).text()).includes("로그 수집 미연결"), "missing snapshot is disconnected");
  const now = new Date().toISOString();
  await writeFile(snapshot, JSON.stringify({ version: 1, project: "lab-prod", service: "web", collectedAt: now, events: [{ at: now, level: "INFO", event: "web.ready", secret: "qa-private-field" }] }));
  const logResponse = await fetchLocal("/admin/logs?path=ignored", { headers: { Cookie: cookie } });
  const logs = await logResponse.text();
  checkTheme(logResponse, logs);
  check(logs.includes("web.ready") && !logs.includes("qa-private-field") && !logs.includes(password), "allowlisted projected log data only");
  check((await fetchLocal("/admin", { method: "POST", headers: { Cookie: cookie } })).status === 403, "operational writes unavailable");
  check((await fetchLocal("/logout")).status === 405, "GET cannot log out");
  const logoutCsrf = adminText.match(/name="csrf" value="([A-Za-z0-9_-]+)"/)?.[1];
  const logout = await fetchLocal("/logout", { method: "POST", headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: logoutCsrf }) });
  check(logout.status === 303 && logout.headers.get("Set-Cookie")?.includes("Max-Age=0"), "logout clears cookie");
  check(logout.headers.get("Location") === "/", "logout returns to common home");
  check((await fetchLocal("/admin", { headers: { Cookie: cookie } })).status === 401, "logout revokes old server session");
  const loggedOutHome = await fetchLocal("/", { headers: { Cookie: cookie } });
  checkHome(loggedOutHome, await loggedOutHome.text(), false);
  for (let i = 0; i < 5; i++) await signIn("wrong-password");
  check((await signIn()).status === 429, "login attempts bounded");
  process.stdout.write(`${minimumPolicy ? "기존 standalone 10자·v1 메타데이터 호환(테마 검사 제외)" : "실제 Next standalone"} HTTP 검사 ${checks}개 통과. 임시 자격·스냅샷·프로세스 정리.\n`);
} finally {
  child.kill();
  if (child.exitCode === null) await Promise.race([new Promise((accept) => child.once("exit", accept)), delay(5000)]);
  const cleanup = resolve(directory);
  assert.ok(dirname(cleanup) === resolve(tmpdir()) && basename(cleanup).startsWith("lab-owner-http-"), "cleanup stays in its generated temporary directory");
  await rm(cleanup, { recursive: true, force: true });
}
