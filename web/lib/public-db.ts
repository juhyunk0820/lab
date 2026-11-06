import "server-only";
import { readFile, stat } from "node:fs/promises";
import { Pool } from "pg";

let poolPromise: Promise<Pool> | undefined;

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
async function getPublicPool() {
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
  await pool.query("SELECT 1 FROM published.projects LIMIT 1");
}
