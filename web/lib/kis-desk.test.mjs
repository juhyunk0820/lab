import assert from "node:assert/strict";
import test from "node:test";
import { KIS_DESK_DEFAULT, kisDeskMode, parseKisDesk } from "./kis-desk.ts";

const sample = () => ({
  schema: 1, scope: "percent", tradeDelayDays: 1, mode: "paper", generatedAt: "2026-12-08T03:00:00.000Z", asOf: "2026-12-07T09:00:00.000Z",
  running: true, returnPct: 5,
  history: [{ day: "2026-12-05", returnPct: 0 }, { day: "2026-12-07", returnPct: 5 }],
  allocation: { available: true, items: [{ kind: "cash", label: "원화 예수금", market: null, symbol: null, weightPct: 30 }, { kind: "stock", label: "삼성전자", market: "KR", symbol: "005930", weightPct: 70 }] },
  trades: [{ day: "2026-12-07", market: "KR", symbol: "005930", name: "삼성전자", side: "buy", fill: "partial" }],
  strategies: [{ name: "돌파", market: "KR", version: 2, running: true, status: "정상", horizonDays: 5, scored: 24, avgPct: 1.23, hitPct: 55.6 }],
  reports: [{ kind: "trade_review", title: "12월 7일 매매 결과", periodDate: "2026-12-07", scheduledFor: "2026-12-07T09:00:00.000Z" }],
});

test("parses the trading server summary and drops unknown fields", () => {
  const input = sample();
  input.navKrw = 123456789;
  input.allocation.items[1].amount = 700000;
  const desk = parseKisDesk(input);
  assert.ok(desk);
  assert.equal(desk.returnPct, 5);
  const text = JSON.stringify(desk);
  for (const leaked of ["navKrw", "123456789", "700000", "amount", "symbol\":\"005930\",\"weightPct"]) assert.ok(!text.includes(leaked), leaked);
});

test("rejects other schemas, scopes and malformed rows", () => {
  for (const change of [
    d => { d.schema = 2; }, d => { d.scope = "amount"; }, d => { d.tradeDelayDays = 0; },
    d => { d.history[0].day = "yesterday"; }, d => { d.trades[0].side = "short"; }, d => { d.allocation.items[0].weightPct = "30"; },
    d => { d.reports[0].kind = "chat"; }, d => { d.trades = Array(31).fill(d.trades[0]); },
  ]) {
    const d = sample(); change(d);
    assert.equal(parseKisDesk(d), null);
  }
});

test("live desk mode uses the release default unless overridden", () => {
  assert.equal(kisDeskMode(undefined), KIS_DESK_DEFAULT);
  assert.equal(kisDeskMode("yes"), KIS_DESK_DEFAULT);
  assert.equal(kisDeskMode("off"), "off");
  assert.equal(kisDeskMode("owner"), "owner");
  assert.equal(kisDeskMode("public"), "public");
});
