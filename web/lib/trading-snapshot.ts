export const MAX_TRADING_SNAPSHOT_BYTES = 4096;
export type TradingSnapshot = {
  schemaVersion: 1;
  projectSlug: "personal-trading";
  environment: "paper";
  execution: "automatic";
  fromDate: string;
  throughDate: string;
  calculatedAt: string;
  metrics: { returnPercent: number; maxDrawdownPercent: number; fillCount: number };
  series?: { date: string; returnPercent: number; drawdownPercent: number }[];
};

export function isTradingSnapshotStale(snapshot: TradingSnapshot | null, now = Date.now()) {
  return snapshot !== null && now - Date.parse(snapshot.calculatedAt) >= 48 * 60 * 60 * 1000;
}

function exactRecord(value: unknown, fields: string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
}

function day(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}

function validReturn(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= -100 && value <= 100000;
}

function validDrawdown(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

export function parseTradingSnapshot(text: string, now = Date.now()): TradingSnapshot {
  if (Buffer.byteLength(text, "utf8") > MAX_TRADING_SNAPSHOT_BYTES) throw new Error("Snapshot size");
  const data: unknown = JSON.parse(text);
  const fields = ["schemaVersion", "projectSlug", "environment", "execution", "fromDate", "throughDate", "calculatedAt", "metrics"];
  if ((!exactRecord(data, fields) && !exactRecord(data, [...fields, "series"]))
    || data.schemaVersion !== 1 || data.projectSlug !== "personal-trading" || data.environment !== "paper" || data.execution !== "automatic"
    || typeof data.calculatedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?Z$/.test(data.calculatedAt)) {
    throw new Error("Snapshot scope or version");
  }
  const from = day(data.fromDate);
  const through = day(data.throughDate);
  const calculated = Date.parse(data.calculatedAt);
  const endKst = through + 15 * 60 * 60 * 1000;
  if (!Number.isFinite(from) || !Number.isFinite(through) || through < from || through - from >= 31 * 86400000
    || !Number.isFinite(day(data.calculatedAt.slice(0, 10))) || !Number.isFinite(calculated)
    || calculated < endKst || calculated > now + 5 * 60 * 1000) throw new Error("Snapshot dates");
  const metrics = data.metrics;
  if (!exactRecord(metrics, ["returnPercent", "maxDrawdownPercent", "fillCount"])) throw new Error("Snapshot fields");
  const { returnPercent, maxDrawdownPercent, fillCount } = metrics;
  if (!validReturn(returnPercent) || !validDrawdown(maxDrawdownPercent)
    || typeof fillCount !== "number" || !Number.isSafeInteger(fillCount) || fillCount < 1 || fillCount > 10000) {
    throw new Error("Snapshot metrics");
  }
  const snapshot: TradingSnapshot = {
    schemaVersion: 1, projectSlug: "personal-trading", environment: "paper", execution: "automatic",
    fromDate: data.fromDate as string, throughDate: data.throughDate as string, calculatedAt: data.calculatedAt,
    metrics: { returnPercent, maxDrawdownPercent, fillCount },
  };
  if (Object.hasOwn(data, "series")) {
    if (!Array.isArray(data.series) || data.series.length < 1 || data.series.length > 31) throw new Error("Snapshot series");
    let previous = from - 1;
    const points = data.series.map((point: unknown) => {
      if (!exactRecord(point, ["date", "returnPercent", "drawdownPercent"])
        || !validReturn(point.returnPercent) || !validDrawdown(point.drawdownPercent)) throw new Error("Snapshot point");
      const at = day(point.date);
      if (!Number.isFinite(at) || at <= previous || at > through) throw new Error("Snapshot chronology");
      previous = at;
      return { date: point.date as string, returnPercent: point.returnPercent, drawdownPercent: point.drawdownPercent };
    });
    if (points[points.length - 1].returnPercent !== returnPercent
      || Math.max(...points.map(point => point.drawdownPercent)) !== maxDrawdownPercent) throw new Error("Snapshot consistency");
    snapshot.series = points;
  }
  return snapshot;
}
