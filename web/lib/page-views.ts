import { catalogReadEnabled } from "./catalog-mode";
import { getPublicPool } from "./public-db-node";

const FLUSH_MS = 10_000;
// Pages are built into separate bundles; they share one set of counters.
const shared = globalThis as typeof globalThis & { [key: symbol]: { counts: Map<string, number>; timer: NodeJS.Timeout | null } | undefined };
const key = Symbol.for("lab.page-views");
const state = shared[key] ??= { counts: new Map(), timer: null };

async function flush() {
  state.timer = null;
  const batch = Object.fromEntries(state.counts);
  state.counts.clear();
  try {
    const client = await (await getPublicPool()).connect();
    let failed = true;
    try {
      await client.query("BEGIN READ WRITE");
      await client.query("SELECT published.count_views($1)", [batch]);
      await client.query("COMMIT");
      failed = false;
    } finally { client.release(failed); }
  } catch {} // A lost count never affects a visitor.
}

/**
 * Counts one opened page. Only the public gateway sets the mark, and it does so for a page a person opened:
 * not for crawlers, prefetches, the signed-in owner or anyone using the local address.
 */
export function countView(path: string, mark: string | string[] | null | undefined) {
  if (mark !== "1" || !catalogReadEnabled() || (state.counts.size >= 250 && !state.counts.has(path))) return;
  state.counts.set(path, (state.counts.get(path) ?? 0) + 1);
  state.timer ??= setTimeout(() => void flush(), FLUSH_MS).unref();
}
