import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";

// Only the Next build marker/resolution are adapted for native Node tests.
// Production code has no test switch, injected identity, or bypass credential.
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    try { return next(specifier, context); }
    catch (error) { if (specifier.startsWith(".") && error.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context); throw error; }
  },
});
const access = await import("./access.ts");
const root = await import("../app/admin/route.ts");
const nested = await import("../app/admin/[...path]/route.ts");
const login = await import("../app/login/route.ts");
const submit = await import("../app/login/submit/route.ts");
const logout = await import("../app/logout/route.ts");
const { readOwnerLogSnapshot } = await import("./access-logs.ts");
const { readOwnerConsoleData } = await import("./owner-console-data.ts");
hook.deregister();

test("single-owner credentials, server sessions, request boundaries and log scopes", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "lab-owner-test-"));
  const credentialFile = join(directory, "owner.json");
  const snapshotFile = join(directory, "events.json");
  const previous = { file: process.env.LAB_OWNER_CREDENTIALS_FILE, origin: process.env.LAB_OWNER_ORIGIN, log: process.env.LAB_LOG_SNAPSHOT };
  const realNow = Date.now;
  const state = globalThis[Symbol.for("lab.owner.auth.v1")];
  const origin = "http://127.0.0.1:13180";
  const username = "qa-owner";
  const password = randomBytes(24).toString("base64url");
  const salt = randomBytes(32);
  const hash = scryptSync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
  const credential = JSON.stringify({ version: 1, username, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") } });
  let cookie;
  const request = (path, cookieValue, method = "GET") => new Request(`${origin}${path}`, { method, headers: cookieValue ? { cookie: cookieValue } : {} });
  async function token() { return access.createLoginFormToken(); }
  async function signIn(value = password, extra = {}) {
    const form = new URLSearchParams({ username, password: value, csrf: await token() });
    return submit.POST(new Request(`${origin}/login/submit`, { method: "POST", headers: { Origin: process.env.LAB_OWNER_ORIGIN, "Content-Type": "application/x-www-form-urlencoded", ...extra }, body: form }));
  }
  try {
    delete process.env.LAB_OWNER_CREDENTIALS_FILE;
    delete process.env.LAB_OWNER_ORIGIN;
    delete process.env.LAB_LOG_SNAPSHOT;
    await t.test("unconfigured routes deny anonymous, forged and viewer claims for all methods", async () => {
      assert.equal(await access.getOwnerAuthState(), "not-configured");
      const page = await login.GET(request("/login"));
      assert.match(await page.text(), /오너 로그인 미설정/);
      for (const headers of [{}, { "X-Role": "owner", Authorization: "Bearer forged" }, { Cookie: 'lab_owner_session={"role":"owner"}' }, { "X-Role": "viewer", Cookie: "lab_owner_session=viewer" }]) {
        for (const path of ["/admin", "/admin/logs", "/admin/posts/private/preview", "/admin/projects/other/prod/db/logs"]) {
          for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
            const response = await (path === "/admin" ? root : nested)[method](new Request(`${origin}${path}?role=owner`, { method, headers }));
            assert.equal(response.status, 503);
            assert.match(response.headers.get("Cache-Control"), /no-store/);
            if (method === "HEAD") assert.equal(await response.text(), "");
          }
        }
      }
    });
    process.env.LAB_OWNER_CREDENTIALS_FILE = credentialFile;
    process.env.LAB_OWNER_ORIGIN = origin;
    await writeFile(credentialFile, credential, { mode: 0o600 });
    await t.test("untrusted HTTP origins and malformed credential files remain closed", async () => {
      process.env.LAB_OWNER_ORIGIN = "http://example.com";
      assert.equal(await access.getOwnerAuthState(), "not-configured");
      process.env.LAB_OWNER_ORIGIN = origin;
      await writeFile(credentialFile, "{}");
      assert.equal(await access.getOwnerAuthState(), "not-configured");
      await writeFile(credentialFile, credential);
    });
    await t.test("login requires exact Origin and one-time CSRF; wrong password gives no session", async () => {
      assert.equal((await signIn(password, { Origin: "https://other.example" })).status, 403);
      assert.equal((await signIn(password, { Origin: "" })).status, 403);
      const form = new URLSearchParams({ username, password, csrf: "forged" });
      assert.equal((await submit.POST(new Request(`${origin}/login/submit`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" }, body: form }))).status, 403);
      const wrong = await signIn("wrong-password");
      assert.equal(wrong.status, 303);
      assert.equal(wrong.headers.get("Location"), "/login?error=invalid");
      assert.ok(!wrong.headers.has("Set-Cookie"));
      const oneTimeForm = new URLSearchParams({ username, password, csrf: await token() });
      const withOneTimeToken = () => submit.POST(new Request(`${origin}/login/submit`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" }, body: oneTimeForm }));
      assert.equal((await withOneTimeToken()).status, 303);
      assert.equal((await withOneTimeToken()).status, 403);
      const staleInBrowser = await submit.POST(new Request(`${origin}/login/submit`, { method: "POST", headers: { Origin: origin, Accept: "text/html", "Content-Type": "application/x-www-form-urlencoded" }, body: oneTimeForm }));
      assert.equal(staleInBrowser.status, 403);
      assert.ok(!staleInBrowser.headers.has("Set-Cookie"));
      assert.match(staleInBrowser.headers.get("Content-Type"), /text\/html/);
      const stalePage = await staleInBrowser.text();
      assert.ok(stalePage.includes('href="/login">로그인 화면 새로 열기</a>') && !stalePage.includes(username) && !stalePage.includes(password));
      const response = await signIn();
      assert.equal(response.status, 303);
      assert.equal(response.headers.get("Location"), "/admin");
      const rawCookie = response.headers.get("Set-Cookie");
      assert.ok(rawCookie?.includes("HttpOnly") && rawCookie.includes("SameSite=Strict") && !rawCookie.includes("Domain="));
      cookie = rawCookie.split(";")[0];
      const earlierCookie = cookie;
      cookie = (await signIn(password, { Cookie: cookie })).headers.get("Set-Cookie").split(";")[0];
      assert.ok(cookie !== earlierCookie);
      assert.equal((await root.GET(request("/admin", earlierCookie))).status, 401);
      assert.equal((await root.GET(request("/admin", cookie))).status, 200);
      const loginAgain = await login.GET(request("/login", cookie));
      assert.equal(loginAgain.status, 303);
      assert.equal(loginAgain.headers.get("Location"), "/admin");
      const disconnected = await nested.GET(request("/admin/logs", cookie));
      const disconnectedHtml = await disconnected.text();
      assert.equal(disconnected.status, 200);
      assert.ok(disconnectedHtml.includes("수집 자료가 연결되지 않았습니다.") && !disconnectedHtml.includes('class="log-entry"'), "disconnected collection has a clear notice and no fabricated events");
      assert.match(disconnected.headers.get("Cache-Control"), /private, no-store/);
      assert.equal((await readOwnerConsoleData(request("/admin/logs", cookie))).collection.state, "disconnected");
      assert.equal((await root.POST(request("/admin", cookie, "POST"))).status, 403);
    });
    await t.test("forged, duplicate, unknown and non-owner server sessions are rejected", async () => {
      assert.equal((await root.GET(request("/admin", `lab_owner_session=${randomBytes(32).toString("base64url")}`))).status, 401);
      assert.equal((await root.GET(request("/admin", `${cookie}; ${cookie}`))).status, 401);
      const entry = await access.getOwnerSession(cookie);
      const owner = entry.owner;
      entry.owner = "other-account";
      assert.equal((await root.GET(request("/admin", cookie))).status, 401);
      entry.owner = owner;
      cookie = (await signIn()).headers.get("Set-Cookie").split(";")[0];
    });
    await t.test("logout validates CSRF and revokes the session on the server", async () => {
      const session = await access.getOwnerSession(cookie);
      const makeLogout = (csrf) => new Request(`${origin}/logout`, { method: "POST", headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf }) });
      assert.equal((await logout.POST(makeLogout("forged"))).status, 403);
      const crossOriginLogout = makeLogout(session.csrf);
      crossOriginLogout.headers.set("Origin", "https://other.example");
      assert.equal((await logout.POST(crossOriginLogout)).status, 403);
      const response = await logout.POST(makeLogout(session.csrf));
      assert.equal(response.status, 303);
      assert.equal(response.headers.get("Location"), "/");
      assert.ok(response.headers.get("Set-Cookie")?.includes("Max-Age=0"));
      assert.equal((await root.GET(request("/admin", cookie))).status, 401);
    });
    await t.test("server enforces idle and absolute expiry; credential rotation revokes old sessions", async () => {
      cookie = (await signIn()).headers.get("Set-Cookie").split(";")[0];
      const now = realNow();
      Date.now = () => now + 31 * 60_000;
      assert.equal((await root.GET(request("/admin", cookie))).status, 401);
      Date.now = realNow;
      cookie = (await signIn()).headers.get("Set-Cookie").split(";")[0];
      const session = await access.getOwnerSession(cookie);
      session.idleUntil = now + 10 * 60 * 60_000;
      Date.now = () => now + 9 * 60 * 60_000;
      assert.equal((await root.GET(request("/admin", cookie))).status, 401);
      Date.now = realNow;
      cookie = (await signIn()).headers.get("Set-Cookie").split(";")[0];
      await writeFile(credentialFile, `${credential}\n`);
      assert.equal((await root.GET(request("/admin", cookie))).status, 401);
      await writeFile(credentialFile, credential);
    });
    await t.test("five failed attempts lock login until the server window expires", async () => {
      for (let i = 0; i < 5; i++) await signIn("wrong-password");
      assert.equal((await signIn()).status, 429);
      const now = realNow();
      Date.now = () => now + 16 * 60_000;
      const response = await signIn();
      assert.equal(response.status, 303);
      cookie = response.headers.get("Set-Cookie").split(";")[0];
      Date.now = realNow;
    });
    await t.test("fixed log scope, output projection, freshness and 100-row bound", async () => {
      process.env.LAB_LOG_SNAPSHOT = snapshotFile;
      const valid = { version: 1, project: "lab-prod", service: "web", collectedAt: new Date().toISOString(), events: [{ at: new Date().toISOString(), level: "INFO", event: "web.ready", secret: "sample-must-be-dropped" }] };
      await writeFile(snapshotFile, JSON.stringify(valid));
      let snapshot = await readOwnerLogSnapshot(request("/admin/logs?path=other-file", cookie));
      assert.equal(snapshot.state, "fresh");
      assert.ok(!JSON.stringify(snapshot).includes("sample-must-be-dropped"));
      assert.deepEqual(Object.keys(snapshot.events[0]).sort(), ["at", "event", "level"], "snapshot projection retains only classified fields");
      const dto = await readOwnerConsoleData(request("/admin/logs", cookie));
      assert.deepEqual(Object.keys(dto.events[0]).sort(), ["at", "description", "event", "level", "source", "title"], "console adds only its fixed presentation fields");
      assert.equal(dto.events[0].source, "docker-state");
      assert.ok(!JSON.stringify(dto).includes("sample-must-be-dropped"));
      const base = Math.floor(realNow() / 1000) * 1000;
      const row = (seconds, event = "web.ready") => ({ at: new Date(base - (360 - seconds) * 1000).toISOString(), level: event === "web.died" ? "WARN" : "INFO", event });
      // All rows are within the default 15-minute query. Shift UTC explicitly to
      // test KST without sharing the production Intl formatter.
      const koreanTime = value => new Date(Date.parse(value) + 9 * 60 * 60_000).toISOString().slice(11, 19);
      await writeFile(snapshotFile, JSON.stringify({ ...valid, events: [
        row(0), row(30), row(60, "web.died"),
        row(90), row(120), row(300),
      ] }));
      const rendered = await (await nested.GET(request("/admin/logs", cookie))).text();
      const entries = [...rendered.matchAll(/<li\b(?=[^>]*\bclass="[^"]*\blog-entry\b)[^>]*>([\s\S]*?)<\/details>/g)].map((match) => match[1]);
      assert.equal(entries.length, 4);
      assert.ok(entries[0].includes(koreanTime(row(300).at)) && entries[0].includes("웹 응답 정상"));
      assert.ok(entries[1].includes("연속 정상 응답 2회") && entries[1].includes(koreanTime(row(90).at)) && entries[1].includes(koreanTime(row(120).at)));
      assert.ok(entries[2].includes("주의") && entries[2].includes("웹 프로세스 종료") && entries[2].includes("web.died"));
      assert.ok(entries[3].includes("연속 정상 응답 2회") && entries[3].includes(koreanTime(row(0).at)) && rendered.includes("한국 시각 (KST)"));
      assert.ok(entries.every(entry => entry.includes('class="owner-inline-detail"') && entry.includes('data-owner-detail-open="')), "each event retains native detail fallback and enhanced dialog entry");
      valid.events = Array.from({ length: 110 }, () => valid.events[0]);
      await writeFile(snapshotFile, JSON.stringify(valid));
      snapshot = await readOwnerLogSnapshot(request("/admin/logs", cookie));
      assert.equal(snapshot.events.length, 100);
      valid.project = "other-project";
      await writeFile(snapshotFile, JSON.stringify(valid));
      assert.equal((await readOwnerLogSnapshot(request("/admin/logs", cookie))).state, "invalid");
      valid.project = "lab-prod"; valid.events = [];
      await writeFile(snapshotFile, JSON.stringify(valid));
      assert.equal((await readOwnerLogSnapshot(request("/admin/logs", cookie))).state, "empty");
      valid.collectedAt = new Date(realNow() - 600_000).toISOString();
      await writeFile(snapshotFile, JSON.stringify(valid));
      assert.equal((await readOwnerLogSnapshot(request("/admin/logs", cookie))).state, "stale");
      await writeFile(snapshotFile, "malformed-json");
      assert.equal((await readOwnerLogSnapshot(request("/admin/logs", cookie))).state, "invalid");
      await writeFile(snapshotFile, "x".repeat(65537));
      assert.equal((await readOwnerLogSnapshot(request("/admin/logs", cookie))).state, "invalid");
      assert.equal((await readOwnerLogSnapshot(request("/admin/logs"))).status, 401);
    });
    await t.test("HTTPS origin issues Secure cookies and session tokens are absent from stored values", async () => {
      process.env.LAB_OWNER_ORIGIN = "https://lab.example.test";
      const response = await signIn();
      const header = response.headers.get("Set-Cookie");
      assert.ok(header?.includes("; Secure"));
      const raw = header.split(";")[0].split("=")[1];
      assert.ok(!JSON.stringify([...state.sessions]).includes(raw));
      assert.ok(!(await readFile(credentialFile, "utf8")).includes(password));
    });
  } finally {
    Date.now = realNow;
    state.sessions.clear(); state.forms.clear(); state.attempts = [];
    for (const [key, value] of Object.entries({ LAB_OWNER_CREDENTIALS_FILE: previous.file, LAB_OWNER_ORIGIN: previous.origin, LAB_LOG_SNAPSHOT: previous.log })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    const cleanup = resolve(directory);
    assert.ok(dirname(cleanup) === resolve(tmpdir()) && basename(cleanup).startsWith("lab-owner-test-"), "cleanup stays in its generated temporary directory");
    await rm(cleanup, { recursive: true, force: true });
  }
});
