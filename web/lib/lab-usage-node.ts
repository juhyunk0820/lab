import "server-only";
import { countCall, countQuestion, seoulDay, summarize, USAGE_ITEM, type CallKind, type Counts, type Outcome, type Spent, type UsageRow, type UsageSummary } from "./lab-usage";
import { getPublicPool } from "./public-db-node";

const FLUSH_MS = 10_000;
/** Days kept in memory for the case where the database cannot be read. */
const MEMORY_DAYS = 40;
type State = { pending: Counts; writing: Counts; timer: NodeJS.Timeout | null; since: Map<string, Counts>; startedAt: number; warned: boolean };
// Pages and routes are built into separate bundles; they share one set of counters.
const shared = globalThis as typeof globalThis & { [key: symbol]: State | undefined };
const key = Symbol.for("lab.ai-usage");
const state: State = shared[key] ??= { pending: {}, writing: {}, timer: null, since: new Map(), startedAt: Date.now(), warned: false };

const configured = () => Boolean(process.env.LAB_DB_HOST && process.env.LAB_DB_PUBLIC_PASSWORD_FILE);
const merge = (into: Counts, from: Counts) => { for (const [item, amount] of Object.entries(from)) into[item] = (into[item] ?? 0) + amount; };

async function flush() {
  state.timer = null;
  const batch = state.writing = state.pending;
  state.pending = {};
  try {
    const client = await (await getPublicPool()).connect();
    let failed = true;
    try {
      await client.query("BEGIN READ WRITE");
      await client.query("SELECT published.count_ai($1)", [batch]);
      await client.query("COMMIT");
      failed = false;
      state.warned = false;
    } finally { client.release(failed); }
  } catch {
    // Kept for the next try. The set of names is small and fixed, so this cannot grow without bound.
    merge(state.pending, batch);
    if (!state.warned) console.warn("Lab AI usage: could not be saved; kept in memory and tried again later");
    state.warned = true;
    schedule(6 * FLUSH_MS);
  } finally { state.writing = {}; }
}

function schedule(after = FLUSH_MS) {
  if (configured()) state.timer ??= setTimeout(() => void flush(), after).unref();
}

function record(change: (counts: Counts) => void) {
  const now: Counts = {};
  change(now);
  merge(state.pending, now);
  const today = seoulDay();
  if (!state.since.has(today)) state.since.set(today, {});
  merge(state.since.get(today)!, now);
  for (const day of [...state.since.keys()].sort().slice(0, -MEMORY_DAYS)) state.since.delete(day);
  schedule();
}

/** One provider call. `spent` is null when no usage came back; `ok` is false when the call did not give a result. */
export const noteCall = (kind: CallKind, spent: Spent | null, ok: boolean) => record(counts => countCall(counts, kind, spent, ok));
/** One question and how it ended. `ms` is given for questions that went to GPT. */
export const noteQuestion = (outcome: Outcome, ms?: number) => record(counts => countQuestion(counts, outcome, ms));

export type UsageReport = { summary: UsageSummary; source: "database" | "memory"; reason: "not-configured" | "unavailable" | null; since: string };

/**
 * Saved counters plus what has not been written yet. When the database cannot be read, only what this
 * process has counted since it started is shown, and the report says so.
 */
export async function readUsage(): Promise<UsageReport> {
  const today = seoulDay();
  const since = new Date(state.startedAt).toISOString();
  const memory = () => [...state.since].flatMap(([day, counts]) => Object.entries(counts).map(([item, amount]): UsageRow => ({ day, item, amount })));
  if (!configured()) return { summary: summarize(memory(), today), source: "memory", reason: "not-configured", since };
  try {
    const { rows } = await (await getPublicPool()).query<{ day: string; item: string; amount: string }>("SELECT day::text AS day, item, amount::text AS amount FROM published.ai_usage(400)");
    const saved = rows.flatMap(({ day, item, amount }): UsageRow[] => USAGE_ITEM.test(item) && Number.isSafeInteger(Number(amount)) ? [{ day, item, amount: Number(amount) }] : []);
    // Taken after the query: a batch committed while the query ran can be missing from one view, but is not counted twice.
    const waiting = [state.pending, state.writing].flatMap(counts => Object.entries(counts)).map(([item, amount]): UsageRow => ({ day: today, item, amount }));
    return { summary: summarize([...saved, ...waiting], today), source: "database", reason: null, since };
  } catch {
    return { summary: summarize(memory(), today), source: "memory", reason: "unavailable", since };
  }
}
