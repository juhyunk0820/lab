import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const KEY = /^(?=.{1,48}$)[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const DECIMAL = /^(?:0|[1-9][0-9]{0,18})$/;
const BIGINT_MAX = BigInt("9223372036854775807");
const MICROS_PER_MILLISECOND = BigInt(1000);
export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
export const FRESHNESS_MS = 5 * 60 * 1000;

export const eventCodes = {
  "docker.lifecycle": {
    "container.started": "컨테이너 시작", "container.stopped": "컨테이너 중지", "container.exited": "컨테이너 종료",
    "container.healthy": "컨테이너 상태 검사 통과", "container.unhealthy": "컨테이너 상태 검사 실패",
  },
  "probe.result": { "http.live": "웹 생존", "http.ready": "웹 준비", "db.ready": "DB 준비", "https.public": "공개 HTTPS" },
  "deploy.result": { "deploy.succeeded": "배포 성공", "deploy.failed": "배포 실패", "deploy.rolled_back": "배포 롤백" },
  "app.signal": { "app.dependency_unavailable": "앱 의존 서비스 사용 불가" },
} as const;
export type EventKind = keyof typeof eventCodes;
export const codeLabels: Record<string, string> = Object.assign({}, ...Object.values(eventCodes));

export function opsEventLabel(code: string): string {
  return code === "docker.runtime" ? "Docker 실행" : Object.hasOwn(codeLabels, code) ? codeLabels[code] : "운영 이벤트";
}

export class OpsProjectError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function badFilters(): never {
  throw new OpsProjectError(400, "INVALID_PROJECT_FILTER", "조회 범위와 시간 조건을 확인해 주세요.");
}

export function missingScope(): never {
  throw new OpsProjectError(404, "PROJECT_SCOPE_NOT_FOUND", "해당 프로젝트 안에서 조회 대상을 찾을 수 없습니다.");
}

function badCursor(): never {
  throw new OpsProjectError(400, "INVALID_CURSOR", "페이지 조회 조건이 달라졌습니다. 첫 페이지에서 다시 조회해 주세요.");
}

export function staleCursor(code: "CURSOR_EXPIRED" | "RETENTION_CHANGED"): never {
  throw new OpsProjectError(409, code, "조회 기간이 만료됐거나 보존 자료가 바뀌었습니다. 첫 페이지에서 다시 조회해 주세요.");
}

// Validate the calendar with milliseconds, but keep all six PostgreSQL fractional digits.
function utc(value: string): string | null {
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?Z$/.exec(value);
  if (!match || match[1].startsWith("0000-")) return null;
  const fraction = (match[2] ?? "").padEnd(6, "0");
  const millis = `${match[1]}.${fraction.slice(0, 3)}Z`;
  const date = new Date(millis);
  return Number.isFinite(date.getTime()) && date.toISOString() === millis ? `${match[1]}.${fraction}Z` : null;
}

function microseconds(value: string): bigint {
  return BigInt(Date.parse(value)) * MICROS_PER_MILLISECOND + BigInt(value.slice(23, 26));
}

function decimal(value: unknown): value is string {
  return typeof value === "string" && DECIMAL.test(value) && BigInt(value) <= BIGINT_MAX;
}

export type OpsEventFilters = {
  environment: string; service: string | null; kind: EventKind | null; code: string | null;
  from: string; to: string; limit: number; cursor: string | null;
};
export type OpsProjectQuery = {
  tab: "overview" | "settings" | "events"; filters: OpsEventFilters | null;
  environment: string | null; service: string | null;
};

export function projectQuery(search: URLSearchParams, now = Date.now()): OpsProjectQuery {
  const tab = search.get("tab") ?? "overview";
  if (tab !== "overview" && tab !== "settings" && tab !== "events") return badFilters();
  const allowed = tab === "events" ? ["tab", "environment", "service", "from", "to", "kind", "code", "limit", "cursor"]
    : tab === "overview" ? ["tab", "environment", "service"] : ["tab"];
  for (const key of search.keys()) if (!allowed.includes(key) || search.getAll(key).length !== 1) return badFilters();
  const environment = search.get("environment");
  const service = search.get("service") || null;
  if ((environment !== null && !KEY.test(environment)) || (service && (!environment || !KEY.test(service)))) return badFilters();
  if (tab !== "events") return { tab, filters: null, environment, service };
  if (!environment) {
    if ([...search.keys()].some(key => key !== "tab")) return badFilters();
    return { tab, filters: null, environment, service };
  }
  const kindInput = search.get("kind") || null;
  if (kindInput && !Object.hasOwn(eventCodes, kindInput)) return badFilters();
  const kind = kindInput as EventKind | null;
  const code = search.get("code") || null;
  if (code && !Object.hasOwn(kind ? eventCodes[kind] : codeLabels, code)) return badFilters();
  const cursor = search.get("cursor");
  if (cursor !== null && (!cursor || !search.get("from") || !search.get("to"))) return badCursor();
  const to = utc(search.get("to") || new Date(now).toISOString());
  const from = utc(search.get("from") || (to ? new Date(Date.parse(to) - HOUR).toISOString() : ""));
  if (!from || !to || from >= to || microseconds(to) - microseconds(from) > BigInt(DAY) * MICROS_PER_MILLISECOND
    || Date.parse(to) > now + 60_000) return badFilters();
  // Continue an already-issued cursor at the retention boundary until expiry or an epoch change.
  if (!cursor && microseconds(from) < BigInt(now - 14 * DAY) * MICROS_PER_MILLISECOND) {
    throw new OpsProjectError(400, "OUTSIDE_RETENTION_WINDOW", "이벤트는 최근 14일 범위에서 조회할 수 있습니다.");
  }
  const limit = search.get("limit") ?? "20";
  if (!/^(?:[1-9][0-9]?|100)$/.test(limit)) return badFilters();
  return { tab, filters: { environment, service, kind, code, from, to, limit: Number(limit), cursor }, environment, service };
}

export type PageAnchor = { watermark: string; epoch: string; at: string; id: string; expiresAt: number };
const CURSOR_TTL = 5 * 60 * 1000;

function signCursor(key: Buffer, projectId: string, filters: OpsEventFilters, body: string): Buffer {
  const { environment, service, kind, code, from, to, limit } = filters;
  return createHmac("sha256", key)
    .update(JSON.stringify([1, projectId, environment, service, kind, code, from, to, limit, body]))
    .digest();
}

export function encodeCursor(key: Buffer, projectId: string, filters: OpsEventFilters, anchor: PageAnchor): string {
  const body = Buffer.from(JSON.stringify(anchor)).toString("base64url");
  return `${body}.${signCursor(key, projectId, filters, body).toString("base64url")}`;
}

export function decodeCursor(key: Buffer, projectId: string, filters: OpsEventFilters, now = Date.now()): PageAnchor | null {
  if (!filters.cursor) return null;
  const match = /^([\w-]{1,512})\.([\w-]{43})$/.exec(filters.cursor);
  if (!match || !timingSafeEqual(signCursor(key, projectId, filters, match[1]), Buffer.from(match[2], "base64url"))
    || Buffer.from(match[2], "base64url").toString("base64url") !== match[2]) return badCursor();
  const value = JSON.parse(Buffer.from(match[1], "base64url").toString("utf8")) as PageAnchor;
  if (!decimal(value.watermark) || !decimal(value.epoch) || !value.at || utc(value.at) !== value.at
    || !UUID.test(value.id) || !Number.isSafeInteger(value.expiresAt)) return badCursor();
  if (value.expiresAt <= now) return staleCursor("CURSOR_EXPIRED");
  return value;
}

export function pageExpiry(now = Date.now()): number {
  return now + CURSOR_TTL;
}

const environmentKinds = ["development", "production"] as const;
const serviceKinds = ["web", "api", "worker", "db", "other"] as const;
const projectFields = ["name", "description", "portfolioRef"];
const environmentFields = ["environmentKey", "environmentLabel", "environmentKind"];
const serviceFields = ["serviceKey", "serviceLabel", "serviceKind"];

type Action = "create" | "edit" | "activate" | "archive";
export type RegistrationForm = { action: Action; [field: string]: string };

function badForm(): never {
  throw new OpsProjectError(400, "INVALID_REGISTRATION_FORM", "등록 정보와 입력값을 확인해 주세요.");
}

export function parseRegistrationForm(form: URLSearchParams, projectKey: string | null): RegistrationForm {
  const action = form.get("action");
  if (projectKey === null ? action !== "create" : action !== "edit" && action !== "activate" && action !== "archive") return badForm();
  const fields = action === "create" ? ["projectKey", ...projectFields, ...environmentFields, ...serviceFields]
    : action === "edit" ? [...projectFields, ...environmentFields, ...serviceFields]
    : action === "activate" ? ["bindingId"] : ["confirm"];
  const allowed = ["action", "csrf", ...(projectKey === null ? [] : ["expectedRevision"]), ...fields];
  for (const key of form.keys()) if (!allowed.includes(key) || form.getAll(key).length !== 1) return badForm();
  const command: RegistrationForm = { action: action as Action };
  if (projectKey !== null) {
    const revision = form.get("expectedRevision");
    if (!decimal(revision) || revision === "0") return badForm();
    command.expectedRevision = revision;
  }
  for (const field of fields) {
    const value = form.get(field);
    if (value === null) continue;
    const text = field.endsWith("Key") || field === "portfolioRef" ? value.trim().toLowerCase() : value.trim();
    if (text.includes("\0") || text.includes("\uFFFD")) return badForm();
    if ((field.endsWith("Key") || (field === "portfolioRef" && text !== "")) && !KEY.test(text)) return badForm();
    if (field.endsWith("Id") && !UUID.test(text)) return badForm();
    if ((field === "name" || field.endsWith("Label")) && (!text || [...text].length > 120 || /[\u0000-\u001f\u007f-\u009f]/.test(text))) return badForm();
    if (field === "description" && [...text].length > 2000) return badForm();
    if (field === "environmentKind" && !environmentKinds.some(kind => kind === text)) return badForm();
    if (field === "serviceKind" && !serviceKinds.some(kind => kind === text)) return badForm();
    command[field] = text;
  }
  if (action === "create") {
    if (["projectKey", "name", ...environmentFields, ...serviceFields].some(field => !command[field])) return badForm();
    command.description ??= "";
  }
  if (action === "activate" && !command.bindingId) return badForm();
  if (action === "archive") {
    if (command.confirm !== "yes") return badForm();
    delete command.confirm;
  }
  if (action === "edit") {
    if (!fields.some(field => Object.hasOwn(command, field))) return badForm();
    if (!command.environmentKey && [...environmentFields, ...serviceFields].some(field => command[field])) return badForm();
    if (command.environmentKey && !command.environmentLabel && !command.serviceKey) return badForm();
    if (command.environmentKind && (!command.environmentLabel || (command.serviceKey && !command.serviceKind))) return badForm();
    if (Boolean(command.serviceKey) !== Boolean(command.serviceLabel) || (command.serviceKind && !command.serviceKey)) return badForm();
  }
  return command;
}
