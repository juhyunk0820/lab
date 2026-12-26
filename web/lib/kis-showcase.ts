// 시그널·전략 쇼케이스: the market-wide part of the kis-ai-trading GET /api/lab/desk summary (src/lab-desk.ts showcaseSummary).
// It is about the market, not the account, so every visitor may see it. This parser is a second allow-list: only the
// known keys below are rebuilt, so a field the trading server adds later never renders by accident.
export type Market = "KR" | "US";
export type Side = "buy" | "sell";
export type Part = { returnPct: number | null; maxDrawdownPct: number | null; trades: number; winRatePct: number | null };
export type ShowcaseSignal = {
  symbol: string; name: string; kind: string; label: string; side: Side; close: number | null;
  checks: { label: string; op: string; value: number | null; refLabel: string; ref: number | null }[];
};
export type ShowcaseScore = {
  kind: string; label: string; side: Side; about: string; count: number; symbols: number; n5: number;
  avg: (number | null)[]; hit5: number | null; excess5: number | null; verdict: string;
};
export type ShowcaseStrategy = {
  name: string; basket: string; entry: string; filter: string; exit: string; promotedAt: string | null;
  test: null | {
    from: string; split: string; to: string; symbols: number; trades: number;
    train: Part | null; validate: Part | null; holdTrain: Part | null; holdValidate: Part | null;
    ratio: { strategy: number | null; hold: number | null };
    checks: { label: string; pass: boolean; detail: string }[];
    curve: { day: string; s: number | null; h: number | null }[];
  };
  since: null | { since: string; trades: number; winRatePct: number | null; returnPct: number | null; holdPct: number | null };
};
export type KisShowcase = {
  signals: { market: Market; day: string | null; counts: { kind: string; label: string; side: Side; n: number }[]; items: ShowcaseSignal[] }[];
  scorecards: { market: Market; from: string; to: string; note: string; kinds: ShowcaseScore[] }[];
  recommended: {
    market: Market; combos: number; note: string; lastRun: string | null;
    baskets: { label: string; symbols: number; tested: number; passed: number }[];
    waiting: { label: string; ready: number; need: number }[];
    active: ShowcaseStrategy[];
    demoted: { name: string; basket: string; entry: string; filter: string; exit: string; demotedAt: string | null; reason: string | null }[];
  }[];
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const numOrNull = (v: unknown): number | null => (num(v) ? v : null);
const count = (v: unknown) => (num(v) && v >= 0 ? Math.floor(v) : 0);
const text = (v: unknown, max = 160) => (typeof v === "string" && v.length <= max ? v : null);
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const market = (v: unknown): v is Market => v === "KR" || v === "US";
const side = (v: unknown): v is Side => v === "buy" || v === "sell";
const list = (v: unknown, max: number): Obj[] => (Array.isArray(v) ? v.slice(0, max).filter(obj) : []);
/** Required strings: an item missing one is dropped instead of rendered half-empty. */
function need<T>(build: () => T | null): T | null {
  try { return build(); } catch { return null; }
}
const req = (v: string | null) => { if (v === null) throw new Error("missing"); return v; };
const part = (v: unknown): Part | null => obj(v)
  ? { returnPct: numOrNull(v.returnPct), maxDrawdownPct: numOrNull(v.maxDrawdownPct), trades: count(v.trades), winRatePct: numOrNull(v.winRatePct) }
  : null;
const present = <T,>(v: T | null): v is T => v !== null;

export function parseKisShowcase(value: unknown): KisShowcase | null {
  if (!obj(value)) return null;
  const signals = list(value.signals, 2).map(m => need(() => {
    if (!market(m.market)) return null;
    return {
      market: m.market, day: day(m.day),
      counts: list(m.counts, 12).map(c => need(() => side(c.side) ? { kind: req(text(c.kind, 40)), label: req(text(c.label, 60)), side: c.side, n: count(c.n) } : null)).filter(present),
      items: list(m.items, 24).map(i => need(() => side(i.side) ? {
        symbol: req(text(i.symbol, 20)), name: req(text(i.name, 80)), kind: req(text(i.kind, 40)), label: req(text(i.label, 60)), side: i.side,
        close: numOrNull(i.close),
        checks: list(i.checks, 3).map(c => need(() => ({ label: req(text(c.label, 40)), op: req(text(c.op, 2)), value: numOrNull(c.value),
          refLabel: req(text(c.refLabel, 40)), ref: numOrNull(c.ref) }))).filter(present),
      } : null)).filter(present),
    };
  })).filter(present);
  const scorecards = list(value.scorecards, 2).map(m => need(() => {
    if (!market(m.market)) return null;
    return {
      market: m.market, from: req(day(m.from)), to: req(day(m.to)), note: text(m.note, 300) ?? "",
      kinds: list(m.kinds, 12).map(k => need(() => side(k.side) ? {
        kind: req(text(k.kind, 40)), label: req(text(k.label, 60)), side: k.side, about: text(k.about, 200) ?? "",
        count: count(k.count), symbols: count(k.symbols), n5: count(k.n5),
        avg: (Array.isArray(k.avg) ? k.avg.slice(0, 3) : []).map(numOrNull),
        hit5: numOrNull(k.hit5), excess5: numOrNull(k.excess5), verdict: text(k.verdict, 200) ?? "",
      } : null)).filter(present),
    };
  })).filter(present);
  const recommended = list(value.recommended, 2).map(m => need(() => {
    if (!market(m.market)) return null;
    return {
      market: m.market, combos: count(m.combos), note: text(m.note, 400) ?? "", lastRun: day(m.lastRun),
      baskets: list(m.baskets, 6).map(b => need(() => ({ label: req(text(b.label, 60)), symbols: count(b.symbols), tested: count(b.tested), passed: count(b.passed) }))).filter(present),
      waiting: list(m.waiting, 6).map(w => need(() => ({ label: req(text(w.label, 60)), ready: count(w.ready), need: count(w.need) }))).filter(present),
      active: list(m.active, 12).map(r => need(() => {
        const t = obj(r.test) ? r.test : null;
        const s = obj(r.since) ? r.since : null;
        return {
          name: req(text(r.name, 120)), basket: req(text(r.basket, 60)), entry: req(text(r.entry, 60)), filter: text(r.filter, 60) ?? "",
          exit: text(r.exit, 80) ?? "", promotedAt: day(r.promotedAt),
          test: t ? {
            from: req(day(t.from)), split: req(day(t.split)), to: req(day(t.to)), symbols: count(t.symbols), trades: count(t.trades),
            train: part(t.train), validate: part(t.validate), holdTrain: part(t.holdTrain), holdValidate: part(t.holdValidate),
            ratio: { strategy: obj(t.ratio) ? numOrNull(t.ratio.strategy) : null, hold: obj(t.ratio) ? numOrNull(t.ratio.hold) : null },
            checks: list(t.checks, 6).map(c => need(() => ({ label: req(text(c.label, 40)), pass: c.pass === true, detail: text(c.detail, 160) ?? "" }))).filter(present),
            curve: list(t.curve, 120).map(p => need(() => ({ day: req(text(p.day, 10)), s: numOrNull(p.s), h: numOrNull(p.h) }))).filter(present),
          } : null,
          since: s ? { since: req(day(s.since)), trades: count(s.trades), winRatePct: numOrNull(s.winRatePct), returnPct: numOrNull(s.returnPct), holdPct: numOrNull(s.holdPct) } : null,
        };
      })).filter(present),
      demoted: list(m.demoted, 12).map(r => need(() => ({ name: req(text(r.name, 120)), basket: req(text(r.basket, 60)), entry: req(text(r.entry, 60)),
        filter: text(r.filter, 60) ?? "", exit: text(r.exit, 80) ?? "", demotedAt: day(r.demotedAt), reason: text(r.reason, 200) }))).filter(present),
    };
  })).filter(present);
  return { signals, scorecards, recommended };
}

// Release default: the showcase is public. LAB_KIS_SHOWCASE=off hides it (and the page says that no values were received).
export function kisShowcaseEnabled(value = process.env.LAB_KIS_SHOWCASE) {
  return value !== "off";
}

type SignalCheck = ShowcaseSignal["checks"][number];
const flipped: Record<string, string> = { ">": "≤", "<": "≥", "≥": "<", "≤": ">" };
const holds: Record<string, (a: number, b: number) => boolean> = {
  ">": (a, b) => a > b, "<": (a, b) => a < b, "≥": (a, b) => a >= b, "≤": (a, b) => a <= b,
};

/** KIS attaches some checks for reference only (volume on a breakout), so a check can be unmet.
 *  Show the comparison that is actually true instead of the rule's operator. */
export function signalCheckShown(c: SignalCheck): { op: string; met: boolean } {
  const test = holds[c.op];
  if (!test || c.value === null || c.ref === null || test(c.value, c.ref)) return { op: c.op, met: true };
  return { op: flipped[c.op], met: false };
}
