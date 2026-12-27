/**
 * What the question feature spent, as counters for each day. Counts only: no question, answer, address or
 * session is kept. The names here are the `item` column of content.ai_usage (migration 011).
 */

/** USD for a million tokens, as OpenAI's model pages listed them on PRICES_CHECKED. An estimate, never the bill. */
export const PRICES_CHECKED = "2026-12-28";
export const PRICES: Record<string, { input: number; cached: number; output: number }> = {
  "gpt-6-luna": { input: 0.1, cached: 0.01, output: 0.5 },
  "text-embedding-3-small": { input: 0.02, cached: 0.02, output: 0 },
};

export const CALLS = { pick: "출발점 고르기", answer: "답 쓰기", ask: "질문 벡터", index: "그래프 색인" } as const;
export type CallKind = keyof typeof CALLS;
/** How one question ended. The first three called GPT for an answer. */
export const OUTCOMES = {
  answered: "GPT가 답함", unanswerable: "GPT가 답할 수 없다고 함", failed: "GPT 호출 실패",
  repeated: "같은 질문에 저장한 답", nothing: "관련 내용 없음", busy: "한도에 걸림", off: "GPT 꺼짐",
} as const;
export type Outcome = keyof typeof OUTCOMES;
export const PAID_OUTCOMES: Outcome[] = ["answered", "unanswerable", "failed"];

/** Tokens of one provider call. `cached` is the part of `input` billed at the cached price. */
export type Spent = { model: string; input: number; cached: number; output: number };
export type Counts = Record<string, number>;
export const USAGE_ITEM = /^[a-z][a-z0-9.]{0,39}$/;

const whole = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(Math.round(value), 1e12) : 0;

/** Cost of one call in billionths of a dollar, or null when the model has no listed price. */
export function costOf({ model, input, cached, output }: Spent): number | null {
  const price = PRICES[model];
  if (!price) return null;
  const again = Math.min(whole(cached), whole(input));
  return Math.round(((whole(input) - again) * price.input + again * price.cached + whole(output) * price.output) * 1000);
}

/** The usage object of an OpenAI reply, whichever of the two shapes it has (Responses or Embeddings). */
export function spentOf(model: string, usage: unknown): Spent {
  const raw = (usage ?? {}) as { input_tokens?: unknown; output_tokens?: unknown; prompt_tokens?: unknown; input_tokens_details?: { cached_tokens?: unknown } };
  return { model, input: whole(raw.input_tokens ?? raw.prompt_tokens), cached: whole(raw.input_tokens_details?.cached_tokens), output: whole(raw.output_tokens) };
}

/** `ok` is false when the call gave no result. Tokens of such a call are still counted when the provider reported them. */
export function countCall(counts: Counts, kind: CallKind, spent: Spent | null, ok = spent !== null) {
  const add = (name: string, amount: number) => { if (amount > 0) counts[`call.${kind}.${name}`] = (counts[`call.${kind}.${name}`] ?? 0) + amount; };
  add("n", 1);
  if (!ok) add("failed", 1);
  if (!spent) return;
  add("in", spent.input); add("cached", Math.min(spent.cached, spent.input)); add("out", spent.output);
  const cost = costOf(spent);
  if (cost === null) add("unpriced", 1); else add("cost", cost);
}

export function countQuestion(counts: Counts, outcome: Outcome, ms?: number) {
  counts[`ask.${outcome}`] = (counts[`ask.${outcome}`] ?? 0) + 1;
  if (ms !== undefined && ms > 0) { counts["ask.ms"] = (counts["ask.ms"] ?? 0) + Math.round(ms); counts["ask.timed"] = (counts["ask.timed"] ?? 0) + 1; }
}

export type UsageRow = { day: string; item: string; amount: number };

/** One write to the database: the counts of one day under an id of its own. */
export type UsageBatch = { id: string; day: string; counts: Counts };

/**
 * Counts that are not in the database yet, kept by the day they happened. A batch that was handed to the
 * database keeps its id and its counts until it is known to be saved: whether a failed write was committed
 * is not always known, and the database counts an id once, so the same batch can be sent again safely.
 */
export class UsageOutbox {
  readonly pending = new Map<string, Counts>();
  sending: UsageBatch | null = null;

  add(day: string, counts: Counts) {
    const kept = this.pending.get(day) ?? {};
    for (const [item, amount] of Object.entries(counts)) kept[item] = (kept[item] ?? 0) + amount;
    this.pending.set(day, kept);
  }

  /** Writes what waits, the oldest day first. On a failure the batch stays for the next call and the error is thrown. */
  async drain(save: (batch: UsageBatch) => Promise<void>, newId: () => string) {
    for (;;) {
      if (!this.sending) {
        const day = [...this.pending.keys()].sort()[0];
        if (day === undefined) return;
        this.sending = { id: newId(), day, counts: this.pending.get(day)! };
        this.pending.delete(day);
      }
      await save(this.sending);
      this.sending = null;
    }
  }

  /** Everything that waits, as rows. A batch whose write failed is here too, although the database may hold it. */
  rows(): UsageRow[] {
    const all = [...this.pending].map(([day, counts]) => ({ day, counts }));
    if (this.sending) all.push(this.sending);
    return all.flatMap(({ day, counts }) => Object.entries(counts).map(([item, amount]) => ({ day, item, amount })));
  }
}
export type UsageTotal = {
  questions: number; paid: number; outcomes: Record<Outcome, number>;
  calls: Record<CallKind, { n: number; failed: number; input: number; cached: number; output: number; cost: number; unpriced: number }>;
  input: number; output: number; cost: number; unpriced: number; ms: number; timed: number;
};
export type UsageDay = UsageTotal & { day: string };
export type UsageSummary = { today: UsageDay; week: UsageTotal; month: UsageTotal; all: UsageTotal; days: UsageDay[]; first: string | null };

const empty = (): UsageTotal => ({
  questions: 0, paid: 0, outcomes: Object.fromEntries(Object.keys(OUTCOMES).map(key => [key, 0])) as Record<Outcome, number>,
  calls: Object.fromEntries(Object.keys(CALLS).map(key => [key, { n: 0, failed: 0, input: 0, cached: 0, output: 0, cost: 0, unpriced: 0 }])) as UsageTotal["calls"],
  input: 0, output: 0, cost: 0, unpriced: 0, ms: 0, timed: 0,
});

function addRow(total: UsageTotal, item: string, amount: number) {
  const [group, name, field] = item.split(".");
  if (group === "ask" && name in OUTCOMES && field === undefined) {
    total.outcomes[name as Outcome] += amount; total.questions += amount;
    if (PAID_OUTCOMES.includes(name as Outcome)) total.paid += amount;
  } else if (item === "ask.ms") total.ms += amount;
  else if (item === "ask.timed") total.timed += amount;
  else if (group === "call" && name in CALLS) {
    const call = total.calls[name as CallKind];
    if (field === "n") call.n += amount;
    else if (field === "failed") call.failed += amount;
    else if (field === "in") { call.input += amount; total.input += amount; }
    else if (field === "cached") call.cached += amount;
    else if (field === "out") { call.output += amount; total.output += amount; }
    else if (field === "cost") { call.cost += amount; total.cost += amount; }
    else if (field === "unpriced") { call.unpriced += amount; total.unpriced += amount; }
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const before = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
/** Today's date in Korea, where the days of this table begin. */
export const seoulDay = (now = Date.now()) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);

/** Totals for today, the last 7 days, this calendar month and everything kept, plus the last `span` days one by one. */
export function summarize(rows: UsageRow[], today = seoulDay(), span = 30): UsageSummary {
  const byDay = new Map<string, UsageDay>();
  const week = empty(), month = empty(), all = empty();
  let first: string | null = null;
  for (const { day, item, amount } of rows) {
    if (!DAY.test(day) || day > today || !USAGE_ITEM.test(item) || !(amount > 0)) continue;
    if (!byDay.has(day)) byDay.set(day, { day, ...empty() });
    addRow(byDay.get(day)!, item, amount);
    addRow(all, item, amount);
    if (day > before(today, 7)) addRow(week, item, amount);
    if (day.slice(0, 7) === today.slice(0, 7)) addRow(month, item, amount);
    if (first === null || day < first) first = day;
  }
  const days = Array.from({ length: span }, (_, index) => { const day = before(today, span - 1 - index); return byDay.get(day) ?? { day, ...empty() }; });
  return { today: days.at(-1)!, week, month, all, days, first };
}

/** "$0.0123": four decimals below a dollar, because one question costs a fraction of a cent. */
export function dollars(nano: number): string {
  const value = nano / 1e9;
  return `$${value >= 100 ? value.toFixed(0) : value >= 1 ? value.toFixed(2) : value.toFixed(4)}`;
}
