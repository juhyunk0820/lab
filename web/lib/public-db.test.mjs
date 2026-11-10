import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// All DB I/O is synthetic, including stat/readFile. No real file, pg socket,
// environment secret or process-wide production bypass is used.
const fixtureKey = Symbol.for("lab.test.public-db");
const fixture = globalThis[fixtureKey] = { fileReads: 0, pools: 0, queries: 0, badFile: false, mode: "ready", waiters: [], options: null };
const canary = "SYNTHETIC_DB_URL_ACCOUNT_SQL_ERROR_MUST_NOT_LEAVE";
fixture.Pool = class {
  constructor(options) { fixture.pools++; fixture.options = options; }
  on(name, listener) { assert.equal(name, "error"); fixture.onError = listener; }
  async query(sql) {
    fixture.queries++;
    assert.ok(sql === "SELECT 1 FROM published.projects LIMIT 1", "only the existing published read-only readiness query is used");
    if (fixture.mode === "error") throw new Error(canary);
    if (fixture.mode === "pending") await new Promise(resolve => fixture.waiters.push(resolve));
    return { rows: [] };
  }
};
fixture.stat = async () => { fixture.fileReads++; if (fixture.badFile) throw new Error(canary); return { isFile: () => true, size: 64 }; };
fixture.readFile = async () => { fixture.fileReads++; return "synthetic-only-db-password\n"; };
const key = 'Symbol.for("lab.test.public-db")';
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (["./public-db-node", "./catalog-mode"].includes(specifier)) return next(specifier + ".ts", context);
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    if (context.parentURL?.endsWith("/public-db-node.ts")) {
      if (specifier === "pg") return { url: `data:text/javascript,export const Pool=globalThis[${key}].Pool;`, shortCircuit: true };
      if (specifier === "node:fs/promises") return { url: `data:text/javascript,export const stat=globalThis[${key}].stat;export const readFile=globalThis[${key}].readFile;`, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { checkPublicDatabase, readPublicDatabaseReadiness, DATABASE_READINESS_TIMEOUT_MS } = await import("./public-db.ts");
hook.deregister();

test("public SQL readiness reuses bounded least-privilege checks without caching a success", async (t) => {
  const previous = Object.fromEntries(["LAB_DB_HOST", "LAB_DB_PUBLIC_PASSWORD_FILE"].map(key => [key, process.env[key]]));
  try {
    await t.test("missing configuration performs no file or database I/O", async () => {
      delete process.env.LAB_DB_HOST; delete process.env.LAB_DB_PUBLIC_PASSWORD_FILE;
      assert.deepEqual(await readPublicDatabaseReadiness(), { state: "not-configured", observedAt: null, reason: "configuration-missing" });
      process.env.LAB_DB_HOST = "synthetic-db.invalid";
      assert.equal((await readPublicDatabaseReadiness()).state, "not-configured");
      assert.equal(fixture.fileReads + fixture.pools + fixture.queries, 0);
    });
    process.env.LAB_DB_PUBLIC_PASSWORD_FILE = "/synthetic/never-read-from-disk";
    await t.test("secret/initialization errors are sanitized and retry the next request", async () => {
      fixture.badFile = true;
      const failed = await readPublicDatabaseReadiness();
      assert.equal(failed.state, "error"); assert.equal(failed.reason, "query-failed");
      assert.ok(Number.isFinite(Date.parse(failed.observedAt)));
      assert.ok(!JSON.stringify(failed).includes(canary));
      fixture.badFile = false;
      const result = await readPublicDatabaseReadiness();
      assert.equal(result.state, "ready"); assert.equal(result.reason, "query-succeeded");
      assert.equal(fixture.pools, 1); assert.equal(fixture.queries, 1);
    });
    await t.test("pool permissions, connection/query limits and an empty successful view remain ready", async () => {
      const options = fixture.options;
      assert.ok(options.user === "lab_public" && options.database === "lab" && options.max === 2 && options.options === "-c default_transaction_read_only=on");
      assert.ok(options.connectionTimeoutMillis === 1500 && options.query_timeout === 1500 && options.statement_timeout === 1200 && options.lock_timeout === 500);
      assert.doesNotThrow(() => fixture.onError(new Error(canary)));
      await checkPublicDatabase();
      const before = fixture.queries;
      assert.equal((await readPublicDatabaseReadiness()).state, "ready");
      assert.equal((await readPublicDatabaseReadiness()).state, "ready");
      assert.equal(fixture.queries, before + 2, "even immediately sequential awaits run fresh SQL");
      assert.equal(fixture.pools, 1, "only the bounded connection pool is reused");
    });
    await t.test("query errors replace earlier success and expose no raw cause", async () => {
      fixture.mode = "error";
      const result = await readPublicDatabaseReadiness();
      assert.deepEqual(Object.keys(result).sort(), ["observedAt", "reason", "state"]);
      assert.equal(result.state, "error"); assert.equal(result.reason, "query-failed");
      assert.ok(!JSON.stringify(result).includes(canary));
    });
    await t.test("concurrent callers share only one running SQL probe", async () => {
      fixture.mode = "pending";
      const before = fixture.queries;
      const calls = Array.from({ length: 20 }, () => readPublicDatabaseReadiness());
      assert.ok(calls.every(call => call === calls[0]));
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(fixture.queries, before + 1);
      fixture.waiters.shift()();
      const results = await Promise.all(calls);
      assert.ok(results.every(result => result.state === "ready"));
    });
    await t.test("overall timeout bounds response, late success stays failed, and a hung probe never fans out", { timeout: DATABASE_READINESS_TIMEOUT_MS + 4000 }, async () => {
      fixture.mode = "pending";
      const before = fixture.queries;
      const call = readPublicDatabaseReadiness();
      const result = await call;
      assert.equal(result.state, "error"); assert.equal(result.reason, "check-timeout");
      const repeated = Array.from({ length: 10 }, () => readPublicDatabaseReadiness());
      assert.ok(repeated.every(value => value === call));
      assert.equal(fixture.queries, before + 1);
      fixture.waiters.shift()();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal((await call).state, "error", "late resolution cannot rewrite a timeout as ready");
      fixture.mode = "ready";
      assert.equal((await readPublicDatabaseReadiness()).state, "ready");
      assert.equal(fixture.queries, before + 2, "a settled physical probe permits a new check");
    });
  } finally {
    for (const resolve of fixture.waiters.splice(0)) resolve();
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    delete globalThis[fixtureKey];
  }
});
