import "server-only";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { requireOwner } from "./access";

const EVENTS = ["web.ready", "web.started", "web.unhealthy", "web.healthy", "web.stopped", "web.restarted", "web.died"];
type LogEvent = { at: string; level: "INFO" | "WARN" | "ERROR"; event: string };
export type OwnerLogSnapshot = { state: "disconnected" | "invalid" | "stale" | "empty" | "fresh"; collectedAt?: string; events: LogEvent[]; truncated?: boolean };

/** Only this owner-checked entry point accesses the fixed server-side snapshot. */
export async function readOwnerLogSnapshot(request: Request): Promise<OwnerLogSnapshot | Response> {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const path = process.env.LAB_LOG_SNAPSHOT;
  if (!path) return { state: "disconnected", events: [] };
  if (!isAbsolute(path)) return { state: "invalid", events: [] };
  let raw: string;
  try {
    if ((await stat(path)).size > 65536) return { state: "invalid", events: [] };
    raw = await readFile(path, "utf8");
  } catch { return { state: "disconnected", events: [] }; }
  try {
    if (Buffer.byteLength(raw) > 65536) return { state: "invalid", events: [] };
    const data = JSON.parse(raw);
    const collectedAt = Date.parse(data.collectedAt);
    if (data.version !== 1 || data.project !== "lab-prod" || data.service !== "web" || !Array.isArray(data.events) || typeof data.collectedAt !== "string" || !Number.isFinite(collectedAt) || collectedAt > Date.now() + 60_000) return { state: "invalid", events: [] };
    const events: LogEvent[] = [];
    for (const row of data.events.slice(-100)) {
      const at = Date.parse(row?.at);
      if (typeof row?.at !== "string" || !Number.isFinite(at) || at > collectedAt + 60_000 || !["INFO", "WARN", "ERROR"].includes(row.level) || !EVENTS.includes(row.event)) return { state: "invalid", events: [] };
      // Rebuild the DTO, so unknown fields and free text never reach the browser.
      events.push({ at: new Date(at).toISOString(), level: row.level, event: row.event });
    }
    return { state: Date.now() - collectedAt > 300_000 ? "stale" : events.length ? "fresh" : "empty", collectedAt: new Date(collectedAt).toISOString(), events, truncated: data.events.length > 100 };
  } catch { return { state: "invalid", events: [] }; }
}
