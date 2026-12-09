import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { kisShowcaseEnabled, parseKisShowcase, signalCheckShown } from "./kis-showcase.ts";
import { KIS_SHOWCASE_EXAMPLE } from "./kis-showcase-example.ts";

const clone = value => JSON.parse(JSON.stringify(value));

test("the example has the server's shape and survives the allow-list unchanged", () => {
  assert.deepEqual(parseKisShowcase(clone(KIS_SHOWCASE_EXAMPLE)), clone(KIS_SHOWCASE_EXAMPLE));
});

test("unknown fields never reach the page", () => {
  const raw = clone(KIS_SHOWCASE_EXAMPLE);
  raw.signals[0].items[0].held = true;
  raw.signals[0].items[0].quantity = 10;
  raw.recommended[0].active[0].strategyId = "secret-strategy-id";
  raw.recommended[0].active[0].test.amountKrw = 123456789;
  raw.extra = { nav: 1 };
  const text = JSON.stringify(parseKisShowcase(raw));
  for (const secret of ["held", "quantity", "secret-strategy-id", "amountKrw", "123456789", "nav"]) assert.ok(!text.includes(secret), secret);
});

test("malformed parts are dropped instead of rendered half-empty", () => {
  const raw = clone(KIS_SHOWCASE_EXAMPLE);
  raw.signals.push({ market: "JP", day: "2026-12-04", counts: [], items: [] });
  raw.signals[0].items[0].name = null;
  raw.signals[0].items[1].side = "hold";
  raw.scorecards[0].from = "yesterday";
  raw.recommended[0].active[0].test.curve = Array.from({ length: 500 }, (_, i) => ({ day: "d" + i, s: 100, h: 100 }));
  const parsed = parseKisShowcase(raw);
  assert.deepEqual(parsed.signals.map(m => m.market), ["KR", "US"]);
  assert.equal(parsed.signals[0].items.length, KIS_SHOWCASE_EXAMPLE.signals[0].items.length - 2);
  assert.deepEqual(parsed.scorecards, []);
  assert.equal(parsed.recommended[0].active[0].test.curve.length, 120);
  assert.equal(parseKisShowcase(null), null);
  assert.equal(parseKisShowcase([]), null);
});

test("the showcase is public by default and can be switched off", () => {
  assert.equal(kisShowcaseEnabled(undefined), true);
  assert.equal(kisShowcaseEnabled("off"), false);
});

test("an unmet reference check shows the comparison that is actually true", () => {
  const check = { label: "거래량", op: "≥", value: 852551, refLabel: "직전 20일 평균", ref: 897844 };
  assert.deepEqual(signalCheckShown(check), { op: "<", met: false });
  assert.deepEqual(signalCheckShown({ ...check, value: 900000 }), { op: "≥", met: true });
  assert.deepEqual(signalCheckShown({ ...check, op: "↗" }), { op: "↗", met: true });
  assert.deepEqual(signalCheckShown({ ...check, value: null }), { op: "≥", met: true });
});

test("phone-only signal controls are hidden before the phone rules turn them on", async () => {
  // Same specificity: whichever rule comes later wins, so the base "display: none" must sit above the media block.
  const css = await readFile(new URL("../components/trading/Trading.module.css", import.meta.url), "utf8");
  const phone = css.indexOf("@media (max-width: 640px)");
  assert.ok(phone > 0, "phone media block exists");
  for (const name of ["moreSignals", "scrollHint"]) {
    const base = css.search(new RegExp(`^\\.${name} \\{ display: none`, "m"));
    assert.ok(base >= 0 && base < phone, `.${name} base rule comes before the phone block`);
  }
});
