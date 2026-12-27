import assert from "node:assert/strict";
import test from "node:test";
import { costOf, countCall, countQuestion, dollars, seoulDay, spentOf, summarize, UsageOutbox, USAGE_ITEM } from "./lab-usage.ts";

test("a call costs its tokens at the listed price, and an unknown model has no price", () => {
  // 1,000 fresh input + 500 cached input + 200 output of gpt-6-luna: 100 + 5 + 100 millionths of a dollar.
  assert.equal(costOf({ model: "gpt-6-luna", input: 1500, cached: 500, output: 200 }), 205_000);
  assert.equal(costOf({ model: "text-embedding-3-small", input: 1_000_000, cached: 0, output: 0 }), 20_000_000);
  assert.equal(costOf({ model: "gpt-6-luna", input: 100, cached: 900, output: 0 }), 1000, "cached tokens never exceed the input they are part of");
  assert.equal(costOf({ model: "some-new-model", input: 10, cached: 0, output: 10 }), null);
  assert.equal(dollars(205_000), "$0.0002");
  assert.equal(dollars(1_234_500_000), "$1.23");
  assert.equal(dollars(0), "$0.0000");
});

test("both shapes of an OpenAI usage object are read, and anything else counts as nothing", () => {
  assert.deepEqual(spentOf("gpt-6-luna", { input_tokens: 1200, output_tokens: 80, input_tokens_details: { cached_tokens: 1024 } }), { model: "gpt-6-luna", input: 1200, cached: 1024, output: 80 });
  assert.deepEqual(spentOf("text-embedding-3-small", { prompt_tokens: 14, total_tokens: 14 }), { model: "text-embedding-3-small", input: 14, cached: 0, output: 0 });
  for (const usage of [undefined, null, "many", { input_tokens: -5, output_tokens: NaN }, { input_tokens: "12" }]) {
    assert.deepEqual(spentOf("gpt-6-luna", usage), { model: "gpt-6-luna", input: 0, cached: 0, output: 0 });
  }
});

test("counters hold numbers under fixed names only", () => {
  const counts = {};
  countCall(counts, "answer", { model: "gpt-6-luna", input: 1500, cached: 500, output: 200 });
  countCall(counts, "answer", null);
  countCall(counts, "pick", { model: "some-new-model", input: 10, cached: 0, output: 10 });
  countCall(counts, "ask", { model: "text-embedding-3-small", input: 14, cached: 0, output: 0 }, false);
  countQuestion(counts, "answered", 2400);
  countQuestion(counts, "repeated");
  assert.deepEqual(counts, {
    "call.answer.n": 2, "call.answer.failed": 1, "call.answer.in": 1500, "call.answer.cached": 500, "call.answer.out": 200, "call.answer.cost": 205_000,
    "call.pick.n": 1, "call.pick.in": 10, "call.pick.out": 10, "call.pick.unpriced": 1,
    "call.ask.n": 1, "call.ask.failed": 1, "call.ask.in": 14, "call.ask.cost": 280,
    "ask.answered": 1, "ask.ms": 2400, "ask.timed": 1, "ask.repeated": 1,
  });
  for (const [name, amount] of Object.entries(counts)) {
    assert.match(name, USAGE_ITEM);
    assert.ok(Number.isSafeInteger(amount) && amount > 0);
  }
});

test("rows are summed for today, seven days, the month and everything, and bad rows are left out", () => {
  const rows = [
    { day: "2026-12-28", item: "ask.answered", amount: 3 }, { day: "2026-12-28", item: "ask.repeated", amount: 1 },
    { day: "2026-12-28", item: "call.answer.n", amount: 3 }, { day: "2026-12-28", item: "call.answer.cost", amount: 600_000 },
    { day: "2026-12-28", item: "call.answer.in", amount: 9000 }, { day: "2026-12-28", item: "call.answer.out", amount: 500 },
    { day: "2026-12-28", item: "ask.ms", amount: 6000 }, { day: "2026-12-28", item: "ask.timed", amount: 3 },
    { day: "2026-12-22", item: "ask.answered", amount: 2 }, { day: "2026-12-22", item: "call.pick.cost", amount: 50_000 },
    { day: "2026-12-21", item: "ask.failed", amount: 1 },
    { day: "2026-11-30", item: "ask.unanswerable", amount: 4 },
    // Not counted: a day that has not come, a name outside the list, a name of another shape, no amount.
    { day: "2026-12-29", item: "ask.answered", amount: 100 }, { day: "2026-12-28", item: "ask.shouted", amount: 100 },
    { day: "2026-12-28", item: "Ask answered", amount: 100 }, { day: "2026-12-28", item: "ask.answered", amount: 0 }, { day: "12/28", item: "ask.answered", amount: 100 },
  ];
  const summary = summarize(rows, "2026-12-28");
  assert.equal(summary.today.day, "2026-12-28");
  assert.deepEqual([summary.today.questions, summary.today.paid, summary.today.cost, summary.today.input, summary.today.output], [4, 3, 600_000, 9000, 500]);
  assert.deepEqual([summary.today.ms, summary.today.timed], [6000, 3]);
  assert.deepEqual([summary.week.questions, summary.week.cost], [6, 650_000], "the seven days end today, so the 21st is outside");
  assert.deepEqual([summary.month.questions, summary.month.paid], [7, 6]);
  assert.deepEqual([summary.all.questions, summary.all.outcomes.unanswerable, summary.all.outcomes.failed], [11, 4, 1]);
  assert.equal(summary.first, "2026-11-30");
  assert.equal(summary.days.length, 30);
  assert.deepEqual([summary.days[0].day, summary.days.at(-1).day], ["2026-11-29", "2026-12-28"]);
  assert.equal(summary.days.find(day => day.day === "2026-12-22").questions, 2);
  assert.equal(summarize([], "2026-12-28").first, null);
});

test("a day begins at midnight in Korea", () => {
  assert.equal(seoulDay(Date.parse("2026-12-27T14:59:59Z")), "2026-12-27");
  assert.equal(seoulDay(Date.parse("2026-12-27T15:00:00Z")), "2026-12-28");
});

test("a batch whose write failed is sent again unchanged, and what came after waits in a batch of its own", async () => {
  const outbox = new UsageOutbox();
  let made = 0;
  const newId = () => `batch-${++made}`;
  const sent = [];
  outbox.add("2026-12-28", { "ask.answered": 1 });
  // The write fails after the database may have committed it: the outbox cannot know which.
  await assert.rejects(outbox.drain(async batch => { sent.push(structuredClone(batch)); throw new Error("no acknowledgement"); }, newId));
  outbox.add("2026-12-28", { "ask.answered": 2, "ask.off": 1 });
  assert.deepEqual(outbox.rows(), [{ day: "2026-12-28", item: "ask.answered", amount: 2 }, { day: "2026-12-28", item: "ask.off", amount: 1 }, { day: "2026-12-28", item: "ask.answered", amount: 1 }]);
  await outbox.drain(async batch => { sent.push(structuredClone(batch)); }, newId);
  assert.deepEqual(sent, [
    { id: "batch-1", day: "2026-12-28", counts: { "ask.answered": 1 } },
    { id: "batch-1", day: "2026-12-28", counts: { "ask.answered": 1 } },
    { id: "batch-2", day: "2026-12-28", counts: { "ask.answered": 2, "ask.off": 1 } },
  ]);
  assert.deepEqual([outbox.rows(), outbox.sending, outbox.pending.size], [[], null, 0]);
});

test("counts keep the day they happened on, and the oldest day is written first", async () => {
  const outbox = new UsageOutbox();
  outbox.add("2026-12-29", { "ask.off": 1 });
  outbox.add("2026-12-28", { "ask.off": 4 });
  outbox.add("2026-12-29", { "ask.off": 2 });
  const sent = [];
  let made = 0;
  await outbox.drain(async batch => { sent.push([batch.id, batch.day, batch.counts["ask.off"]]); }, () => `id-${++made}`);
  assert.deepEqual(sent, [["id-1", "2026-12-28", 4], ["id-2", "2026-12-29", 3]]);
  // A failure on the first day leaves the second untouched for the next call.
  outbox.add("2026-12-30", { "ask.off": 1 });
  outbox.add("2026-12-31", { "ask.off": 1 });
  await assert.rejects(outbox.drain(async () => { throw new Error("down"); }, () => `id-${++made}`));
  assert.deepEqual([outbox.sending.id, outbox.sending.day, [...outbox.pending.keys()]], ["id-3", "2026-12-30", ["2026-12-31"]]);
});
