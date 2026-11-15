export const MAX_TRADING_PUBLICATION_BYTES = 512 * 1024;
export const TRADING_PUBLICATION_PATH = "/projects/personal-trading/performance";

type Origin = "automatic" | "manual" | "unknown";
type Strategy = "kr_confirmed_event_trend_v1" | "kr_market_ai_v1";
type Horizon = "short-term" | "mid-long-term";
type Attribution = { origin: Origin; strategyId: Strategy | null; horizon: Horizon | null };
type TradingFill = Attribution & {
  id: string; symbol: string; date: string; executedAt: string; side: "buy" | "sell";
  quantity: string; price: string; amount: string; fee: string; tax: string; costs: string;
  netCashFlow: string; reasonCode: string | null;
};
export type TradingAccountReport = {
  method: "account_no_external_flows_v1";
  fromDate: string; throughDate: string;
  activityStatus: "fills" | "complete_zero_fills";
  metrics: {
    openingCash: string; openingEquity: string; cash: string; equity: string; netPnl: string;
    returnPercent: string; maxDrawdownPercent: string; excessReturnPercent: string;
    fillCount: number; filledOrderCount: number;
  };
  benchmark: { id: "KOSPI"; kind: "price_index"; fromDate: string; throughDate: string; returnPercent: string };
  series: { date: string; equity: string; returnPercent: string; drawdownPercent: string; benchmarkReturnPercent: string }[];
  holdings: { symbol: string; quantity: string; closePrice: string; marketValue: string; valuationDate: string;
    acquisitionCost: string | null; weightPercent: string; horizon: Horizon | null }[];
  fills: TradingFill[];
  groups: (Attribution & { fillCount: number; netTradedCashFlow: string })[];
  detailCoverage: { fillsFromDate: string | null; fillsThroughDate: string | null; fillCount: number; totalFillCount: number };
  names: Record<string, string>;
};

export type TradingPublication = {
  schemaVersion: 2; projectSlug: "personal-trading"; environment: "paper"; revision: number; publishedAt: string;
} & (
  { status: "verified"; portfolioId: string; scheduledFor: string; calculatedAt: string; report: TradingAccountReport }
  | { status: "awaiting" | "revoked"; portfolioId: string | null; scheduledFor: null; calculatedAt: null; report: null }
);

const DAY_MS = 86400000;
const KST_MS = 9 * 3600000;
const ZERO = BigInt(0);
const ONE = BigInt(1);
const SCALE = BigInt("1000000000000000000");
const PERCENT_SCALE = BigInt("10000000000");
const HUNDRED = BigInt(100) * SCALE;
const UTC = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{6}Z$/;
const MONEY = /^-?(?:0|[1-9]\d{0,39})(?:\.\d{0,17}[1-9])?$/;
const SYMBOL = /^Q?\d{6}$/;
const reasons: Record<Strategy, Record<"buy" | "sell", readonly string[]>> = {
  kr_confirmed_event_trend_v1: { buy: ["SIGNAL_EVENT_TREND"], sell: ["SIGNAL_STOP_LOSS", "SIGNAL_TAKE_PROFIT"] },
  kr_market_ai_v1: { buy: ["PAPER_AUTO_AI_BUY"], sell: ["PAPER_AUTO_AI_SELL", "PAPER_AUTO_DEFENSIVE_EXIT"] },
};

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid trading publication");
}

function record<T extends string>(value: unknown, keys: readonly T[]): Record<T, unknown> {
  check(value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)));
  return value as Record<T, unknown>;
}

function rows(value: unknown, max: number): unknown[] {
  check(Array.isArray(value) && value.length <= max);
  return value;
}

function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.exec(value)?.[0] === value;
}

export function isTradingPortfolioId(value: unknown): value is string {
  return matches(value, /^paper-[0-9a-f]{32}$/);
}

function count(value: unknown, min: number, max: number): number {
  check(typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max);
  return value;
}

function day(value: unknown): number {
  check(matches(value, /^\d{4}-\d{2}-\d{2}$/) && !value.startsWith("0000"));
  const instant = Date.parse(value);
  check(Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value);
  return instant;
}

function instant(value: unknown): number {
  check(matches(value, UTC));
  day(value.slice(0, 10));
  const parsed = Date.parse(value);
  check(Number.isFinite(parsed));
  return parsed;
}

function decimal(value: unknown, { signed = false, places = 18 } = {}): bigint {
  check(matches(value, MONEY) && value !== "-0" && (signed || !value.startsWith("-")));
  const negative = value.startsWith("-");
  const [whole, fraction = ""] = (negative ? value.slice(1) : value).split(".");
  check(fraction.length <= places);
  return (negative ? -ONE : ONE) * (BigInt(whole) * SCALE + BigInt(fraction.padEnd(18, "0")));
}

function percent(value: unknown, signed = true): bigint {
  const number = decimal(value, { signed, places: 8 });
  check(signed ? number >= -HUNDRED : number <= HUNDRED);
  return number;
}

function roundedPercent(value: bigint, base: bigint): bigint {
  check(base > ZERO);
  const sign = value < ZERO ? -ONE : ONE;
  const numerator = sign * value * PERCENT_SCALE;
  const quotient = numerator / base;
  const twiceRemainder = BigInt(2) * (numerator % base);
  const roundUp = twiceRemainder > base || (twiceRemainder === base && quotient % BigInt(2) !== ZERO);
  return sign * (roundUp ? quotient + ONE : quotient) * PERCENT_SCALE;
}

function horizon(value: unknown): value is Horizon | null {
  return value === null || value === "short-term" || value === "mid-long-term";
}

function attribution(value: Record<"origin" | "strategyId" | "horizon", unknown>): string {
  const { origin, strategyId, horizon: window } = value;
  if (origin === "automatic") {
    check(strategyId === "kr_confirmed_event_trend_v1" || strategyId === "kr_market_ai_v1");
    check(strategyId === "kr_market_ai_v1" ? horizon(window) : window === null);
  } else {
    check((origin === "manual" || origin === "unknown") && strategyId === null && window === null);
  }
  return `${origin}/${strategyId ?? ""}/${window ?? ""}`;
}

function parseReport(value: unknown, slotDay: number): TradingAccountReport {
  const report = record(value, ["method", "fromDate", "throughDate", "activityStatus", "metrics", "benchmark",
    "series", "holdings", "fills", "groups", "detailCoverage", "names"]);
  const start = day(report.fromDate);
  const through = day(report.throughDate);
  check(report.method === "account_no_external_flows_v1" && start <= through && through < slotDay
    && through - start < 3660 * DAY_MS);
  const metrics = record(report.metrics, ["openingCash", "openingEquity", "cash", "equity", "netPnl", "returnPercent",
    "maxDrawdownPercent", "excessReturnPercent", "fillCount", "filledOrderCount"]);
  const opening = decimal(metrics.openingEquity);
  const cash = decimal(metrics.cash);
  const equity = decimal(metrics.equity);
  const pnl = decimal(metrics.netPnl, { signed: true });
  const gain = percent(metrics.returnPercent);
  const worst = percent(metrics.maxDrawdownPercent, false);
  const fillsTotal = count(metrics.fillCount, 0, 100000);
  count(metrics.filledOrderCount, fillsTotal ? 1 : 0, fillsTotal);
  check(decimal(metrics.openingCash) <= opening && cash <= equity && pnl === equity - opening
    && gain === roundedPercent(pnl, opening)
    && report.activityStatus === (fillsTotal ? "fills" : "complete_zero_fills"));

  const benchmark = record(report.benchmark, ["id", "kind", "fromDate", "throughDate", "returnPercent"]);
  const indexGain = percent(benchmark.returnPercent);
  const excessError = decimal(metrics.excessReturnPercent, { signed: true, places: 8 }) - (gain - indexGain);
  check(benchmark.id === "KOSPI" && benchmark.kind === "price_index" && day(benchmark.fromDate) < start
    && day(benchmark.throughDate) === through && -PERCENT_SCALE <= excessError && excessError <= PERCENT_SCALE);

  let lastDay = start - DAY_MS;
  let peak = opening;
  let maxDrawdown = ZERO;
  let closing: Record<string, unknown> | null = null;
  for (const value of rows(report.series, 3660)) {
    const point = record(value, ["date", "equity", "returnPercent", "drawdownPercent", "benchmarkReturnPercent"]);
    const date = day(point.date);
    const dailyEquity = decimal(point.equity);
    const drawdown = percent(point.drawdownPercent, false);
    peak = dailyEquity > peak ? dailyEquity : peak;
    check(lastDay < date && date <= through && percent(point.returnPercent) === roundedPercent(dailyEquity - opening, opening)
      && drawdown === roundedPercent(peak - dailyEquity, peak));
    percent(point.benchmarkReturnPercent);
    maxDrawdown = drawdown > maxDrawdown ? drawdown : maxDrawdown;
    lastDay = date;
    closing = point;
  }
  check(closing && lastDay === through && closing.equity === metrics.equity && closing.returnPercent === metrics.returnPercent
    && closing.benchmarkReturnPercent === benchmark.returnPercent && maxDrawdown === worst);

  const symbols = new Set<string>();
  let held = ZERO;
  for (const value of rows(report.holdings, 300)) {
    const item = record(value, ["symbol", "quantity", "closePrice", "marketValue", "valuationDate", "acquisitionCost",
      "weightPercent", "horizon"]);
    const quantity = decimal(item.quantity, { places: 0 });
    const price = decimal(item.closePrice);
    const amount = decimal(item.marketValue);
    check(matches(item.symbol, SYMBOL) && !symbols.has(item.symbol) && day(item.valuationDate) === through
      && quantity > ZERO && price > ZERO && quantity * price === amount * SCALE
      && horizon(item.horizon) && percent(item.weightPercent, false) === roundedPercent(amount, equity));
    if (item.acquisitionCost !== null) decimal(item.acquisitionCost);
    held += amount;
    symbols.add(item.symbol);
  }
  check(held + cash === equity);

  const fills = rows(report.fills, 500);
  const coverage = record(report.detailCoverage, ["fillsFromDate", "fillsThroughDate", "fillCount", "totalFillCount"]);
  check(coverage.fillCount === fills.length && coverage.totalFillCount === fillsTotal && fills.length <= fillsTotal
    && Boolean(fills.length) === Boolean(fillsTotal));
  const fillIds = new Set<string>();
  const tradedSymbols = new Set<string>();
  const visible = new Map<string, { count: number; cash: bigint }>();
  let previous = "";
  for (const [index, value] of fills.entries()) {
    const fill = record(value, ["id", "symbol", "date", "executedAt", "side", "quantity", "price", "amount", "fee", "tax", "costs",
      "netCashFlow", "origin", "strategyId", "horizon", "reasonCode"]);
    const date = day(fill.date);
    const tradedAt = instant(fill.executedAt);
    const quantity = decimal(fill.quantity, { places: 0 });
    const price = decimal(fill.price);
    const amount = decimal(fill.amount);
    const costs = decimal(fill.costs);
    const netCash = decimal(fill.netCashFlow, { signed: true });
    const group = attribution(fill);
    check(matches(fill.id, /^fill_[0-9a-f]{32}$/) && !fillIds.has(fill.id) && matches(fill.symbol, SYMBOL)
      && typeof fill.executedAt === "string" && fill.executedAt >= previous && start <= date && date <= through
      && date === Math.floor((tradedAt + KST_MS) / DAY_MS) * DAY_MS && (fill.side === "buy" || fill.side === "sell")
      && quantity > ZERO && price > ZERO && quantity * price === amount * SCALE
      && decimal(fill.fee) + decimal(fill.tax) === costs && netCash === (fill.side === "sell" ? amount : -amount) - costs);
    if (fill.reasonCode !== null) {
      check(fill.origin === "automatic" && typeof fill.strategyId === "string" && typeof fill.reasonCode === "string"
        && reasons[fill.strategyId as Strategy][fill.side].includes(fill.reasonCode));
    }
    if (index === 0) check(coverage.fillsFromDate === fill.date);
    if (index === fills.length - 1) check(coverage.fillsThroughDate === fill.date);
    previous = fill.executedAt;
    fillIds.add(fill.id);
    tradedSymbols.add(fill.symbol);
    const prior = visible.get(group) ?? { count: 0, cash: ZERO };
    visible.set(group, { count: prior.count + 1, cash: prior.cash + netCash });
  }
  if (!fills.length) check(coverage.fillsFromDate === null && coverage.fillsThroughDate === null);

  let groupCount = 0;
  const groups = new Set<string>();
  for (const value of rows(report.groups, 6)) {
    const item = record(value, ["origin", "strategyId", "horizon", "fillCount", "netTradedCashFlow"]);
    const key = attribution(item);
    const size = count(item.fillCount, 1, fillsTotal);
    const cashFlow = decimal(item.netTradedCashFlow, { signed: true });
    const detail = visible.get(key);
    check(!groups.has(key) && (detail?.count ?? 0) <= size
      && (size !== (detail?.count ?? 0) || detail?.cash === cashFlow));
    groups.add(key);
    groupCount += size;
  }
  check(groupCount === fillsTotal && [...visible.keys()].every(key => groups.has(key)));
  check(report.names && typeof report.names === "object" && !Array.isArray(report.names));
  const names = Object.entries(report.names);
  check(names.length <= 100 && names.every(([symbol, name]) => (symbols.has(symbol) || tradedSymbols.has(symbol))
    && typeof name === "string" && name === name.trim() && [...name].length >= 1 && [...name].length <= 50
    && !/[\p{C}<>\[\]{}]/u.test(name)));
  // Exact keys and values were checked recursively before trusting the parsed shape.
  return value as TradingAccountReport;
}

export function parseTradingPublication(text: string, now = Date.now()): TradingPublication {
  check(typeof text === "string" && Number.isFinite(now) && text.length <= MAX_TRADING_PUBLICATION_BYTES
    && new TextEncoder().encode(text).byteLength <= MAX_TRADING_PUBLICATION_BYTES);
  const value: unknown = JSON.parse(text);
  const data = record(value, ["schemaVersion", "projectSlug", "environment", "status", "revision", "portfolioId",
    "scheduledFor", "calculatedAt", "publishedAt", "report"]);
  const published = instant(data.publishedAt);
  check(data.schemaVersion === 2 && data.projectSlug === "personal-trading" && data.environment === "paper"
    && (data.portfolioId === null || isTradingPortfolioId(data.portfolioId)) && published <= now + 5 * 60 * 1000);
  count(data.revision, 1, Number.MAX_SAFE_INTEGER);
  if (data.status === "verified") {
    const slot = instant(data.scheduledFor);
    const calculation = instant(data.calculatedAt);
    const slotDay = Math.floor((slot + KST_MS) / DAY_MS) * DAY_MS;
    check(isTradingPortfolioId(data.portfolioId) && typeof data.scheduledFor === "string"
      && data.scheduledFor.endsWith("T09:00:00.000000Z") && typeof data.calculatedAt === "string"
      && typeof data.publishedAt === "string" && data.calculatedAt <= data.scheduledFor && data.scheduledFor <= data.publishedAt);
    const report = parseReport(data.report, slotDay);
    check(calculation + KST_MS >= day(report.throughDate) + DAY_MS);
  } else {
    check((data.status === "awaiting" || data.status === "revoked") && data.report === null
      && data.scheduledFor === null && data.calculatedAt === null);
  }
  return value as TradingPublication;
}
