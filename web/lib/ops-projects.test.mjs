import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    if (specifier === "pg") return { url: "data:text/javascript,export const Pool = globalThis.opsTestPool;", shortCircuit: true };
    try { return next(specifier, context); }
    catch (error) {
      if (specifier.startsWith(".") && error.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});
const calls = [];
const rows = values => ({ rows: values });
const projectId = "a0a0a0a0-0000-4000-8000-000000000001";
const eventId = "b0b0b0b0-0000-4000-8000-000000000001";
const envId = "c0c0c0c0-0000-4000-8000-000000000001";
const serviceId = "d0d0d0d0-0000-4000-8000-000000000001";
const project = { id: projectId, key: "lab", name: "합성 Lab", description: "", state: "draft", revision: "1", archivedAt: null, portfolioRef: null };
let epoch = "0";
let eventAt;
let onRead;
globalThis.opsTestPool = class Pool {
  constructor(config) { this.role = config.options; }
  on() {}
  async connect() { return this; }
  release() {}
  async query(sql, values = []) {
    calls.push({ sql, values, role: this.role });
    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return rows([]);
    if (sql.includes("registration_command")) return rows([{ result: { ok: true } }]);
    if (sql.includes("AS allowed")) return rows([{ id: projectId, environmentId: envId, serviceId, allowed: values[3] === null }]);
    if (sql.includes("last_ingest_seq")) {
      if (onRead) await onRead();
      return rows([{ ...project, watermark: "9007199254740993", epoch }]);
    }
    if (sql.includes("FROM ops.environments")) return rows([{ id: envId, key: "dev", label: "개발", kind: "development" }]);
    if (sql.includes("FROM ops.services")) return rows([{ id: serviceId, environmentId: envId, key: "web", label: "웹", kind: "web" }]);
    if (sql.includes("LIMIT $11")) {
      const row = {
        id: eventId, service: "web", source: "probe", kind: "probe.result", code: "http.ready", eventAt,
        observedAt: eventAt, occurredAt: null, receivedAt: eventAt, generation: 2,
        payload: { checkKey: "ready", result: "fail", statusCode: 503, raw: "private-fixture" },
      };
      return rows(values[8] ? [] : [row, { ...row, id: envId }]);
    }
    if (sql.includes("FROM ops.sources")) return rows([]);
    throw new Error("Unexpected synthetic SQL");
  }
};

const access = await import("./access.ts");
const { GET, HEAD, POST } = await import("../app/admin/[...path]/route.ts");
const { decodeCursor, encodeCursor, projectQuery, parseRegistrationForm } = await import("./ops-project-contract.ts");
hook.deregister();

test("cursor preserves UTC microseconds and binds bigint watermark, scope, filters and expiry", () => {
  const now = Date.parse("2026-11-10T06:00:00.000Z");
  const query = projectQuery(new URLSearchParams({
    tab: "events", environment: "dev", from: "2026-11-09T06:00:00.000005Z", to: "2026-11-10T06:00:00.000005Z",
  }), now);
  const key = randomBytes(32);
  const anchor = { watermark: "9007199254740993", epoch: "0", at: "2026-11-09T23:00:00.123456Z", id: eventId, expiresAt: now + 100 };
  const signed = { ...query.filters, cursor: encodeCursor(key, projectId, query.filters, anchor) };
  assert.deepEqual(decodeCursor(key, projectId, signed, now), anchor);
  assert.throws(() => decodeCursor(key, projectId, { ...signed, service: "other" }, now), { status: 400 });
  assert.throws(() => decodeCursor(key, eventId, signed, now), { status: 400 });
  assert.throws(() => decodeCursor(key, projectId, signed, now + 100), { status: 409, code: "CURSOR_EXPIRED" });
  assert.throws(() => projectQuery(new URLSearchParams({
    tab: "events", environment: "dev", from: "2026-11-09T06:00:00.000004Z", to: "2026-11-10T06:00:00.000005Z",
  }), now), { status: 400 });
});

test("registration form validates immutable keys, field scope and concurrent revision input", () => {
  const edit = values => parseRegistrationForm(new URLSearchParams({ action: "edit", expectedRevision: "9007199254740993", ...values }), "lab");
  assert.deepEqual(edit({ environmentKey: " DEV ", serviceKey: "web", serviceLabel: "웹" }), {
    action: "edit", expectedRevision: "9007199254740993", environmentKey: "dev", serviceKey: "web", serviceLabel: "웹",
  });
  for (const values of [{ actorId: "fake", name: "name" }, { projectId, name: "name" }, { serviceKey: "web", serviceLabel: "웹" },
    { environmentKey: "a--b", environmentLabel: "환경" }, { expectedRevision: "9223372036854775808", name: "name" }]) {
    assert.throws(() => edit(values), { status: 400 });
  }
});

test("direct requests authorize before DB, bind edits to session identity, and reject stale page epochs", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lab-ops-web-test-"));
  const origin = "http://127.0.0.1:13181";
  const host = new URL(origin).host;
  const password = randomBytes(18).toString("base64url");
  const salt = randomBytes(32);
  const hash = scryptSync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
  const username = "ops-fixture-owner";
  const env = {
    LAB_OWNER_CREDENTIALS_FILE: join(directory, "owner"), LAB_OWNER_ORIGIN: `https://public.example,${origin}`, LAB_OPS_ORIGIN: origin,
    LAB_OPS_READER_DB_URL_FILE: join(directory, "reader"), LAB_OPS_REGISTRAR_DB_URL_FILE: join(directory, "registrar"),
    LAB_OPS_CURSOR_KEY_FILE: join(directory, "key"), LAB_OPS_ENABLED: "0",
  };
  const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  const pathname = "/admin/projects/lab";
  const request = (path, options = {}) => new Request(origin + path, {
    ...options, headers: { Host: host, Accept: "application/json", ...options.headers },
  });
  const csrfForm = { action: "edit", name: "새 이름", expectedRevision: "1" };
  try {
    await Promise.all([
      writeFile(env.LAB_OWNER_CREDENTIALS_FILE, JSON.stringify({
        version: 1, username, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") },
      })),
      writeFile(env.LAB_OPS_READER_DB_URL_FILE, "postgresql://fixture_reader:fake@127.0.0.1:15432/lab_test"),
      writeFile(env.LAB_OPS_REGISTRAR_DB_URL_FILE, "postgresql://fixture_registrar:fake@127.0.0.1:15432/lab_test"),
      writeFile(env.LAB_OPS_CURSOR_KEY_FILE, randomBytes(32).toString("hex")),
    ]);
    assert.equal((await GET(request(pathname))).status, 404);
    process.env.LAB_OPS_ENABLED = "1";
    assert.equal((await GET(request(pathname, { headers: { "X-Role": "owner" } }))).status, 401);
    const login = await access.loginOwner(request("/login/submit", {
      method: "POST", headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username, password, csrf: await access.createLoginFormToken() }),
    }));
    assert.equal(login.status, 303);
    const cookie = login.headers.get("Set-Cookie").split(";")[0];
    const csrf = (await access.getOwnerSession(cookie)).csrf;
    const owner = (path, headers = {}) => request(path, { headers: { Cookie: cookie, ...headers } });
    const post = (fields, headers = {}) => POST(request(pathname, {
      method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/x-www-form-urlencoded", ...headers },
      body: new URLSearchParams(fields),
    }));
    assert.equal((await GET(owner(pathname, { Host: "public.example", "X-Forwarded-Host": host }))).status, 403);
    assert.equal((await GET(owner(pathname, { "X-Forwarded-Host": "public.example" }))).status, 403);
    assert.equal((await post({ ...csrfForm, csrf }, { Origin: "https://public.example" })).status, 403);
    assert.equal((await post({ ...csrfForm, csrf: "A".repeat(43) })).status, 403);
    assert.equal((await post({ ...csrfForm, csrf, actorId: "fake" })).status, 400);
    assert.equal((await GET(owner(pathname + "?tab=events&service=web"))).status, 400);
    assert.equal(calls.length, 0);

    const foreign = await post({ csrf, expectedRevision: "1", action: "activate", bindingId: eventId });
    assert.equal(foreign.status, 404);
    assert.ok(calls.every(call => !call.sql.includes("registration_command")));
    const saved = await post({ ...csrfForm, csrf, description: "😀".repeat(2000) });
    assert.equal(saved.status, 303);
    assert.equal(saved.headers.get("Location"), pathname + "?tab=settings");
    const command = calls.find(call => call.sql.includes("registration_command"));
    assert.match(command.role, /role=lab_ops_registrar/);
    assert.deepEqual(JSON.parse(command.values[0]), {
      action: "edit", expectedRevision: "1", name: "새 이름", description: "😀".repeat(2000), projectId, actorId: username,
    });

    eventAt = new Date(Date.now() - 1000).toISOString().replace(/Z$/, "456Z");
    const params = new URLSearchParams({ tab: "events", environment: "dev", service: "web", limit: "1" });
    const response = await GET(owner(`${pathname}?${params}`));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("Cache-Control"), /private.*no-store/);
    const first = await response.json();
    assert.equal(first.events[0].eventAt, eventAt);
    assert.equal(first.events[0].timeSource, "observed");
    assert.deepEqual(first.events[0].payload, { checkKey: "ready", result: "fail", statusCode: 503 });
    assert.equal(first.page.watermark, "9007199254740993");
    params.set("from", first.page.from);
    params.set("to", first.page.to);
    params.set("cursor", first.page.nextCursor);
    assert.equal((await GET(owner(`${pathname}?${params}`))).status, 200);
    const query = calls.findLast(call => call.sql.includes("LIMIT $11"));
    assert.equal(query.values[8], eventAt);
    assert.equal(query.values[9], eventId);
    assert.ok(calls.some(call => call.sql === "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"));
    epoch = "1";
    const retained = await GET(owner(`${pathname}?${params}`));
    assert.equal(retained.status, 409);
    assert.equal((await retained.json()).code, "RETENTION_CHANGED");
    const head = await HEAD(request(pathname, { method: "HEAD", headers: { Cookie: cookie } }));
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");

    onRead = () => access.logoutOwner(request("/logout", {
      method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrf }),
    }));
    assert.equal((await GET(owner(pathname))).status, 401);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
