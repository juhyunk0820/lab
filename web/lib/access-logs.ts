import "server-only";
import { open } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { requireOwner } from "./access";

export const eventDescriptions = {
  "web.ready": ["웹 응답 정상", "운영 웹이 생존 확인 요청에 응답했습니다."],
  "web.started": ["웹 컨테이너 시작", "Docker가 운영 웹 컨테이너를 시작했습니다."],
  "web.unhealthy": ["웹 상태 검사 실패", "Docker가 운영 웹을 비정상으로 판정했습니다. 이후 정상 판정이 있었는지 확인하세요."],
  "web.healthy": ["웹 상태 검사 통과", "Docker가 운영 웹을 정상으로 판정했습니다."],
  "web.stopped": ["웹 컨테이너 정지", "Docker가 운영 웹 컨테이너의 정지를 기록했습니다."],
  "web.restarted": ["웹 컨테이너 재시작", "Docker가 재시작을 기록했습니다. 이후 웹 응답이 정상인지 확인하세요."],
  "web.died": ["웹 프로세스 종료", "컨테이너의 주 프로세스가 종료됐습니다. 배포 시각과 이후 시작 기록을 함께 확인하세요."],
} as const;
export type EventCode = keyof typeof eventDescriptions;
export type LogEvent = { at: string; level: "INFO" | "WARN" | "ERROR"; event: EventCode };
export type OwnerLogSnapshot = { state: "disconnected" | "invalid" | "stale" | "empty" | "fresh"; collectedAt?: string; events: LogEvent[]; truncated?: boolean };
export const MAX_SNAPSHOT_BYTES = 65_536;
export const COLLECTION_TTL_MS = 300_000;
const eventLevels: Record<EventCode, LogEvent["level"]> = {
  "web.ready": "INFO", "web.started": "INFO", "web.stopped": "INFO", "web.healthy": "INFO",
  "web.died": "WARN", "web.restarted": "WARN", "web.unhealthy": "ERROR",
};

/** Pure validation/projection. This function performs no file or credential access. */
export function decodeOwnerLogSnapshot(raw: string, now = Date.now()): OwnerLogSnapshot {
  const invalid: OwnerLogSnapshot = { state: "invalid", events: [] };
  if (Buffer.byteLength(raw) > MAX_SNAPSHOT_BYTES) return invalid;
  try {
    const data = JSON.parse(raw);
    const collectedAt = typeof data?.collectedAt === "string" ? Date.parse(data.collectedAt) : NaN;
    if (data?.version !== 1 || data.project !== "lab-prod" || data.service !== "web" || !Array.isArray(data.events) || !Number.isFinite(collectedAt) || collectedAt > now + 60_000) return invalid;
    const events: LogEvent[] = [];
    for (const row of data.events) {
      const at = typeof row?.at === "string" ? Date.parse(row.at) : NaN;
      if (!Number.isFinite(at) || at > Math.min(collectedAt + 60_000, now + 60_000) || typeof row.event !== "string" || !Object.hasOwn(eventDescriptions, row.event)) return invalid;
      const event = row.event as EventCode;
      if (row.level !== eventLevels[event]) return invalid;
      // Only these classified fields survive. Raw messages, keys and nested data do not.
      events.push({ at: new Date(at).toISOString(), level: eventLevels[event], event });
    }
    events.sort((left, right) => left.at.localeCompare(right.at));
    return {
      state: now - collectedAt > COLLECTION_TTL_MS ? "stale" : events.length ? "fresh" : "empty",
      collectedAt: new Date(collectedAt).toISOString(), events: events.slice(-100), truncated: events.length > 100,
    };
  } catch { return invalid; }
}

export function recentEventGroups(events: LogEvent[]): LogEvent[][] {
  const groups: LogEvent[][] = [];
  for (const event of [...events].sort((a, b) => a.at.localeCompare(b.at)).reverse()) {
    const group = groups.at(-1);
    const prior = group?.at(-1);
    if (group && prior && event.event === "web.ready" && prior.event === event.event &&
        prior.level === event.level && Date.parse(prior.at) - Date.parse(event.at) <= 90_000) {
      group.push(event);
    } else {
      groups.push([event]);
    }
  }
  return groups;
}

/** Only this owner-checked entry point accesses the fixed server-side snapshot. */
export async function readOwnerLogSnapshot(request: Request): Promise<OwnerLogSnapshot | Response> {
  const owner = await requireOwner(request);
  if (owner instanceof Response) return owner;
  const path = process.env.LAB_LOG_SNAPSHOT;
  if (!path) return { state: "disconnected", events: [] };
  if (!isAbsolute(path)) return { state: "invalid", events: [] };
  let file;
  try {
    file = await open(path, "r");
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_SNAPSHOT_BYTES) return { state: "invalid", events: [] };
    // The open descriptor survives atomic replacement. A growing file cannot cause an unbounded read.
    const buffer = Buffer.alloc(MAX_SNAPSHOT_BYTES + 1);
    let size = 0;
    while (size < buffer.length) {
      const { bytesRead } = await file.read(buffer, size, buffer.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size > MAX_SNAPSHOT_BYTES) return { state: "invalid", events: [] };
    try { return decodeOwnerLogSnapshot(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size))); }
    catch { return { state: "invalid", events: [] }; }
  } catch { return { state: "disconnected", events: [] }; }
  finally { await file?.close().catch(() => {}); }
}
