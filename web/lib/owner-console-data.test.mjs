import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";

const dbFixtureKey = Symbol.for("lab.test.owner-console-db");
const dbCanary = "SYNTHETIC_DB_CONNECTION_ACCOUNT_SQL_ERROR_PRIVATE";
const dbFixture = globalThis[dbFixtureKey] = { fileReads: 0, pools: 0, queries: 0, mode: "ready", waiters: [] };
dbFixture.Pool = class {
  constructor() { dbFixture.pools++; }
  on() {}
  async query(sql) {
    dbFixture.queries++;
    assert.ok(sql === "SELECT 1 FROM published.projects LIMIT 1", "reuse the existing readiness query only");
    if (dbFixture.mode === "error") throw new Error(dbCanary);
    if (dbFixture.mode === "pending") await new Promise(resolve => dbFixture.waiters.push(resolve));
    return { rows: [] };
  }
};
dbFixture.stat = async () => { dbFixture.fileReads++; return { isFile: () => true, size: 64 }; };
dbFixture.readFile = async () => { dbFixture.fileReads++; return "synthetic-db-password"; };
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    if (context.parentURL?.endsWith("/public-db-node.ts")) {
      const key = 'Symbol.for("lab.test.owner-console-db")';
      if (specifier === "pg") return { url: `data:text/javascript,export const Pool=globalThis[${key}].Pool;`, shortCircuit: true };
      if (specifier === "node:fs/promises") return { url: `data:text/javascript,export const stat=globalThis[${key}].stat;export const readFile=globalThis[${key}].readFile;`, shortCircuit: true };
    }
    try { return next(specifier, context); }
    catch (error) { if (specifier.startsWith(".") && error.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context); throw error; }
  },
});
const access = await import("./access.ts");
const { decodeOwnerLogSnapshot, readOwnerLogSnapshot } = await import("./access-logs.ts");
const { buildOwnerConsoleData, parseOwnerConsoleFilters, WEB_EVIDENCE_TTL_MS } = await import("./owner-console-core.ts");
const { readOwnerConsoleData } = await import("./owner-console-data.ts");
hook.deregister();

const now = Date.parse("2026-11-06T12:00:00.000Z");
const iso = value => new Date(value).toISOString();
const levels = { "web.ready": "INFO", "web.healthy": "INFO", "web.unhealthy": "ERROR", "web.died": "WARN", "web.stopped": "INFO", "web.started": "INFO", "web.restarted": "WARN" };
const row = (age, event = "web.ready", extra = {}) => ({ at: iso(now - age), event, level: levels[event], ...extra });
const raw = (events = [row(1000)], extra = {}) => JSON.stringify({ version: 1, project: "lab-prod", service: "web", collectedAt: iso(now), events, ...extra });
const filters = (query = "", clock = now) => parseOwnerConsoleFilters(new URL(`http://localhost/admin/logs${query}`), clock);
const build = (source = raw(), query = "", clock = now) => buildOwnerConsoleData(decodeOwnerLogSnapshot(source, clock), filters(query, clock), clock);
function queryError(status) { return error => error.status === status && /^[A-Z_]+$/.test(error.code); }

test("snapshot projection excludes arbitrary secret/text fields and enforces code/severity/source identity", () => {
  const canary = "SYNTHETIC_SECRET_MUST_NOT_LEAVE_SOURCE";
  const secret = raw([row(1000, "web.ready", { message: `<script>${canary}</script>`, authorization: canary, nested: { password: canary }, token: canary })], { privatePath: canary });
  assert.deepEqual(build(secret), build(raw()), "ignored raw fields must not even influence the revision");
  assert.ok(!JSON.stringify(build(secret)).includes(canary));
  for (const value of [raw([row(1000, "web.unhealthy", { level: "INFO" })]), raw([row(1000)], { project: "lab-dev" }), raw([row(1000)], { service: "db" }), raw([row(1000, "constructor")]), "null", "bad-json", "x".repeat(65537)]) {
    assert.equal(decodeOwnerLogSnapshot(value, now).state, "invalid");
  }
  const unsorted = Array.from({ length: 110 }, (_, index) => row(index * 1000)).reverse();
  const snapshot = decodeOwnerLogSnapshot(raw(unsorted), now);
  assert.equal(snapshot.events.length, 100); assert.equal(snapshot.truncated, true);
  assert.equal(snapshot.events[0].at, iso(now - 99_000)); assert.equal(snapshot.events.at(-1).at, iso(now));
  assert.equal(decodeOwnerLogSnapshot(raw([...unsorted, { at: "invalid", event: "web.ready", level: "INFO" }]), now).state, "invalid");
});

test("collection freshness is independent from empty/filter results and stale/invalid never become healthy", () => {
  assert.equal(decodeOwnerLogSnapshot(raw([], { collectedAt: iso(now - 300_000) }), now).state, "empty");
  assert.equal(decodeOwnerLogSnapshot(raw([], { collectedAt: iso(now - 300_001) }), now).state, "stale");
  assert.equal(build(raw([])).health.web.state, "unknown");
  assert.equal(build(raw([row(301_000)], { collectedAt: iso(now - 301_000) })).health.web.state, "unknown");
  assert.equal(build("invalid").health.web.state, "unknown");
  const filtered = build(raw(), "?level=ERROR");
  assert.equal(filtered.pagination.total, 0); assert.equal(filtered.collection.state, "fresh");
  assert.equal(filtered.health.web.state, "healthy", "overview health does not depend on the list filter");
  assert.equal(filtered.health.database.state, "unknown");
  assert.equal(filtered.health.database.source, "not-connected");
});

test("web health uses recent evidence, conservative timestamp ties and lifecycle transitions", () => {
  assert.equal(build(raw([row(WEB_EVIDENCE_TTL_MS)])).health.web.state, "healthy");
  assert.equal(build(raw([row(WEB_EVIDENCE_TTL_MS + 1)])).health.web.state, "unknown");
  assert.equal(build(raw([row(WEB_EVIDENCE_TTL_MS + 1)])).health.web.observedAt, iso(now - WEB_EVIDENCE_TTL_MS - 1), "historical evidence remains dated, never relabeled current");
  for (const event of ["web.died", "web.stopped", "web.unhealthy"]) {
    const dto = build(raw([row(1000), row(1000, event)]));
    assert.equal(dto.health.web.state, "unhealthy"); assert.equal(dto.health.web.event, event);
  }
  for (const event of ["web.started", "web.restarted"]) assert.equal(build(raw([row(2000), row(1000, event)])).health.web.state, "unknown");
  assert.equal(build(raw([row(2000, "web.unhealthy"), row(1000)])).health.web.state, "healthy");
  assert.equal(build(raw([row(-1000)])).health.web.state, "unknown", "future evidence cannot claim current health");
  assert.equal(build(raw([row(1000), row(-1000, "web.unhealthy")])).health.web.state, "unknown", "a clock-skewed later observation prevents an earlier positive from appearing current");
  assert.equal(decodeOwnerLogSnapshot(raw([], { collectedAt: iso(now + 60_001) }), now).state, "invalid");
  assert.equal(decodeOwnerLogSnapshot(raw([row(-60_001)]), now).state, "invalid");
});

test("database SQL readiness is independent from event collection and projects fixed safe fields", () => {
  const snapshot = { state: "disconnected", events: [] };
  for (const [state, reason, label] of [["ready", "query-succeeded", "정상"], ["error", "query-failed", "연결 확인 실패"], ["error", "check-timeout", "연결 확인 실패"], ["not-configured", "configuration-missing", "미설정"]]) {
    const observedAt = state === "not-configured" ? null : iso(now);
    const dto = buildOwnerConsoleData(snapshot, filters(), now, { state, reason, observedAt, password: dbCanary, connection: dbCanary, error: dbCanary });
    assert.equal(dto.collection.state, "disconnected"); assert.equal(dto.health.web.state, "unknown");
    assert.equal(dto.health.database.state, state); assert.equal(dto.health.database.label, label);
    assert.equal(dto.health.database.source, "public-role-query"); assert.equal(dto.health.database.target, "current-web");
    assert.equal(dto.health.database.observedAt, observedAt);
    assert.deepEqual(Object.keys(dto.health.database).sort(), ["description", "label", "observedAt", "reason", "source", "state", "target"]);
    assert.ok(!JSON.stringify(dto).includes(dbCanary));
  }
  const unchecked = buildOwnerConsoleData(snapshot, filters(), now).health.database;
  assert.equal(unchecked.state, "unknown"); assert.equal(unchecked.reason, "not-checked"); assert.equal(unchecked.label, "미확인"); assert.equal(unchecked.observedAt, null);
});

test("bounded environment/service/severity/time/event/plain-text selectors apply together", () => {
  const source = raw([row(1000), row(2000, "web.unhealthy"), row(900_001, "web.unhealthy"), row(3_600_001, "web.unhealthy")]);
  assert.equal(build(source).pagination.total, 2);
  const hour = build(source, "?range=1h&level=ERROR&service=web&environment=prod&event=web.unhealthy&q=상태%20검사");
  assert.equal(hour.events.length, 2); assert.ok(hour.events.every(event => event.event === "web.unhealthy"));
  assert.equal(build(source, "?q=.*").pagination.total, 0, "search is a literal string, not regex");
  assert.deepEqual(build(source, "?path=/private/file&host=untrusted"), build(source));
  assert.deepEqual(build(source).options.environments, ["prod"]); assert.deepEqual(build(source).options.services, ["web"]);
  for (const query of ["?environment=dev", "?environment=all", "?service=db", "?service=all", "?environment="]) assert.throws(() => filters(query), queryError(403));
  for (const query of ["?level=DEBUG", "?range=24h", "?event=unknown", "?page=0", "?page=6", "?page=2", "?q=" + "가".repeat(81), "?q=%0Asecret", "?level=INFO&level=ERROR", "?until=not-a-time", "?revision=../secret", "?unused=" + "x".repeat(2050)]) assert.throws(() => filters(query), queryError(400));
});

test("pagination is limited, keeps its query time and refuses changed snapshot revisions", () => {
  const source = raw(Array.from({ length: 100 }, (_, index) => row(index * 1000)));
  const first = build(source);
  assert.equal(first.events.length, 20); assert.equal(first.pagination.total, 100); assert.equal(first.pagination.totalPages, 5);
  const secondUrl = new URL(first.pagination.next, "http://localhost");
  const secondFilters = parseOwnerConsoleFilters(secondUrl, now + 240_000);
  assert.equal(secondFilters.until, iso(now));
  const second = buildOwnerConsoleData(decodeOwnerLogSnapshot(source, now), secondFilters, now + 240_000);
  assert.equal(second.events[0].at, iso(now - 20_000));
  assert.equal(second.pagination.page, 2); assert.ok(second.pagination.previous); assert.equal(second.events.length, 20);
  assert.throws(() => parseOwnerConsoleFilters(secondUrl, now + 300_001), queryError(400));
  const changed = decodeOwnerLogSnapshot(raw([row(1000)], { collectedAt: iso(now + 1000) }), now);
  assert.throws(() => buildOwnerConsoleData(changed, secondFilters, now), queryError(409));
  assert.throws(() => build(raw(), `?page=5&until=${encodeURIComponent(iso(now))}&revision=${first.pagination.revision}`), queryError(409));
  const invalid = build("malformed");
  assert.equal(invalid.pagination.revision, null); assert.equal(invalid.pagination.next, null);
  const small = build(raw());
  assert.throws(() => build(raw(), `?page=5&until=${encodeURIComponent(iso(now))}&revision=${small.pagination.revision}`), queryError(400));
});

test("real owner gate precedes filtering; only private scoped DTOs follow synthetic authentication", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "lab-owner-console-test-"));
  const credentialFile = join(directory, "synthetic-owner.json");
  const snapshotFile = join(directory, "synthetic-events.json");
  const previous = Object.fromEntries(["LAB_OWNER_CREDENTIALS_FILE", "LAB_OWNER_ORIGIN", "LAB_LOG_SNAPSHOT", "LAB_DB_HOST", "LAB_DB_PUBLIC_PASSWORD_FILE"].map(key => [key, process.env[key]]));
  const originalNow = Date.now;
  const store = globalThis[Symbol.for("lab.owner.auth.v1")];
  const origin = "http://127.0.0.1:19431";
  const username = "console-test-owner";
  const password = randomBytes(20).toString("base64url");
  const salt = randomBytes(32);
  const hash = scryptSync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
  const request = (query = "", cookie, method = "GET") => new Request(`${origin}/admin/logs${query}`, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), "X-Role": "owner" } });
  async function signIn() {
    const response = await access.loginOwner(new Request(`${origin}/login/submit`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ username, password, csrf: await access.createLoginFormToken() }) }));
    assert.equal(response.status, 303);
    return response.headers.get("Set-Cookie").split(";")[0];
  }
  async function waitForQuery(before) {
    for (let attempt = 0; attempt < 100 && dbFixture.queries === before; attempt++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(dbFixture.queries, before + 1, "one synthetic SQL probe starts");
  }
  try {
    process.env.LAB_DB_HOST = "synthetic-db.invalid";
    process.env.LAB_DB_PUBLIC_PASSWORD_FILE = "/synthetic/never-read-from-disk";
    delete process.env.LAB_OWNER_CREDENTIALS_FILE; delete process.env.LAB_OWNER_ORIGIN;
    process.env.LAB_LOG_SNAPSHOT = snapshotFile;
    const unconfigured = await readOwnerConsoleData(request("?environment=dev&level=x&level=y"));
    assert.equal(unconfigured.status, 503); assert.match(unconfigured.headers.get("Cache-Control"), /no-store/);
    assert.equal(dbFixture.fileReads + dbFixture.pools + dbFixture.queries, 0, "unconfigured owner never touches the DB");
    await writeFile(credentialFile, JSON.stringify({ version: 1, username, passwordPolicy: { version: 1, minCodePoints: 10, maxCodePoints: 32 }, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") } }), { mode: 0o600 });
    process.env.LAB_OWNER_CREDENTIALS_FILE = credentialFile; process.env.LAB_OWNER_ORIGIN = origin;
    let cookie = await signIn();
    const clock = Date.now();
    const event = { at: iso(clock), event: "web.ready", level: "INFO", password: "CANARY_SHOULD_BE_DROPPED" };
    await writeFile(snapshotFile, JSON.stringify({ version: 1, project: "lab-prod", service: "web", collectedAt: iso(clock), events: [event], privateAccount: "CANARY_SHOULD_BE_DROPPED" }));
    await t.test("anonymous, forged, viewer and duplicate claims cannot obtain DTO or filter details", async () => {
      for (const claim of [undefined, "lab_owner_session=forged", `lab_owner_session=${randomBytes(32).toString("base64url")}`, `${cookie}; ${cookie}`]) {
        const response = await readOwnerConsoleData(request("?environment=dev", claim));
        assert.equal(response.status, 401); assert.match(response.headers.get("Cache-Control"), /no-store/);
        assert.ok(!(await response.text()).includes("CANARY"));
      }
      assert.equal(dbFixture.fileReads + dbFixture.pools + dbFixture.queries, 0, "forged/anonymous owner claims cannot trigger DB I/O");
    });
    await t.test("owner receives only bounded classified data; responses retain private errors and HEAD semantics", async () => {
      const dto = await readOwnerConsoleData(request("", cookie));
      assert.equal(dto.version, 1); assert.equal(dto.scope.project, "lab-prod"); assert.equal(dto.events.length, 1);
      assert.equal(dto.health.web.state, "healthy"); assert.equal(dto.health.database.state, "ready");
      const text = JSON.stringify(dto);
      for (const value of ["CANARY", username, password, cookie.split("=")[1], credentialFile, snapshotFile]) assert.ok(!text.includes(value));
      const before = dbFixture.queries;
      const badScope = await readOwnerConsoleData(request("?service=db", cookie, "HEAD"));
      assert.equal(badScope.status, 403); assert.equal(await badScope.text(), ""); assert.match(badScope.headers.get("Cache-Control"), /private, no-store/);
      const badQuery = await readOwnerConsoleData(request("?range=24h", cookie));
      assert.equal(badQuery.status, 400); assert.match(badQuery.headers.get("Cache-Control"), /no-store/);
      const stalePage = await readOwnerConsoleData(request(`?page=2&until=${encodeURIComponent(iso(clock))}&revision=${"0".repeat(64)}`, cookie));
      assert.equal(stalePage.status, 409);
      assert.equal(dbFixture.queries, before, "invalid scope, filter and snapshot page are rejected before DB I/O");
    });
    await t.test("DB missing/error states preserve the console and never reuse a cached healthy result", async () => {
      const before = dbFixture.queries;
      delete process.env.LAB_DB_HOST; delete process.env.LAB_DB_PUBLIC_PASSWORD_FILE;
      const missing = await readOwnerConsoleData(request("", cookie));
      assert.equal(missing.health.database.state, "not-configured"); assert.equal(missing.health.database.observedAt, null);
      assert.equal(missing.events.length, 1); assert.equal(dbFixture.queries, before);
      process.env.LAB_DB_HOST = "synthetic-db.invalid"; process.env.LAB_DB_PUBLIC_PASSWORD_FILE = "/synthetic/never-read-from-disk";
      dbFixture.mode = "error";
      const failed = await readOwnerConsoleData(request("", cookie));
      assert.equal(failed.health.database.state, "error"); assert.equal(failed.health.database.reason, "query-failed");
      assert.equal(failed.health.web.state, "healthy"); assert.equal(failed.events.length, 1);
      assert.ok(!JSON.stringify(failed).includes(dbCanary));
      dbFixture.mode = "ready";
      assert.equal((await readOwnerConsoleData(request("", cookie))).health.database.state, "ready");
      assert.equal(dbFixture.queries, before + 2);
    });
    await t.test("concurrent owner reads share a running SQL probe and refresh after completion", async () => {
      dbFixture.mode = "pending";
      const before = dbFixture.queries;
      const requests = Array.from({ length: 12 }, () => readOwnerConsoleData(request("", cookie)));
      await waitForQuery(before);
      await new Promise(resolve => setTimeout(resolve, 40));
      assert.equal(dbFixture.queries, before + 1);
      dbFixture.waiters.shift()();
      const results = await Promise.all(requests);
      assert.ok(results.every(result => result.health.database.state === "ready"));
      dbFixture.mode = "ready";
      await readOwnerConsoleData(request("", cookie));
      assert.equal(dbFixture.queries, before + 2);
    });
    await t.test("a timed-out SQL probe returns a safe failed card while preserving owner log data", { timeout: 7000 }, async () => {
      dbFixture.mode = "pending";
      const before = dbFixture.queries;
      const pending = readOwnerConsoleData(request("", cookie));
      await waitForQuery(before);
      const dto = await pending;
      assert.equal(dto.health.database.state, "error"); assert.equal(dto.health.database.reason, "check-timeout");
      assert.equal(dto.events.length, 1); assert.equal(dto.health.web.state, "healthy");
      assert.ok(!JSON.stringify(dto).includes(dbCanary));
      dbFixture.waiters.shift()();
      await new Promise(resolve => setImmediate(resolve));
      dbFixture.mode = "ready";
    });
    await t.test("missing/malformed/foreign/large/invalid UTF-8 snapshot never presents a healthy observation", async () => {
      await rm(snapshotFile);
      const disconnected = await readOwnerConsoleData(request("", cookie));
      assert.equal(disconnected.collection.state, "disconnected"); assert.equal(disconnected.health.database.state, "ready");
      for (const content of ["bad-json", JSON.stringify({ version: 1, project: "lab-dev", service: "web", collectedAt: iso(clock), events: [event] }), "x".repeat(65537), Buffer.from([0xff, 0xfe])]) {
        await writeFile(snapshotFile, content);
        const dto = await readOwnerConsoleData(request("", cookie));
        assert.equal(dto.collection.state, "invalid"); assert.equal(dto.health.web.state, "unknown"); assert.equal(dto.events.length, 0);
      }
      process.env.LAB_LOG_SNAPSHOT = "relative.json";
      assert.equal((await readOwnerLogSnapshot(request("", cookie))).state, "invalid");
      process.env.LAB_LOG_SNAPSHOT = snapshotFile;
    });
    await t.test("revocation while a DB check is in flight denies the completed private DTO", async () => {
      dbFixture.mode = "pending";
      const before = dbFixture.queries;
      const pending = readOwnerConsoleData(request("", cookie));
      await waitForQuery(before);
      const session = await access.getOwnerSession(cookie);
      await access.logoutOwner(new Request(`${origin}/logout`, { method: "POST", headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: session.csrf }) }));
      dbFixture.waiters.shift()();
      const revoked = await pending;
      assert.equal(revoked.status, 401); assert.match(revoked.headers.get("Cache-Control"), /no-store/);
      dbFixture.mode = "ready";
      cookie = await signIn();
    });
    await t.test("idle expiration and logout revoke data access instead of returning a stale private DTO", async () => {
      Date.now = () => clock + 31 * 60_000;
      assert.equal((await readOwnerConsoleData(request("", cookie))).status, 401);
      Date.now = originalNow;
      cookie = await signIn();
      const session = await access.getOwnerSession(cookie);
      const logout = await access.logoutOwner(new Request(`${origin}/logout`, { method: "POST", headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: session.csrf }) }));
      assert.equal(logout.status, 303);
      assert.equal((await readOwnerConsoleData(request("", cookie))).status, 401);
    });
  } finally {
    for (const resolve of dbFixture.waiters.splice(0)) resolve();
    Date.now = originalNow;
    store.sessions.clear(); store.forms.clear(); store.attempts = [];
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    const cleanup = resolve(directory);
    assert.equal(dirname(cleanup), resolve(tmpdir())); assert.ok(basename(cleanup).startsWith("lab-owner-console-test-"));
    await rm(cleanup, { recursive: true, force: true });
  }
});
