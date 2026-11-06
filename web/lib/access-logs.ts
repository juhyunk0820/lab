import "server-only";
import { readFile, stat } from "node:fs/promises";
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
type EventCode = keyof typeof eventDescriptions;
type LogEvent = { at: string; level: "INFO" | "WARN" | "ERROR"; event: EventCode };
export type OwnerLogSnapshot = { state: "disconnected" | "invalid" | "stale" | "empty" | "fresh"; collectedAt?: string; events: LogEvent[]; truncated?: boolean };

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
      if (typeof row?.at !== "string" || !Number.isFinite(at) || at > collectedAt + 60_000 || !["INFO", "WARN", "ERROR"].includes(row.level) || typeof row.event !== "string" || !Object.hasOwn(eventDescriptions, row.event)) return { state: "invalid", events: [] };
      // Rebuild the DTO, so unknown fields and free text never reach the browser.
      events.push({ at: new Date(at).toISOString(), level: row.level, event: row.event });
    }
    return { state: Date.now() - collectedAt > 300_000 ? "stale" : events.length ? "fresh" : "empty", collectedAt: new Date(collectedAt).toISOString(), events, truncated: data.events.length > 100 };
  } catch { return { state: "invalid", events: [] }; }
}
