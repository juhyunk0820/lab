import { readFile, stat } from "node:fs/promises";
import { Pool } from "pg";
import { catalogReadEnabled } from "./catalog-mode";

let poolPromise: Promise<Pool> | undefined;

export const DATABASE_READINESS_TIMEOUT_MS = 3500;
export type PublicDatabaseReadiness = {
  state: "ready" | "error" | "not-configured";
  observedAt: string | null;
  reason: "query-succeeded" | "query-failed" | "check-timeout" | "configuration-missing";
};
let readinessInFlight: Promise<PublicDatabaseReadiness> | undefined;

async function createPublicPool() {
  const host = process.env.LAB_DB_HOST;
  const passwordFile = process.env.LAB_DB_PUBLIC_PASSWORD_FILE;
  if (!host || !passwordFile) throw new Error("Public database is not configured");

  const info = await stat(passwordFile);
  if (!info.isFile() || info.size < 1 || info.size > 1024) throw new Error("Invalid database secret file");
  const password = (await readFile(passwordFile, "utf8")).replace(/\r?\n$/, "");
  if (!password || password.includes("\0")) throw new Error("Invalid database secret");

  const pool = new Pool({
    host,
    port: 5432,
    database: "lab",
    user: "lab_public",
    password,
    max: 2,
    connectionTimeoutMillis: 1500,
    query_timeout: 1500,
    statement_timeout: 1200,
    lock_timeout: 500,
    idleTimeoutMillis: 10_000,
    maxLifetimeSeconds: 60,
    allowExitOnIdle: true,
    application_name: "lab-web-readiness",
    options: "-c default_transaction_read_only=on",
  });

  // Idle socket errors must not crash the app or print credential-bearing errors.
  pool.on("error", () => {});
  return pool;
}

/** A single bounded pool per process; retry initialization after missing config. */
export async function getPublicPool() {
  if (!poolPromise) {
    poolPromise = createPublicPool().catch((error: unknown) => {
      poolPromise = undefined;
      throw error;
    });
  }
  return poolPromise;
}

/** Query table access as the read-only role, even when no rows have been published. */
export async function checkPublicDatabase() {
  const pool = await getPublicPool();
  if (catalogReadEnabled()) {
    const { rows } = await pool.query<{ ready: boolean }>(`SELECT ready,
      (SELECT count(*) FROM (SELECT 1 FROM published.catalog_projects LIMIT 1) p) AS projects,
      (SELECT count(*) FROM (SELECT 1 FROM published.catalog_notes LIMIT 1) n) AS notes
      FROM published.catalog_ready`);
    if (rows[0]?.ready !== true) throw new Error("Catalog has not been seeded");
    return;
  }
  await pool.query("SELECT 1 FROM published.projects LIMIT 1");
}

/** Current web process's SQL readiness, never a Docker or whole-server health claim. */
export function readPublicDatabaseReadiness(): Promise<PublicDatabaseReadiness> {
  if (!process.env.LAB_DB_HOST || !process.env.LAB_DB_PUBLIC_PASSWORD_FILE) {
    return Promise.resolve({ state: "not-configured", observedAt: null, reason: "configuration-missing" });
  }
  if (readinessInFlight) return readinessInFlight;
  let resolveResult!: (value: PublicDatabaseReadiness) => void;
  const result = new Promise<PublicDatabaseReadiness>(resolve => { resolveResult = resolve; });
  readinessInFlight = result;
  const timer = setTimeout(() => {
    resolveResult({ state: "error", observedAt: new Date().toISOString(), reason: "check-timeout" });
    // Keep the physical probe single-flight until it settles. A late success
    // cannot replace this timeout or launch an unbounded set of hung probes.
  }, DATABASE_READINESS_TIMEOUT_MS);
  const finish = (state: "ready" | "error", reason: "query-succeeded" | "query-failed") => {
    clearTimeout(timer);
    // Clear BEFORE publishing the result: a subsequent awaited request must
    // run a new query, even in the same microtask turn. No success cache.
    if (readinessInFlight === result) readinessInFlight = undefined;
    resolveResult({ state, observedAt: new Date().toISOString(), reason });
  };
  void checkPublicDatabase().then(() => finish("ready", "query-succeeded"), () => finish("error", "query-failed"));
  return result;
}
