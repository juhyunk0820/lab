import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

// Source routes + actual disposable Nginx; no standalone build is required.
if (process.argv.includes("--public-proxy")) {
  await import("./qa-public-owner.mjs");
  process.exit(0);
}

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
const child = spawn(process.execPath, [serverFile], { cwd: dirname(serverFile), env: { ...process.env, HOSTNAME: "127.0.0.1", PORT: String(port), NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", LAB_OWNER_CREDENTIALS_FILE: file, LAB_OWNER_ORIGIN: origin, LAB_LOG_SNAPSHOT: snapshot, LAB_KIS_REPORT_TOKEN_FILE: join(directory, "unconfigured-test-reader") }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
let startupOutput = "";
for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => { startupOutput = (startupOutput + data.toString()).slice(-4000); });
let checks = 0;
let privateUiScripts;
function check(condition, name) { assert.ok(condition, name); checks++; }
function checkTheme(response, html) {
  // Compatibility mode intentionally targets an older standalone build. It
  // verifies authentication only; the default QA still requires all theme checks.
  if (minimumPolicy) return;
  const scripts = [...html.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)];
  const styles = [...html.matchAll(/<style nonce="([^"]+)">/g)];
  const csp = response.headers.get("Content-Security-Policy") ?? "";
  check(scripts.length === 2 && styles.length === 1 && scripts.every((match) => match[1] === styles[0][1] && csp.includes(`script-src 'nonce-${match[1]}'`)) && csp.includes(`style-src 'nonce-${styles[0][1]}'`) && !csp.includes("unsafe-inline"), "two static UI scripts and style share the response nonce");
  check(html.includes('id="theme-toggle"') && html.includes("silver-a-theme") && html.includes('class="site-header"'), "public theme and header controls are present");
  check(!scripts.some((match) => /cookie|csrf|password|session|fetch\(|XMLHttpRequest|innerHTML/i.test(match[2])), "static theme and detail code has no private state or network/HTML injection access");
  const codes = scripts.map(match => match[2]);
  check(!privateUiScripts || codes.every((code, index) => code === privateUiScripts[index]), "private UI script content is identical across pages and snapshot states");
  privateUiScripts ??= codes;
}
const logRows = html => [...html.matchAll(/<li\b(?=[^>]*\bclass="[^"]*\blog-entry\b)[^>]*>([\s\S]*?)<\/details>/g)].map(match => match[1]);
const fetchLocal = (path, options = {}) => fetch(`${origin}${path}`, { redirect: "manual", signal: AbortSignal.timeout(10_000), ...options });
function checkHome(response, html, owner) {
  check(response.status === 200 && html.includes("최근 작업 기록"), "everyone reaches the same public home");
  if (minimumPolicy) check(html.includes('data-owner-home="true"') === owner, "legacy owner marker follows verified session");
  else checkAccountMenu(html, owner);
  check(response.headers.get("Cache-Control")?.includes("no-store") && !response.headers.get("Cache-Control")?.includes("s-maxage"), "home is never shared or prerender-cached");
}
function checkAccountMenu(html, owner) {
  const header = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i)?.[1] ?? "";
  const management = header.match(/<details\b[^>]*id="studio-management"[^>]*>([\s\S]*?)<\/details>/)?.[0] ?? "";
  const actions = header.match(/<div class="studio-actions">([\s\S]*?)<\/div>/)?.[1] ?? "";
  check(!actions.includes('href="/admin"') && !header.includes("관리자 화면"), "management is not a header shortcut or an account-home link");
  check(Boolean(management) === owner && !/\bopen(?:=|[\s>])/.test(management), "only the verified owner gets a collapsed management group");
  if (owner) {
    const links = [...management.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(links, ["/admin", "/admin/ai", "/admin/logs", "/admin/kis-reports"]);
    check(header.includes(`class="studio-account-id">${username}</span>`) && header.includes("오너") && (header.match(/action="\/logout"/g) ?? []).length === 1 && header.includes('name="csrf"'), "account footer shows verified identity and one CSRF logout form");
  } else check(header.includes('href="/login"') && !header.includes(username) && !header.includes('action="/logout"'), "anonymous account footer offers login without owner identity");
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
  if (!minimumPolicy) {
    const configuredLogin = await fetchLocal("/login");
    const configuredText = await configuredLogin.text();
    checkTheme(configuredLogin, configuredText);
    const fields = [...configuredText.matchAll(/<input\b[^>]*>/g)].map(match => match[0]).filter(input => /\bname="password"/.test(input));
    check(fields.length === 1 && /\btype="password"/.test(fields[0]) && /\bautocomplete="current-password"/.test(fields[0]), "configured login retains one native password field regardless of attribute order");
    const nativePattern = fields[0].match(/pattern="([^"]+)"/)?.[1];
    check(Boolean(nativePattern) && fields[0].includes('maxlength="64"'), "login allows the full 32 Unicode code points as UTF-16 input");
    const accepts = value => new RegExp(`^(?:${nativePattern})$`, "v").test(value);
    check(!accepts("😀".repeat(9)) && accepts("😀".repeat(10)) && accepts("😀".repeat(32)) && !accepts("😀".repeat(33)), "HTML enforces the Unicode 10–32 policy boundaries");
    check(configuredText.includes("오너 로그인") && configuredText.includes("로그인하면 오너 홈이 열립니다."), "owner login says that it opens the owner home");
  }
  check((await fetchLocal("/admin")).status === 401, "configured anonymous denied");
  check((await fetchLocal("/admin/logs", { headers: { "X-Role": "owner", Cookie: "lab_owner_session=forged" } })).status === 401, "forged identity denied");
  check((await signIn(password, "https://other.example")).status === 403, "cross-origin login denied");
  const wrong = await signIn("wrong-password");
  check(wrong.headers.get("Location") === "/login?error=invalid" && !wrong.headers.has("Set-Cookie"), "wrong password creates no session");
  const login = await signIn();
  const rawCookie = login.headers.get("Set-Cookie");
  // The older build that --minimum-policy targets still returned to the public home.
  const landing = minimumPolicy ? "/" : "/admin";
  check(login.status === 303 && login.headers.get("Location") === landing, "valid login opens the owner home");
  check(Boolean(rawCookie?.includes("HttpOnly") && rawCookie.includes("SameSite=Strict") && !rawCookie.includes("Secure")), "loopback cookie attributes");
  const cookie = rawCookie.split(";")[0];
  const home = await fetchLocal("/", { headers: { Cookie: cookie } });
  const homeText = await home.text();
  checkHome(home, homeText, true);
  check(!homeText.includes(password) && !homeText.includes(cookie.split("=")[1]) && !homeText.includes(hash.toString("hex")) && !homeText.includes(salt.toString("hex")), "account identity is projected without a password, session token, hash or salt");
  const [anonymousAgain, ownerAgain] = await Promise.all([fetchLocal("/"), fetchLocal("/", { headers: { Cookie: cookie } })]);
  checkHome(anonymousAgain, await anonymousAgain.text(), false);
  checkHome(ownerAgain, await ownerAgain.text(), true);
  const forgedHome = await fetchLocal("/?role=owner", { headers: { Cookie: "lab_owner_session=forged", "X-Role": "owner", Authorization: "Bearer forged" } });
  checkHome(forgedHome, await forgedHome.text(), false);
  const alreadySignedIn = await fetchLocal("/login", { headers: { Cookie: cookie } });
  check(alreadySignedIn.status === 303 && alreadySignedIn.headers.get("Location") === landing, "signed-in login URL also opens the owner home");
  const [anonymousFlight, ownerFlight] = await Promise.all([fetchLocal("/", { headers: { RSC: "1" }, redirect: "follow" }), fetchLocal("/", { headers: { RSC: "1", Cookie: cookie }, redirect: "follow" })]);
  const publicFlightText = await anonymousFlight.text();
  const ownerFlightText = await ownerFlight.text();
  check(publicFlightText.includes('"isOwner":false') && ownerFlightText.includes('"isOwner":true'), `Flight rendering does not mix owner state across requests (${anonymousFlight.status}/${ownerFlight.status})`);
  const admin = await fetchLocal("/admin", { headers: { Cookie: cookie } });
  const adminText = await admin.text();
  check(admin.status === 200 && (minimumPolicy ? adminText.includes("오너 로그인됨") : ["오너 홈", "오너 전용 기능", "웹 생존 상태", "DB 준비 상태", "상태 이벤트 수집", `<strong>${username}</strong> 계정으로 로그인했습니다`].every(text => adminText.includes(text))), "real session opens the owner home");
  checkTheme(admin, adminText);
  if (!minimumPolicy) {
    checkAccountMenu(adminText, true);
    check((await fetchLocal("/admin/kis-reports")).status === 401, "KIS reports require an owner session");
    const reports = await fetchLocal("/admin/kis-reports", { headers: { Cookie: cookie } });
    check(reports.status === 503 && (await reports.text()).includes("거래 서버의 보고서를 불러올 수 없습니다"), "owner can open the reports page and see a missing reader connection");
    const main = adminText.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? "";
    check(!main.includes('class="owner-nav"') && !main.includes('action="/logout"') && !main.includes(">홈으로</a>"), "admin content has no duplicate toolbar, home shortcut or logout");
    check(adminText.includes("DB 읽기 연결을 설정하지 않았습니다.") || adminText.includes("미설정"), "an isolated unconfigured DB is distinct from a failed live database");
    // The owner home: what answers only on this computer is linked here, and the summaries were read.
    check(adminText.includes('<a class="oh-card" href="/admin/kis-reports">') && adminText.includes('<a class="oh-card" href="/admin/ai">') && adminText.includes('id="owner-ai"') && adminText.includes('id="owner-site"') && !adminText.includes("요약을 지금 불러오지 못했습니다"), "owner home lists the owner pages with the usage and site summaries");
    check(!/\sstyle=/.test(main) && admin.headers.get("Content-Security-Policy")?.includes("font-src 'self'") && adminText.includes('<link rel="stylesheet" href="/fonts/pretendard/pretendard.css" nonce="'), "owner pages load the site font under the nonce policy and carry no style attribute");
    const fontCss = await fetchLocal("/fonts/pretendard/pretendard.css");
    check(fontCss.status === 200 && fontCss.headers.get("Content-Type")?.includes("text/css") && (await fontCss.text()).includes("/fonts/pretendard/PretendardVariable.subset."), "the font stylesheet the owner pages name is served");
    // AI usage: counts only. A question asked without GPT is counted and shows up at once.
    check((await fetchLocal("/admin/ai")).status === 401, "AI usage requires an owner session");
    const usageBefore = await (await fetchLocal("/admin/ai", { headers: { Cookie: cookie } })).text();
    check(usageBefore.includes("<h1 id=\"usage-title\">AI 사용량</h1>") && usageBefore.includes("<span>오늘</span><strong>0<small>개 질문") && usageBefore.includes("DB가 연결되지 않아 저장된 기록을 읽지 못했습니다.") && usageBefore.includes("청구서가 아닙니다"), "AI usage opens empty and says it has no saved record without a database");
    const question = "QA 전용 질문 문장입니다";
    const asked = await fetchLocal("/projects/lab-graph/ask", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ question, external: false }) });
    check(asked.status === 200, `the owner can ask the graph (${asked.status})`);
    const usageResponse = await fetchLocal("/admin/ai?period=today", { headers: { Cookie: cookie } });
    const usageText = await usageResponse.text();
    check(usageResponse.status === 200 && usageText.includes("<span>오늘</span><strong>1<small>개 질문") && /<li><span>GPT 꺼짐<\/span>[\s\S]*?<b>1개<\/b><\/li>/.test(usageText) && usageText.includes('<a href="/admin/ai?period=today#detail" aria-current="true">오늘</a>'), "the question is counted for today under how it ended");
    check(!usageText.includes(question) && !usageText.includes(cookie.split("=")[1]) && !/\sstyle=/.test(usageText.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? " style="), "the usage page holds counts only: no question text, no session value, no style attribute");
    checkTheme(usageResponse, usageText);
    checkAccountMenu(usageText, true);
    const otherPeriod = await (await fetchLocal("/admin/ai?period=__proto__", { headers: { Cookie: cookie } })).text();
    check(otherPeriod.includes('<a href="/admin/ai?period=month#detail" aria-current="true">이번 달</a>'), "an unknown period falls back to this month");
  }
  check(admin.headers.get("Cache-Control")?.includes("no-store") && admin.headers.get("Content-Security-Policy")?.includes("frame-ancestors 'none'"), "private no-store and frame boundary");
  const disconnectedResponse = await fetchLocal("/admin/logs", { headers: { Cookie: cookie } });
  const disconnectedText = await disconnectedResponse.text();
  check(disconnectedResponse.status === 200 && (minimumPolicy ? disconnectedText.includes("로그 수집 미연결") : disconnectedText.includes("수집 자료가 연결되지 않았습니다.") && logRows(disconnectedText).length === 0), "missing snapshot is explicitly disconnected and has no invented events");
  checkTheme(disconnectedResponse, disconnectedText);
  const clock = Date.now();
  const at = age => new Date(clock - age).toISOString();
  const fixture = { version: 1, project: "lab-prod", service: "web", collectedAt: at(0), events: [
    { at: at(1000), level: "INFO", event: "web.ready", secret: "qa-private-field" },
    { at: at(30_000), level: "INFO", event: "web.ready" },
    { at: at(50_000), level: "ERROR", event: "web.unhealthy" },
    { at: at(70_000), level: "WARN", event: "web.died" },
  ] };
  await writeFile(snapshot, JSON.stringify(fixture));
  const logResponse = await fetchLocal("/admin/logs?path=ignored", { headers: { Cookie: cookie } });
  const logs = await logResponse.text();
  checkTheme(logResponse, logs);
  const logMain = logs.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? "";
  check(logResponse.status === 200 && logs.includes("web.ready") && !logs.includes("qa-private-field") && !logs.includes(password) && !logMain.includes(username) && !logs.includes(directory), "allowlisted log data with identity confined to account UI");
  if (!minimumPolicy) {
    const entries = logRows(logs);
    check(entries.length === 3 && entries[0].includes("연속 정상 응답 2회") && entries[0].includes("웹 응답 정상") && entries[1].includes("오류 · ERROR") && entries[2].includes("주의 · WARN"), "recent events are newest first and consecutive ready events are counted");
    check(logs.includes("한국 시각 (KST)") && entries.every(entry => entry.includes('class="owner-inline-detail"') && entry.includes('data-owner-detail-open="')) && logs.includes('id="owner-event-dialog"'), "KST event details support native fallback and the accessible dialog");
    const filteredResponse = await fetchLocal("/admin/logs?level=ERROR&range=1h", { headers: { Cookie: cookie } });
    const filteredText = await filteredResponse.text();
    const filteredRows = logRows(filteredText);
    check(filteredResponse.status === 200 && filteredRows.length === 1 && filteredRows[0].includes("web.unhealthy") && !filteredRows[0].includes("web.ready") && filteredText.includes('value="ERROR" selected') && filteredText.includes('value="1h" selected'), "GET severity and time filters select actual events and retain the selection");
    checkTheme(filteredResponse, filteredText);
    check((await fetchLocal("/admin/logs?environment=dev", { headers: { Cookie: cookie } })).status === 403 && (await fetchLocal("/admin/logs?range=24h", { headers: { Cookie: cookie } })).status === 400, "unregistered scope and unsupported period are rejected");
    await writeFile(snapshot, JSON.stringify({ ...fixture, collectedAt: at(600_000), events: [{ at: at(610_000), level: "INFO", event: "web.ready" }] }));
    const staleResponse = await fetchLocal("/admin/logs", { headers: { Cookie: cookie } });
    const staleText = await staleResponse.text();
    check(staleResponse.status === 200 && staleText.includes("아래 이벤트는 과거 기록입니다.") && staleText.includes("현재 웹 상태는 알 수 없습니다.") && logRows(staleText).length === 1, "stale source retains historical events without claiming current health");
    checkTheme(staleResponse, staleText);
    await writeFile(snapshot, JSON.stringify({ ...fixture, project: "other-project", secret: "qa-invalid-source-field" }));
    const invalidResponse = await fetchLocal("/admin/logs", { headers: { Cookie: cookie } });
    const invalidText = await invalidResponse.text();
    check(invalidResponse.status === 200 && invalidText.includes("자료 검증에 실패했습니다.") && logRows(invalidText).length === 0 && !invalidText.includes("qa-invalid-source-field"), "invalid source displays no events or rejected raw fields");
    checkTheme(invalidResponse, invalidText);
  }
  check((await fetchLocal("/admin", { method: "POST", headers: { Cookie: cookie } })).status === 403, "operational writes unavailable");
  check((await fetchLocal("/logout")).status === 405, "GET cannot log out");
  const logoutCsrf = adminText.match(/name="csrf" value="([A-Za-z0-9_-]+)"/)?.[1];
  const logout = await fetchLocal("/logout", { method: "POST", headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: logoutCsrf }) });
  check(logout.status === 303 && logout.headers.get("Set-Cookie")?.includes("Max-Age=0"), "logout clears cookie");
  check(logout.headers.get("Location") === "/", "logout returns to the public home");
  check((await fetchLocal("/admin", { headers: { Cookie: cookie } })).status === 401, "logout revokes old server session");
  if (!minimumPolicy) {
    const expired = await fetchLocal("/admin/logs", { headers: { Cookie: cookie, Accept: "text/html" } });
    const expiredText = await expired.text();
    check(expired.status === 401 && expiredText.includes("다시 로그인해 주세요") && logRows(expiredText).length === 0 && !expiredText.includes('id="owner-event-dialog"') && !expiredText.includes('href="/admin"') && expired.headers.get("Cache-Control")?.includes("no-store"), "revoked HTML session replaces private events and admin links with login guidance");
    checkTheme(expired, expiredText);
  }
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
