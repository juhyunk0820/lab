// Public KIS 운용 데스크 summary served by kis-ai-trading GET /api/lab/desk (src/lab-desk.ts).
// The trading server already strips amounts; this parser is a second allow-list so an unexpected field never renders.
export const MAX_KIS_DESK_BYTES = 256 * 1024;
export type KisDeskMode = "off" | "owner" | "public";

export type KisDesk = {
  asOf: string | null;
  generatedAt: string;
  running: boolean;
  returnPct: number | null;
  history: { day: string; returnPct: number | null }[];
  allocation: { available: boolean; items: { kind: "stock" | "cash"; label: string; market: "KR" | "US" | null; weightPct: number }[] };
  trades: { day: string; market: "KR" | "US"; symbol: string; name: string; side: "buy" | "sell"; fill: "full" | "partial" }[];
  strategies: { name: string; market: "KR" | "US"; version: number; running: boolean; status: string; horizonDays: number | null; scored: number | null; avgPct: number | null; hitPct: number | null }[];
  reports: { kind: "market_brief" | "trade_review" | "portfolio_review"; title: string; periodDate: string | null; scheduledFor: string }[];
};

const day = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const iso = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const numOrNull = (v: unknown): v is number | null => v === null || num(v);
const text = (v: unknown, max = 120): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const market = (v: unknown): v is "KR" | "US" => v === "KR" || v === "US";
const list = (v: unknown, max: number): v is Record<string, unknown>[] =>
  Array.isArray(v) && v.length <= max && v.every(i => i !== null && typeof i === "object");

export function parseKisDesk(value: unknown): KisDesk | null {
  if (!value || typeof value !== "object") return null;
  const d = value as Record<string, unknown>;
  if (d.schema !== 1 || d.scope !== "percent" || d.tradeDelayDays !== 1) return null;
  const a = d.allocation as Record<string, unknown> | null;
  if (!(d.asOf === null || iso(d.asOf)) || !iso(d.generatedAt) || typeof d.running !== "boolean" || !numOrNull(d.returnPct)) return null;
  if (!list(d.history, 400) || !d.history.every(h => day(h.day) && numOrNull(h.returnPct))) return null;
  if (!a || typeof a.available !== "boolean" || !list(a.items, 60)
    || !a.items.every(i => (i.kind === "stock" || i.kind === "cash") && text(i.label) && (i.market === null || market(i.market)) && num(i.weightPct))) return null;
  if (!list(d.trades, 30) || !d.trades.every(t => day(t.day) && market(t.market) && text(t.symbol, 20) && text(t.name)
    && (t.side === "buy" || t.side === "sell") && (t.fill === "full" || t.fill === "partial"))) return null;
  if (!list(d.strategies, 40) || !d.strategies.every(s => text(s.name, 80) && market(s.market) && num(s.version) && typeof s.running === "boolean"
    && text(s.status, 20) && numOrNull(s.horizonDays) && numOrNull(s.scored) && numOrNull(s.avgPct) && numOrNull(s.hitPct))) return null;
  if (!list(d.reports, 6) || !d.reports.every(r => ["market_brief", "trade_review", "portfolio_review"].includes(r.kind as string)
    && text(r.title, 200) && (r.periodDate === null || day(r.periodDate)) && iso(r.scheduledFor))) return null;
  // Rebuild with only known keys.
  return {
    asOf: d.asOf as string | null, generatedAt: d.generatedAt as string, running: d.running as boolean, returnPct: d.returnPct as number | null,
    history: d.history.map(h => ({ day: h.day as string, returnPct: h.returnPct as number | null })),
    allocation: { available: a.available as boolean, items: (a.items as Record<string, unknown>[]).map(i => ({
      kind: i.kind as "stock" | "cash", label: i.label as string, market: i.market as "KR" | "US" | null, weightPct: i.weightPct as number })) },
    trades: d.trades.map(t => ({ day: t.day as string, market: t.market as "KR" | "US", symbol: t.symbol as string, name: t.name as string,
      side: t.side as "buy" | "sell", fill: t.fill as "full" | "partial" })),
    strategies: d.strategies.map(s => ({ name: s.name as string, market: s.market as "KR" | "US", version: s.version as number,
      running: s.running as boolean, status: s.status as string, horizonDays: s.horizonDays as number | null, scored: s.scored as number | null,
      avgPct: s.avgPct as number | null, hitPct: s.hitPct as number | null })),
    reports: d.reports.map(r => ({ kind: r.kind as KisDesk["reports"][number]["kind"], title: r.title as string,
      periodDate: r.periodDate as string | null, scheduledFor: r.scheduledFor as string })),
  };
}

// Release default. Changing who sees live data is a reviewed app release, not a host/Compose change, so the
// guarded Lab delivery can ship it. LAB_KIS_DESK (off|owner|public) still overrides it for local runs.
export const KIS_DESK_DEFAULT: KisDeskMode = "owner";

export function kisDeskMode(value = process.env.LAB_KIS_DESK): KisDeskMode {
  return value === "public" || value === "owner" || value === "off" ? value : KIS_DESK_DEFAULT;
}
