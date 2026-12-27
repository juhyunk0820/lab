import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    try { return next(specifier, context); }
    catch (error) { if (specifier.startsWith(".") && error.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context); throw error; }
  },
});
const { renderOwnerConsole } = await import("./owner-console-view.ts");
const { OWNER_CONSOLE_CONTROLS_SCRIPT } = await import("./owner-console-ui.ts");
const { buildOwnerConsoleData, parseOwnerConsoleFilters } = await import("./owner-console-core.ts");
const { ownerHtml } = await import("./access-html.ts");
const { adminRead } = await import("./access-admin.ts");
const access = await import("./access.ts");
const login = await import("../app/login/route.ts");
hook.deregister();

const now = Date.parse("2026-11-06T12:00:00.000Z");
const iso = age => new Date(now - age).toISOString();
const row = (age, event = "web.ready", level = "INFO") => ({ at: iso(age), event, level });
function data(snapshot = { state: "fresh", collectedAt: iso(0), events: [row(1000)] }, query = "", database) {
  return buildOwnerConsoleData(snapshot, parseOwnerConsoleFilters(new URL(`http://localhost/admin/logs${query}`), now), now, database);
}
const render = (value, page = "/admin/logs") => renderOwnerConsole(value, page);

test("console body drops the duplicate toolbar and keeps contextual log navigation", () => {
  for (const page of ["/admin", "/admin/logs"]) {
    const html = render(data(), page);
    assert.doesNotMatch(html, /class="owner-nav"|aria-label="관리 탐색"|action="\/logout"|name="csrf"/);
    assert.match(html, /class="owner-stack"/);
    if (page === "/admin") assert.match(html, /href="\/admin\/logs">서버 로그 보기/);
  }
});

test("nonce HTML needs a verified identity projection rather than an admin page name", async () => {
  for (const page of ["/admin", "/admin/logs"]) {
    const html = await ownerHtml("메뉴 권한 검사", "<p>조회 안내</p>", "GET", page).text();
    assert.ok(!html.includes('id="studio-management"'));
    assert.ok(!html.includes('action="/logout"'));
    assert.ok(html.includes('id="studio-login"'));
  }
});

test("overview separates recent web evidence, unchecked DB, and a single registered target", () => {
  const html = render(data(), "/admin");
  assert.match(html, /웹 생존 상태/); assert.match(html, /최근 정상 확인/);
  assert.match(html, /DB 준비 상태<\/span><strong>미확인/);
  assert.match(html, /현재 웹에 연결된 DB · 읽기 전용 조회 확인/);
  assert.match(html, /확인 시각 없음/);
  assert.match(html, /CPU·메모리·배포 이력<\/dt><dd>미연결/);
  assert.match(html, /1개 대상/); assert.match(html, /lab-prod · 운영 · web/);
  assert.doesNotMatch(html, /value="dev"|value="db"|value="api"|99\.9|%/);
  const unavailable = render(data({ state: "disconnected", events: [] }), "/admin");
  assert.match(unavailable, /현재 상태 알 수 없음/);
  assert.doesNotMatch(unavailable, /<strong>최근 정상 확인/);
});

test("DB card displays every readiness state independently of disconnected event collection", () => {
  for (const [state, reason, label, observedAt] of [
    ["ready", "query-succeeded", "정상", iso(1000)],
    ["error", "query-failed", "연결 확인 실패", iso(2000)],
    ["error", "check-timeout", "연결 확인 실패", iso(3000)],
    ["not-configured", "configuration-missing", "미설정", null],
  ]) {
    const value = data({ state: "disconnected", events: [] }, "", { state, reason, observedAt });
    const html = render(value, "/admin");
    const card = html.match(/<section class="owner-metric" aria-labelledby="db-status-title">[\s\S]*?<\/section>/)?.[0];
    assert.ok(card);
    assert.ok(card.includes(`<strong>${label}</strong>`));
    assert.ok(card.includes(value.health.database.description));
    assert.ok(card.includes("현재 웹에 연결된 DB"));
    assert.match(html, /수집 자료가 연결되지 않았습니다/);
    assert.match(html, /웹 생존 상태<\/span><strong>현재 상태 알 수 없음/);
    assert.doesNotMatch(card, /Lab 운영 웹|lab-prod|DB 자체 고장|DB 장애 확정/);
    if (observedAt) {
      assert.ok(card.includes(`datetime="${observedAt}"`));
      assert.match(card, /20:59:[0-9]{2}<\/time> KST/);
    } else {
      assert.match(card, /확인 시각 없음/);
      assert.ok(!card.includes("<time"));
    }
  }
});

test("stale data remains historical and empty results differ from unavailable collection", () => {
  const stale = render(data({ state: "stale", collectedAt: iso(360_000), events: [row(400_000, "web.died", "WARN")] }));
  assert.match(stale, /아래 이벤트는 과거 기록/); assert.match(stale, /웹 프로세스 종료/);
  assert.match(stale, /현재 웹 상태는 알 수 없습니다/);
  const empty = render(data({ state: "empty", collectedAt: iso(0), events: [] }));
  const disconnected = render(data({ state: "disconnected", events: [] }));
  const invalid = render(data({ state: "invalid", events: [] }));
  assert.match(empty, /조회 조건에 맞는 이벤트가 없습니다/);
  assert.match(disconnected, /표시할 수 있는 이벤트가 없습니다/);
  assert.match(invalid, /자료 검증에 실패/);
  assert.doesNotMatch(disconnected + invalid, /class="log-entry"/);
});

test("Korean KST events group normal responses and expose only fixed detail fields", () => {
  const html = render(data({ state: "fresh", collectedAt: iso(0), events: [
    { ...row(1000), message: "raw-event-canary", privatePath: "private-path-canary" },
    row(20_000), row(40_000, "web.died", "WARN"), row(60_000),
  ] }));
  assert.equal([...html.matchAll(/class="log-entry"/g)].length, 3);
  assert.match(html, /연속 정상 응답 2회/); assert.match(html, /20:59:59/);
  assert.match(html, /한국 시각 \(KST\)/); assert.match(html, /주의 · WARN/);
  assert.match(html, /<code>web\.died<\/code>/);
  assert.match(html, /<details class="owner-inline-detail">/);
  assert.match(html, /<dialog[^>]*aria-labelledby="owner-event-title"/);
  assert.doesNotMatch(html, /raw-event-canary|private-path-canary/);
});

test("GET filters retain bounded search, severity and pinned page links without invented scopes", async () => {
  const many = Array.from({ length: 25 }, (_, index) => row(index * 1000, "web.unhealthy", "ERROR"));
  const value = data({ state: "fresh", collectedAt: iso(0), events: many }, "?range=1h&level=ERROR");
  const html = render(value);
  assert.match(html, /method="get" action="\/admin\/logs"/);
  assert.match(html, /value="ERROR" selected/); assert.match(html, /value="1h" selected/);
  assert.match(html, /원본 이벤트 25개 · 1\/2페이지/);
  assert.match(html, /다음 페이지/); assert.match(html, /revision=[0-9a-f]{64}/);
  assert.doesNotMatch(html, /value="dev"|value="db"|value="24h"/);
  const attack = '<img src=x onerror="boom">';
  const escaped = render(data(undefined, `?q=${encodeURIComponent(attack)}`));
  assert.ok(!escaped.includes(attack)); assert.match(escaped, /&lt;img src=x onerror=&quot;boom&quot;&gt;/);
  const response = ownerHtml("테스트", escaped, "GET", "/admin/logs");
  const document = await response.text();
  const scripts = [...document.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)].map(match => match[1]);
  assert.equal(scripts.length, 2);
  for (const script of scripts) assert.doesNotMatch(script, /synthetic-form-token|boom|cookie|csrf|password|session|fetch\(|XMLHttpRequest|innerHTML/i);
});

function modalBrowser(supported = true) {
  const events = target => Object.assign(target, {
    handlers: new Map(),
    addEventListener(type, handler) { this.handlers.set(type, handler); },
    dispatch(type, event = {}) { this.handlers.get(type)?.({ target: this, ...event }); },
  });
  const fallback = { hidden: false };
  const source = { closest: () => fallback, cloneNode(deep) { assert.equal(deep, true); return { removeAttribute(name) { assert.equal(name, "id"); }, text: "escaped server detail" }; } };
  const button = { hidden: true, isConnected: true, getAttribute: () => "owner-detail-0", focus() { this.focused = true; }, closest: () => button };
  const content = { children: [], replaceChildren(...children) { this.children = children; } };
  const dialog = events({ open: false, getBoundingClientRect: () => ({ left: 10, right: 90, top: 10, bottom: 90 }), close() { this.open = false; this.dispatch("close"); } });
  if (supported) dialog.showModal = () => { dialog.open = true; };
  const document = events({
    querySelector: selector => selector === "#owner-event-dialog" ? dialog : content,
    querySelectorAll: () => [button], getElementById: id => id === "owner-detail-0" ? source : null,
  });
  runInNewContext(OWNER_CONSOLE_CONTROLS_SCRIPT, { document });
  return { dialog, document, content, button, fallback };
}

test("detail enhancement clones server DOM; native close clears it and returns focus", () => {
  const { dialog, document, content, button, fallback } = modalBrowser();
  assert.equal(button.hidden, false); assert.equal(fallback.hidden, true);
  document.dispatch("click", { target: button });
  assert.equal(dialog.open, true); assert.equal(content.children.length, 1);
  // Native Escape dispatches the same close event; the browser owns its focus trap.
  dialog.close();
  assert.equal(content.children.length, 0); assert.equal(button.focused, true);
  document.dispatch("click", { target: button });
  dialog.dispatch("click", { clientX: 0, clientY: 0 });
  assert.equal(dialog.open, false); assert.equal(content.children.length, 0);
});

test("unsupported dialog keeps accessible native details available", () => {
  const { button, fallback } = modalBrowser(false);
  assert.equal(button.hidden, true); assert.equal(fallback.hidden, false);
  assert.doesNotThrow(() => runInNewContext(OWNER_CONSOLE_CONTROLS_SCRIPT, { document: {} }));
});

test("synthetic owner flow retains home redirect, HTML expiry and JSON status boundaries", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lab-owner-ui-test-"));
  const previous = Object.fromEntries(["LAB_OWNER_CREDENTIALS_FILE", "LAB_OWNER_ORIGIN", "LAB_LOG_SNAPSHOT", "LAB_DB_HOST", "LAB_DB_PUBLIC_PASSWORD_FILE", "LAB_KIS_REPORT_TOKEN_FILE"].map(key => [key, process.env[key]]));
  const originalNow = Date.now;
  const originalFetch = globalThis.fetch;
  const origin = "http://127.0.0.1:19432";
  const password = randomBytes(20).toString("base64url");
  const salt = randomBytes(32);
  const hash = scryptSync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
  try {
    delete process.env.LAB_DB_HOST;
    delete process.env.LAB_DB_PUBLIC_PASSWORD_FILE;
    process.env.LAB_OWNER_CREDENTIALS_FILE = join(directory, "synthetic-owner.json");
    process.env.LAB_OWNER_ORIGIN = origin;
    process.env.LAB_LOG_SNAPSHOT = join(directory, "synthetic-events.json");
    await writeFile(process.env.LAB_OWNER_CREDENTIALS_FILE, JSON.stringify({ version: 1, username: "ui-test-owner", passwordPolicy: { version: 1, minCodePoints: 10, maxCodePoints: 32 }, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") } }), { mode: 0o600 });
    const clock = originalNow();
    await writeFile(process.env.LAB_LOG_SNAPSHOT, JSON.stringify({ version: 1, project: "lab-prod", service: "web", collectedAt: new Date(clock).toISOString(), events: [{ at: new Date(clock).toISOString(), event: "web.ready", level: "INFO" }] }));
    const failedLogin = await (await login.GET(new Request(`${origin}/login?error=invalid`))).text();
    assert.match(failedLogin, /role="alert" id="login-error"/);
    assert.match(failedLogin, /aria-invalid="true"/); assert.match(failedLogin, /10~32자/);
    const signedIn = await access.loginOwner(new Request(`${origin}/login/submit`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ username: "ui-test-owner", password, csrf: await access.createLoginFormToken() }) }));
    assert.equal(signedIn.status, 303); assert.equal(signedIn.headers.get("Location"), "/admin");
    let cookie = signedIn.headers.get("Set-Cookie").split(";")[0];
    const host = new URL(origin).host;
    // A real request always names its host; on the server's own address the menu lists the pages that answer only there.
    const request = (path, method = "GET", html = true, headers = { Host: host }) => new Request(`${origin}${path}`, { method, headers: { Cookie: cookie, ...headers, ...(html ? { Accept: "text/html" } : {}) } });
    assert.equal((await login.GET(request("/login"))).headers.get("Location"), "/admin");
    const current = await adminRead(request("/admin/logs"));
    const currentHtml = await current.text();
    assert.equal(current.status, 200); assert.match(currentHtml, /class="log-entry"/);
    assert.match(currentHtml, /class="studio-account-id">ui-test-owner/);
    assert.match(currentHtml, /class="studio-account-role">오너/);
    assert.match(currentHtml, /id="studio-management"/);
    assert.doesNotMatch(currentHtml, /class="owner-nav"|class="studio-owner-link"|id="studio-login"/);
    assert.equal([...currentHtml.matchAll(/action="\/logout"/g)].length, 1);
    const session = await access.getOwnerSession(cookie);
    const view = access.ownerMenuView(session);
    const reportPath = "/admin/kis-reports";
    const reportRequest = (headers = {}) => new Request(`${origin}${reportPath}`, { headers: { Cookie: cookie, Host: host, ...headers } });
    let fetchCount = 0;
    const token = randomBytes(32).toString("hex");
    process.env.LAB_KIS_REPORT_TOKEN_FILE = join(directory, "synthetic-reader-token");
    await writeFile(process.env.LAB_KIS_REPORT_TOKEN_FILE, token);
    let upstream = Response.json({ reports: [] });
    globalThis.fetch = async (url, options) => {
      fetchCount++;
      assert.equal(url, "http://host.docker.internal:18776/api/lab/reports");
      assert.equal(options.headers.Authorization, `Bearer ${token}`);
      assert.equal(options.redirect, "error");
      assert.equal(options.cache, "no-store");
      return upstream;
    };
    assert.equal((await adminRead(reportRequest({ Cookie: "" }))).status, 401);
    assert.equal((await adminRead(reportRequest({ Host: "public.example" }))).status, 404);
    assert.equal((await adminRead(reportRequest({ "X-Forwarded-Host": "public.example" }))).status, 404);
    assert.equal(fetchCount, 0);
    assert.ok(currentHtml.includes(`href="${reportPath}"`));
    const awayHtml = await (await adminRead(request("/admin/logs", "GET", true, { Host: "public.example" }))).text();
    assert.match(awayHtml, /id="studio-management"/);
    assert.ok(awayHtml.includes('href="/admin/ai"') && !awayHtml.includes(`href="${reportPath}"`), "through another address the menu leaves out the page that answers only on the server's computer");
    const emptyReports = await adminRead(reportRequest());
    assert.equal(emptyReports.status, 200);
    assert.match(await emptyReports.text(), /아직 발행된 보고서가 없습니다/);
    const report = { id: "fixture-report", kind: "market_brief", periodDate: "2026-12-02", scheduledFor: "2026-12-01T23:30:00.000Z", asOf: "2026-12-01T23:29:00.000Z", title: "시장 <브리핑>", body: "<script>private-content</script>\n다음 줄", sources: ["<source>"], analysisStatus: "pending" };
    upstream = Response.json({ reports: [report], snapshot: "whole-account-canary" });
    const reportResponse = await adminRead(reportRequest());
    assert.equal(reportResponse.status, 200);
    assert.match(reportResponse.headers.get("Cache-Control"), /private, no-store/);
    const renderedReports = await reportResponse.text();
    for (const fragment of ["시장 &lt;브리핑&gt;", "&lt;script&gt;private-content&lt;/script&gt;<br>다음 줄", "&lt;source&gt;", "08:29", "AI 해석 대기", "매매 결과", "포트폴리오 평가"]) assert.ok(renderedReports.includes(fragment), fragment);
    for (const secret of [token, "whole-account-canary", "host.docker.internal", "<script>private-content"]) assert.ok(!renderedReports.includes(secret));
    for (const failed of [new Response("", { status: 401 }), Response.json({ reports: [{ ...report, asOf: null }] })]) {
      upstream = failed;
      const unavailable = await adminRead(reportRequest());
      assert.equal(unavailable.status, 503);
      const failedHtml = await unavailable.text();
      assert.match(failedHtml, /거래 서버의 보고서를 불러올 수 없습니다/);
      assert.doesNotMatch(failedHtml, /아직 발행된 보고서가 없습니다/);
    }
    assert.deepEqual(Object.keys(view).sort(), ["csrf", "id"]);
    assert.equal(view.id, "ui-test-owner");
    assert.equal(view.csrf, session.csrf);
    assert.equal(access.ownerMenuView(null), null);
    assert.ok(!currentHtml.includes(session.fingerprint));
    const scripts = [...currentHtml.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)].map(match => match[1]);
    for (const script of scripts) {
      assert.ok(!script.includes(view.id) && !script.includes(view.csrf));
    }
    const badQuery = await adminRead(request("/admin/logs?environment=dev"));
    const badQueryHtml = await badQuery.text();
    assert.equal(badQuery.status, 403); assert.match(badQueryHtml, /조회 조건을 확인/);
    assert.match(badQueryHtml, /class="studio-account-id">ui-test-owner/);
    assert.match(badQueryHtml, /action="\/logout"/);
    const csrfFromMenu = currentHtml.match(/<form method="post" action="\/logout"><input type="hidden" name="csrf" value="([^"]+)"/)?.[1];
    assert.equal(csrfFromMenu, view.csrf);
    const logoutRequest = csrf => new Request(`${origin}/logout`, { method: "POST", headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf }) });
    assert.equal((await access.logoutOwner(logoutRequest("forged"))).status, 403);
    assert.ok(await access.getOwnerSession(cookie));
    let loggedOut;
    globalThis.fetch = async () => {
      loggedOut = await access.logoutOwner(logoutRequest(csrfFromMenu));
      return Response.json({ reports: [report] });
    };
    const revokedReports = await adminRead(reportRequest());
    assert.equal(revokedReports.status, 401);
    assert.doesNotMatch(await revokedReports.text(), /private-content/);
    assert.equal(loggedOut.status, 303);
    assert.equal(loggedOut.headers.get("Location"), "/");
    assert.equal(await access.getOwnerSession(cookie), null);
    const loggedOutHtml = await (await adminRead(request("/admin"))).text();
    assert.ok(!loggedOutHtml.includes('id="studio-management"'));
    assert.ok(!loggedOutHtml.includes('class="studio-account-id"'));
    const signedInAgain = await access.loginOwner(new Request(`${origin}/login/submit`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ username: "ui-test-owner", password, csrf: await access.createLoginFormToken() }) }));
    assert.equal(signedInAgain.status, 303);
    cookie = signedInAgain.headers.get("Set-Cookie").split(";")[0];
    Date.now = () => clock + 31 * 60_000;
    const expired = await adminRead(request("/admin/logs"));
    const expiredHtml = await expired.text();
    assert.equal(expired.status, 401); assert.match(expired.headers.get("Cache-Control"), /private, no-store/);
    assert.match(expired.headers.get("Content-Security-Policy"), /script-src 'nonce-/);
    assert.match(expiredHtml, /다시 로그인해 주세요/);
    assert.doesNotMatch(expiredHtml, /class="log-entry"|id="owner-event-dialog"|href="\/admin"/);
    assert.doesNotMatch(expiredHtml, /id="studio-management"|class="studio-account-id"|action="\/logout"/);
    const json = await adminRead(request("/admin/logs", "GET", false));
    assert.equal(json.status, 401); assert.equal((await json.json()).code, "OWNER_AUTH_REQUIRED");
    const head = await adminRead(request("/admin/logs", "HEAD"));
    assert.equal(head.status, 401); assert.equal(await head.text(), "");
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    const cleanup = resolve(directory);
    assert.equal(dirname(cleanup), resolve(tmpdir())); assert.ok(basename(cleanup).startsWith("lab-owner-ui-test-"));
    await rm(cleanup, { recursive: true, force: true });
  }
});
