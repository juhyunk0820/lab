import "server-only";
import { createHash } from "node:crypto";
import { COLLECTION_TTL_MS, eventDescriptions, type EventCode, type LogEvent, type OwnerLogSnapshot } from "./access-logs";
import type { PublicDatabaseReadiness } from "./public-db";

export const OWNER_CONSOLE_SCOPE = { project: "lab-prod", environment: "prod", service: "web", label: "Lab 운영 웹" } as const;
export const WEB_EVIDENCE_TTL_MS = 120_000;
export const OWNER_EVENT_PAGE_SIZE = 20;
export type OwnerConsoleFilters = {
  environment: "prod"; service: "web"; level: "all" | LogEvent["level"]; range: "15m" | "1h";
  event: "all" | EventCode; q: string; page: number; until: string; revision: string | null;
};
export class OwnerConsoleQueryError extends Error {
  readonly status: 400 | 403 | 409;
  readonly code: string;
  constructor(status: 400 | 403 | 409, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

/** Parse only bounded, supported selectors. Unknown keys never select a file or a target. */
export function parseOwnerConsoleFilters(url: URL, now = Date.now()): OwnerConsoleFilters {
  const fields = ["environment", "service", "level", "range", "event", "q", "page", "until", "revision"];
  if (url.search.length > 2048 || fields.some(key => url.searchParams.getAll(key).length > 1)) throw new OwnerConsoleQueryError(400, "INVALID_LOG_QUERY", "조회 조건을 확인해 주세요.");
  const get = (key: string, fallback: string) => url.searchParams.get(key) ?? fallback;
  const environment = get("environment", "prod");
  const service = get("service", "web");
  if (environment !== "prod" || service !== "web") throw new OwnerConsoleQueryError(403, "LOG_SCOPE_NOT_ALLOWED", "등록된 Lab 운영 웹만 조회할 수 있습니다.");
  const level = get("level", "all");
  const range = get("range", "15m");
  const event = get("event", "all");
  const rawQuery = get("q", "").normalize("NFC");
  const q = rawQuery.trim();
  const page = get("page", "1");
  const until = get("until", new Date(now).toISOString());
  const end = Date.parse(until);
  const revision = url.searchParams.get("revision");
  if (!["all", "INFO", "WARN", "ERROR"].includes(level) || !["15m", "1h"].includes(range) || (event !== "all" && !Object.hasOwn(eventDescriptions, event))
    || [...q].length > 80 || /[\x00-\x1f\x7f]/.test(rawQuery) || !/^[1-5]$/.test(page)
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(until) || !Number.isFinite(end) || end > now + 60_000 || end < now - 300_000
    || (revision !== null && !/^[0-9a-f]{64}$/.test(revision)) || (page !== "1" && (!revision || !url.searchParams.has("until")))) {
    throw new OwnerConsoleQueryError(400, "INVALID_LOG_QUERY", "조회 조건을 확인해 주세요. 오래된 페이지는 다시 조회해 주세요.");
  }
  return { environment, service, level: level as OwnerConsoleFilters["level"], range: range as OwnerConsoleFilters["range"], event: event as OwnerConsoleFilters["event"], q, page: Number(page), until, revision };
}

export type OwnerConsoleEvent = LogEvent & { title: string; description: string; source: "docker-state" };
export type OwnerConsoleData = {
  version: 1; generatedAt: string; scope: typeof OWNER_CONSOLE_SCOPE;
  options: { environments: readonly ["prod"]; services: readonly ["web"]; levels: readonly ["all", "INFO", "WARN", "ERROR"]; ranges: readonly ["15m", "1h"]; events: EventCode[] };
  filters: OwnerConsoleFilters;
  collection: { state: OwnerLogSnapshot["state"]; source: "docker-state-snapshot"; collectedAt: string | null; ageSeconds: number | null; truncated: boolean; retainedCount: number };
  health: {
    web: { state: "healthy" | "unhealthy" | "unknown"; source: "docker-health-events"; observedAt: string | null; event: EventCode | null; reason: "recent-positive" | "recent-negative" | "no-current-evidence" | "collection-unavailable" | "lifecycle-transition" };
    database: {
      state: PublicDatabaseReadiness["state"] | "unknown";
      source: "public-role-query" | "not-connected"; target: "current-web"; observedAt: string | null;
      reason: PublicDatabaseReadiness["reason"] | "not-checked";
      label: "정상" | "연결 확인 실패" | "미설정" | "미확인"; description: string;
    };
  };
  events: OwnerConsoleEvent[];
  pagination: { page: number; pageSize: 20; total: number; totalPages: number; revision: string | null; previous: string | null; next: string | null };
  capabilities: { applicationLogs: false; stream: false; export: false; operationalWrites: false; multipleScopes: false };
};

function webHealth(snapshot: OwnerLogSnapshot, now: number): OwnerConsoleData["health"]["web"] {
  const empty = { state: "unknown", source: "docker-health-events", observedAt: null, event: null } as const;
  // At a tied timestamp, negative observations win; second-resolution snapshots cannot prove order.
  const rank = (event: EventCode) => ["web.died", "web.stopped", "web.unhealthy"].includes(event) ? 2 : ["web.started", "web.restarted"].includes(event) ? 1 : 0;
  const latest = snapshot.events.filter(row => Date.parse(row.at) <= now)
    .sort((a, b) => b.at.localeCompare(a.at) || rank(b.event) - rank(a.event))[0];
  const base = latest ? { source: "docker-health-events", observedAt: latest.at, event: latest.event } as const : empty;
  if (!["fresh", "empty"].includes(snapshot.state)) return { ...base, state: "unknown", reason: "collection-unavailable" };
  if (!latest) return { ...empty, reason: "no-current-evidence" };
  if (now - Date.parse(latest.at) > WEB_EVIDENCE_TTL_MS || snapshot.events.some(row => Date.parse(row.at) > now)) return { ...base, state: "unknown", reason: "no-current-evidence" };
  if (["web.ready", "web.healthy"].includes(latest.event)) return { ...base, state: "healthy", reason: "recent-positive" };
  if (["web.died", "web.stopped", "web.unhealthy"].includes(latest.event)) return { ...base, state: "unhealthy", reason: "recent-negative" };
  return { ...base, state: "unknown", reason: "lifecycle-transition" };
}

function databaseHealth(readiness?: PublicDatabaseReadiness): OwnerConsoleData["health"]["database"] {
  const state = readiness?.state ?? "unknown";
  const labels = { ready: "정상", error: "연결 확인 실패", "not-configured": "미설정", unknown: "미확인" } as const;
  const descriptions = {
    ready: "현재 웹에 연결된 DB의 읽기 전용 SQL 준비 확인을 완료했습니다.",
    error: readiness?.reason === "check-timeout" ? "현재 웹에 연결된 DB의 준비 확인이 시간 제한을 넘었습니다. DB 자체 장애를 뜻하지는 않습니다." : "현재 웹에 연결된 DB의 SQL 준비 상태를 확인하지 못했습니다. 연결·권한·설정을 확인해 주세요.",
    "not-configured": "현재 웹에 DB 연결 설정이 없습니다. DB 자체 장애를 뜻하지는 않습니다.",
    unknown: "현재 웹에 연결된 DB의 SQL 준비 상태를 아직 확인하지 않았습니다.",
  };
  return {
    state, source: readiness ? "public-role-query" : "not-connected", target: "current-web",
    observedAt: readiness?.observedAt ?? null, reason: readiness?.reason ?? "not-checked",
    label: labels[state], description: descriptions[state],
  };
}

/** Builds a minimal DTO from an already validated snapshot; performs no I/O or authentication. */
export function buildOwnerConsoleData(snapshot: OwnerLogSnapshot, filters: OwnerConsoleFilters, now = Date.now(), database?: PublicDatabaseReadiness): OwnerConsoleData {
  const collected = snapshot.collectedAt ? Date.parse(snapshot.collectedAt) : null;
  const sourceAvailable = collected !== null && ["fresh", "empty", "stale"].includes(snapshot.state);
  // Recompute staleness at assembly time as a read may cross the freshness boundary.
  if (collected !== null && now - collected > COLLECTION_TTL_MS && ["fresh", "empty"].includes(snapshot.state)) snapshot = { ...snapshot, state: "stale" };
  const revision = sourceAvailable ? createHash("sha256").update(JSON.stringify({ collectedAt: snapshot.collectedAt, events: snapshot.events })).digest("hex") : null;
  if (filters.revision && filters.revision !== revision) throw new OwnerConsoleQueryError(409, "LOG_SNAPSHOT_CHANGED", "수집 자료가 바뀌었습니다. 첫 페이지부터 다시 조회해 주세요.");
  const end = Date.parse(filters.until);
  const start = end - (filters.range === "15m" ? 900_000 : 3_600_000);
  const rows = snapshot.events.filter(row => {
    const at = Date.parse(row.at);
    const text = `${row.event} ${eventDescriptions[row.event].join(" ")}`.normalize("NFC").toLocaleLowerCase("ko-KR");
    return at >= start && at <= end && (filters.level === "all" || row.level === filters.level) && (filters.event === "all" || row.event === filters.event) && text.includes(filters.q.toLocaleLowerCase("ko-KR"));
  }).sort((a, b) => b.at.localeCompare(a.at) || a.event.localeCompare(b.event));
  const totalPages = Math.max(1, Math.ceil(rows.length / OWNER_EVENT_PAGE_SIZE));
  if (filters.page > totalPages) throw new OwnerConsoleQueryError(400, "LOG_PAGE_OUT_OF_RANGE", "조회할 수 있는 페이지 범위를 벗어났습니다.");
  function pageLink(page: number): string {
    const values = new URLSearchParams({ environment: filters.environment, service: filters.service, level: filters.level, range: filters.range, event: filters.event, q: filters.q, until: filters.until, page: String(page), revision: revision! });
    return `/admin/logs?${values}`;
  }
  return {
    version: 1, generatedAt: new Date(now).toISOString(), scope: { ...OWNER_CONSOLE_SCOPE },
    options: { environments: ["prod"], services: ["web"], levels: ["all", "INFO", "WARN", "ERROR"], ranges: ["15m", "1h"], events: Object.keys(eventDescriptions) as EventCode[] },
    filters: { ...filters, revision },
    collection: { state: snapshot.state, source: "docker-state-snapshot", collectedAt: snapshot.collectedAt ?? null, ageSeconds: collected === null ? null : Math.max(0, Math.floor((now - collected) / 1000)), truncated: snapshot.truncated === true, retainedCount: snapshot.events.length },
    health: { web: webHealth(snapshot, now), database: databaseHealth(database) },
    events: rows.slice((filters.page - 1) * OWNER_EVENT_PAGE_SIZE, filters.page * OWNER_EVENT_PAGE_SIZE).map(row => ({ at: row.at, level: row.level, event: row.event, title: eventDescriptions[row.event][0], description: eventDescriptions[row.event][1], source: "docker-state" })),
    pagination: { page: filters.page, pageSize: OWNER_EVENT_PAGE_SIZE, total: rows.length, totalPages, revision, previous: revision && filters.page > 1 ? pageLink(filters.page - 1) : null, next: revision && filters.page < totalPages ? pageLink(filters.page + 1) : null },
    capabilities: { applicationLogs: false, stream: false, export: false, operationalWrites: false, multipleScopes: false },
  };
}
