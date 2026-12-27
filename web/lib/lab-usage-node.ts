import "server-only";
import { randomUUID } from "node:crypto";
import { countCall, countQuestion, seoulDay, summarize, UsageOutbox, USAGE_ITEM, type CallKind, type Counts, type Outcome, type Spent, type UsageBatch, type UsageRow, type UsageSummary } from "./lab-usage";
import { getPublicPool } from "./public-db-node";

const FLUSH_MS = 10_000;
/** Days kept in memory for the case where the database cannot be read. */
const MEMORY_DAYS = 40;
type State = { outbox: UsageOutbox; turn: Promise<void>; timer: NodeJS.Timeout | null; since: Map<string, Counts>; startedAt: number; warned: boolean };
// Pages and routes are built into separate bundles; they share one set of counters.
const shared = globalThis as typeof globalThis & { [key: symbol]: State | undefined };
const key = Symbol.for("lab.ai-usage");
const state: State = shared[key] ??= { outbox: new UsageOutbox(), turn: Promise.resolve(), timer: null, since: new Map(), startedAt: Date.now(), warned: false };

const configured = () => Boolean(process.env.LAB_DB_HOST && process.env.LAB_DB_PUBLIC_PASSWORD_FILE);

/** Writes and reads take turns, so a read never finds a batch half way between memory and the database. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = state.turn.then(work);
  state.turn = run.then(() => undefined, () => undefined);
  return run;
}

async function save(batch: UsageBatch) {
  const client = await (await getPublicPool()).connect();
  let failed = true;
  try {
    await client.query("BEGIN READ WRITE");
    await client.query("SELECT published.count_ai($1, $2::date, $3::uuid)", [batch.counts, batch.day, batch.id]);
    await client.query("COMMIT");
    failed = false;
  } finally { client.release(failed); }
}

async function flush() {
  state.timer = null;
  try {
    await state.outbox.drain(save, randomUUID);
    state.warned = false;
  } catch {
    // The outbox keeps the batch as it was. The names are few and fixed, so what waits cannot grow without bound.
    if (!state.warned) console.warn("Lab AI usage: could not be saved; kept in memory and tried again later");
    state.warned = true;
    schedule(6 * FLUSH_MS);
  }
}

function schedule(after = FLUSH_MS) {
  if (configured()) state.timer ??= setTimeout(() => void inTurn(flush), after).unref();
}

function record(change: (counts: Counts) => void) {
  const now: Counts = {};
  change(now);
  const today = seoulDay();
  const kept = state.since.get(today) ?? {};
  for (const [item, amount] of Object.entries(now)) kept[item] = (kept[item] ?? 0) + amount;
  state.since.set(today, kept);
  for (const day of [...state.since.keys()].sort().slice(0, -MEMORY_DAYS)) state.since.delete(day);
  // Without a database nothing is ever written, so nothing is queued.
  if (configured()) state.outbox.add(today, now);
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
    return await inTurn(async () => {
      const { rows } = await (await getPublicPool()).query<{ day: string; item: string; amount: string }>("SELECT day::text AS day, item, amount::text AS amount FROM published.ai_usage(400)");
      const saved = rows.flatMap(({ day, item, amount }): UsageRow[] => USAGE_ITEM.test(item) && Number.isSafeInteger(Number(amount)) ? [{ day, item, amount: Number(amount) }] : []);
      // No write runs during this turn, so the outbox holds exactly what the database does not, with one exception:
      // a batch whose write failed after the commit was sent may be in both until its next try settles it.
      return { summary: summarize([...saved, ...state.outbox.rows()], today), source: "database", reason: null, since };
    });
  } catch {
    return { summary: summarize(memory(), today), source: "memory", reason: "unavailable", since };
  }
}
