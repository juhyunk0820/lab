// Server-side only (dynamic import from getServerSideProps and the App Router page); no "server-only" marker because Pages Router rejects it.
import { readFile } from "node:fs/promises";
import { MAX_KIS_DESK_BYTES, kisDeskMode, parseKisDesk, type KisDesk } from "./kis-desk";
import { kisShowcaseEnabled, parseKisShowcase, type KisShowcase } from "./kis-showcase";

// Same read-only token as the owner report page (compose.kis-reports.yaml). Cached so visitors never hit the trading server directly.
const TTL_MS = 5 * 60_000;
const KEEP_MS = 30 * 60_000;
let checkedAt = 0;
type Read = { desk: KisDesk | null; showcase: KisShowcase | null };
let good: { at: number; value: Read } | null = null;
let lastShowcase: { at: number; value: KisShowcase } | null = null;

async function fetchDesk(): Promise<Read | null> {
  try {
    const path = process.env.LAB_KIS_REPORT_TOKEN_FILE ?? "/run/secrets/kis_report_reader";
    const token = (await readFile(/* turbopackIgnore: true */ path, "utf8")).trim();
    if (!/^[a-f0-9]{64}$/i.test(token)) return null;
    const url = process.env.LAB_KIS_DESK_URL ?? "http://host.docker.internal:18776/api/lab/desk";
    const result = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!result.ok) return null;
    const body = await result.text();
    if (body.length > MAX_KIS_DESK_BYTES) return null;
    const raw: unknown = JSON.parse(body);
    const desk = parseKisDesk(raw);
    const showcase = raw && typeof raw === "object" ? parseKisShowcase((raw as Record<string, unknown>).showcase) : null;
    return desk || showcase ? { desk, showcase } : null;
  } catch {
    return null;
  }
}

async function cached(): Promise<Read | null> {
  const now = Date.now();
  if (now - checkedAt > TTL_MS) {
    checkedAt = now;
    const value = await fetchDesk();
    if (value) good = { at: now, value };
    if (value?.showcase) lastShowcase = { at: now, value: value.showcase };
  }
  // Keep the last good summary through a short trading-server restart, never longer than 30 minutes.
  return good && now - good.at < KEEP_MS ? good.value : null;
}

/** Returns live data only when LAB_KIS_DESK allows this viewer: "public" for everyone, "owner" for a signed-in owner. */
export async function readKisDesk(owner: boolean): Promise<KisDesk | null> {
  const mode = kisDeskMode();
  if (mode === "off" || (mode === "owner" && !owner)) return null;
  return (await cached())?.desk ?? null;
}

/**
 * Market signals, the signal scorecard and recommended strategies: market data, public unless LAB_KIS_SHOWCASE=off.
 * While the trading server is away the last values really received stay on the page with the time they arrived.
 */
export async function readKisShowcase(): Promise<{ showcase: KisShowcase; receivedAt: string; live: boolean } | null> {
  if (!kisShowcaseEnabled()) return null;
  await cached();
  return lastShowcase && { showcase: lastShowcase.value, receivedAt: new Date(lastShowcase.at).toISOString(), live: Date.now() - lastShowcase.at < TTL_MS * 2 };
}
