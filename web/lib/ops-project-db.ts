import "server-only";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { Pool, type PoolClient } from "pg";
import {
  decodeCursor, encodeCursor, FRESHNESS_MS, missingScope, OpsProjectError, pageExpiry, staleCursor,
  type OpsEventFilters, type OpsProjectQuery, type RegistrationForm,
} from "./ops-project-contract";

type Role = "reader" | "registrar";
type Configuration = { reader: Pool; registrar: Pool; cursorKey: Buffer };
let configuration: Promise<Configuration> | undefined;

async function readSecret(path: string | undefined, maximum: number): Promise<string> {
  if (!path || !isAbsolute(path)) throw new Error("Missing ops secret path");
  const info = await stat(path);
  if (!info.isFile() || info.size < 1 || info.size > maximum) throw new Error("Invalid ops secret file");
  const value = (await readFile(path, "utf8")).replace(/\r?\n$/, "");
  if (!value || Buffer.byteLength(value) > maximum || /[\0\r\n]/.test(value)) throw new Error("Invalid ops secret");
  return value;
}

function poolFor(dsn: string, role: Role): Pool {
  const url = new URL(dsn);
  if (!["postgresql:", "postgres:"].includes(url.protocol) || !url.hostname || !/^[a-zA-Z0-9_]+$/.test(url.username)
    || !url.password || !/^\/[a-zA-Z0-9_-]+$/.test(url.pathname) || url.search || url.hash) throw new Error("Invalid ops database URL");
  const pool = new Pool({
    host: url.hostname.replace(/^\[|\]$/g, ""), port: url.port ? Number(url.port) : 5432,
    database: url.pathname.slice(1), user: url.username, password: decodeURIComponent(url.password),
    max: 2, connectionTimeoutMillis: 1500, statement_timeout: 1200, query_timeout: 1600, lock_timeout: 500,
    idle_in_transaction_session_timeout: 3000, idleTimeoutMillis: 10000, maxLifetimeSeconds: 60, allowExitOnIdle: true,
    application_name: `lab-web-ops-${role}`,
    options: `-c role=lab_ops_${role}${role === "reader" ? " -c default_transaction_read_only=on" : ""}`,
  });
  pool.on("error", () => {});
  return pool;
}

function getConfiguration(): Promise<Configuration> {
  configuration ??= (async () => {
    const [reader, registrar, encodedKey] = await Promise.all([
      readSecret(process.env.LAB_OPS_READER_DB_URL_FILE, 2048),
      readSecret(process.env.LAB_OPS_REGISTRAR_DB_URL_FILE, 2048),
      readSecret(process.env.LAB_OPS_CURSOR_KEY_FILE, 128),
    ]);
    const hex = /^[0-9a-fA-F]{64}$/.test(encodedKey);
    const cursorKey = Buffer.from(encodedKey, hex ? "hex" : "base64url");
    if (cursorKey.length !== 32 || (!hex && cursorKey.toString("base64url") !== encodedKey)) throw new Error("Invalid ops cursor key");
    return { reader: poolFor(reader, "reader"), registrar: poolFor(registrar, "registrar"), cursorKey };
  })().catch(error => {
    configuration = undefined;
    throw error;
  });
  return configuration;
}

// Use text projections so pg never converts microseconds to milliseconds or bigint to Number.
const utc = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const projectFields = `id, key, name, description, portfolio_ref AS "portfolioRef", state, revision::text,
  ${utc("archived_at")} AS "archivedAt"`;
const latestBatch = "ORDER BY collected_at DESC, received_at DESC, id DESC LIMIT 1";

export type Project = {
  id: string; key: string; name: string; description: string; portfolioRef: string | null;
  state: "draft" | "active" | "archived"; revision: string; archivedAt: string | null;
};
export type Environment = { id: string; key: string; label: string; kind: string };
export type Service = Environment & { environmentId: string };
export type Scope = { project: Project; environments: Environment[]; services: Service[] };
export type Source = {
  id: string; serviceId: string; key: string; kind: string; bindingId: string | null; generation: number | null;
  lastCollectedAt: string | null; lastSuccessAt: string | null; lastObservedAt: string | null;
  windowFrom: string | null; windowTo: string | null; attemptResult: string | null;
  coverage: string | null; gapReason: string | null;
  state: "unregistered" | "no_collection" | "recent" | "stale" | "partial" | "collection_failed";
};
export type Binding = {
  id: string; serviceId: string; sourceKey: string; kind: string; generation: number; hostKey: string; targetKey: string;
  state: "candidate" | "active"; verifiedAt: string | null; verified: boolean;
};
export type Check = {
  serviceId: string; sourceId: string; bindingId: string; generation: number; code: string; checkKey: string | null;
  result: string; statusCode: number | null; observedAt: string; eventId: string; eventAt: string;
  state: "pass" | "fail" | "unknown" | "stale";
};
type EventRow = {
  id: string; service: string; source: string; kind: string; code: string; eventAt: string;
  observedAt: string; occurredAt: string | null; receivedAt: string; generation: number;
  payload: Record<string, unknown>;
};
export type OpsEvent = Omit<EventRow, "payload"> & {
  timeSource: "occurred" | "observed"; payload: Record<string, string | number>;
};
export type ProjectListEntry = Scope & {
  capabilities: { serviceId: string; kinds: string[]; lastCollectedAt: string | null; lastObservedAt: string | null }[];
};
export type ProjectDetail = Scope & {
  selected: { environment: Environment | null; service: Service | null };
  sources: Source[]; checks: Check[]; bindings: Binding[];
  events: OpsEvent[]; page: { from: string; to: string; nextCursor: string | null; watermark: string; retentionEpoch: string } | null;
};

async function snapshot<T>(read: (client: PoolClient, cursorKey: Buffer) => Promise<T>): Promise<T> {
  const { reader, cursorKey } = await getConfiguration();
  const client = await reader.connect();
  let discard = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await read(client, cursorKey);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); }
    catch { discard = true; }
    throw error;
  } finally { client.release(discard); }
}

export async function listOpsProjects(archived: boolean): Promise<ProjectListEntry[]> {
  return snapshot(async client => {
    const { rows: projects } = await client.query<Project>(`SELECT ${projectFields}
      FROM ops.projects WHERE (state = 'archived') = $1 ORDER BY key`, [archived]);
    if (!projects.length) return [];
    const ids = projects.map(project => project.id);
    const { rows: environments } = await client.query<Environment & { projectId: string }>(`
      SELECT id, project_id AS "projectId", key, label, kind FROM ops.environments
      WHERE project_id = ANY($1::uuid[]) ORDER BY key`, [ids]);
    const { rows: services } = await client.query<Service & { projectId: string }>(`
      SELECT id, project_id AS "projectId", environment_id AS "environmentId", key, label, kind
      FROM ops.services WHERE project_id = ANY($1::uuid[]) ORDER BY key`, [ids]);
    const { rows: capabilities } = await client.query<ProjectListEntry["capabilities"][number] & { projectId: string }>(`
      SELECT s.project_id AS "projectId", s.service_id AS "serviceId", array_agg(DISTINCT s.kind ORDER BY s.kind) AS kinds,
        ${utc("max(latest.collected_at)")} AS "lastCollectedAt", ${utc("max(observed.observed_at)")} AS "lastObservedAt"
      FROM ops.sources s JOIN ops.source_bindings b ON b.source_id = s.id AND b.state = 'active'
      LEFT JOIN LATERAL (
        SELECT collected_at FROM ops.ingest_batches WHERE binding_id = b.id ${latestBatch}
      ) latest ON true
      LEFT JOIN LATERAL (
        SELECT max(observed_at) AS observed_at FROM ops.events WHERE binding_id = b.id AND project_id = s.project_id
      ) observed ON true
      WHERE s.project_id = ANY($1::uuid[]) GROUP BY s.project_id, s.service_id`, [ids]);
    return projects.map(project => ({
      project,
      environments: environments.filter(row => row.projectId === project.id).map(({ projectId: _id, ...row }) => row),
      services: services.filter(row => row.projectId === project.id).map(({ projectId: _id, ...row }) => row),
      capabilities: capabilities.filter(row => row.projectId === project.id).map(({ projectId: _id, ...row }) => row),
    }));
  });
}

function isStale(value: string, now: number): boolean {
  return now - Date.parse(value) >= FRESHNESS_MS;
}

async function readSources(client: PoolClient, ids: string[], now: number): Promise<Source[]> {
  const { rows } = await client.query<Omit<Source, "state">>(`
    SELECT s.id, s.service_id AS "serviceId", s.key, s.kind, b.id AS "bindingId", b.generation,
      ${utc("latest.collected_at")} AS "lastCollectedAt", ${utc("successful.collected_at")} AS "lastSuccessAt",
      ${utc("observed.observed_at")} AS "lastObservedAt",
      ${utc("latest.window_from")} AS "windowFrom", ${utc("latest.window_to")} AS "windowTo",
      latest.attempt_result AS "attemptResult", latest.coverage, latest.gap_reason AS "gapReason"
    FROM ops.sources s
    LEFT JOIN ops.source_bindings b ON b.source_id = s.id AND b.state = 'active'
    LEFT JOIN LATERAL (
      SELECT collected_at, window_from, window_to, attempt_result, coverage, gap_reason FROM ops.ingest_batches
      WHERE binding_id = b.id ${latestBatch}
    ) latest ON true
    LEFT JOIN LATERAL (
      SELECT collected_at FROM ops.ingest_batches WHERE binding_id = b.id AND attempt_result = 'ok' ${latestBatch}
    ) successful ON true
    LEFT JOIN LATERAL (
      SELECT max(observed_at) AS observed_at FROM ops.events WHERE binding_id = b.id AND project_id = s.project_id
    ) observed ON true
    WHERE s.service_id = ANY($1::uuid[]) ORDER BY s.service_id, s.key`, [ids]);
  return rows.map(row => {
    let state: Source["state"] = "recent";
    if (!row.bindingId) state = "unregistered";
    else if (!row.lastCollectedAt) state = "no_collection";
    else if (isStale(row.lastCollectedAt, now)) state = "stale";
    else if (row.attemptResult === "partial") state = "partial";
    else if (row.attemptResult === "failed") state = "collection_failed";
    return { ...row, state };
  });
}

async function readChecks(client: PoolClient, projectId: string, ids: string[], now: number): Promise<Check[]> {
  const { rows } = await client.query<Omit<Check, "state">>(`
    SELECT DISTINCT ON (s.id, evidence.code, evidence.key)
      s.service_id AS "serviceId", s.id AS "sourceId", b.id AS "bindingId", b.generation,
      evidence.code, evidence.key AS "checkKey", evidence.result, e.id AS "eventId",
      (e.payload ->> 'statusCode')::integer AS "statusCode",
      ${utc("e.observed_at")} AS "observedAt", ${utc("e.event_at")} AS "eventAt"
    FROM ops.sources s
    JOIN ops.source_bindings b ON b.source_id = s.id AND b.state = 'active'
    JOIN ops.events e ON e.project_id = s.project_id AND e.source_id = s.id AND e.binding_id = b.id
    CROSS JOIN LATERAL (
      SELECT CASE WHEN e.event_kind = 'docker.lifecycle' THEN 'docker.runtime' ELSE e.event_code END AS code,
        e.payload ->> 'checkKey' AS key,
        CASE WHEN e.event_kind = 'probe.result' THEN e.payload ->> 'result'
          WHEN e.event_code IN ('container.started', 'container.healthy', 'container.unhealthy') THEN 'pass'
          WHEN e.event_code IN ('container.stopped', 'container.exited') THEN 'fail'
          ELSE 'unknown' END AS result
    ) evidence
    WHERE s.project_id = $1 AND s.service_id = ANY($2::uuid[])
      AND e.event_kind IN ('docker.lifecycle', 'probe.result')
    ORDER BY s.id, evidence.code, evidence.key, e.event_at DESC, e.observed_at DESC, e.id DESC`, [projectId, ids]);
  return rows.map(row => ({
    ...row,
    state: isStale(row.eventAt, now) ? "stale" : row.result === "pass" || row.result === "fail" ? row.result : "unknown",
  }));
}

async function readBindings(client: PoolClient, projectId: string, now: number): Promise<Binding[]> {
  const { rows } = await client.query<Binding>(`
    SELECT b.id, s.service_id AS "serviceId", s.key AS "sourceKey", s.kind, b.generation,
      b.host_key AS "hostKey", b.target_key AS "targetKey", b.state, ${utc("b.verified_at")} AS "verifiedAt",
      COALESCE(b.verified_digest = b.config_digest AND b.verified_at >= $2::timestamptz
        AND b.verified_at <= $3::timestamptz, false) AS verified
    FROM ops.sources s JOIN ops.source_bindings b ON b.source_id = s.id
    WHERE s.project_id = $1 AND b.state IN ('candidate', 'active') ORDER BY s.key, b.generation DESC`,
    [projectId, new Date(now - 15 * 60_000).toISOString(), new Date(now).toISOString()]);
  return rows;
}

const eventPayloadFields: Record<string, readonly string[]> = {
  "docker.lifecycle": ["instanceRef", "exitCode"],
  "probe.result": ["checkKey", "result", "statusCode", "latencyMs", "reasonCode"],
  "deploy.result": ["deploymentRef", "revision", "imageDigest", "releaseVersion", "restoredRevision"],
  "app.signal": ["severity", "componentKey", "traceRef"],
};

function eventView({ payload, ...row }: EventRow): OpsEvent {
  const safePayload: OpsEvent["payload"] = {};
  for (const field of eventPayloadFields[row.kind] ?? []) {
    const value = payload[field];
    if (typeof value === "string" || typeof value === "number") safePayload[field] = value;
  }
  return { ...row, timeSource: row.occurredAt ? "occurred" : "observed", payload: safePayload };
}

type SnapshotProject = Project & { watermark: string; epoch: string };
function publicProject({ watermark: _watermark, epoch: _epoch, ...project }: SnapshotProject): Project {
  return project;
}

async function readEvents(
  client: PoolClient, cursorKey: Buffer, project: SnapshotProject, environment: Environment, service: Service | null,
  filters: OpsEventFilters, now: number,
): Promise<Pick<ProjectDetail, "events" | "page">> {
  const anchor = decodeCursor(cursorKey, project.id, filters, now);
  if (anchor && anchor.epoch !== project.epoch) staleCursor("RETENTION_CHANGED");
  const watermark = anchor?.watermark ?? project.watermark;
  const { rows } = await client.query<EventRow>(`
    SELECT e.id, sv.key AS service, s.key AS source, b.generation,
      e.event_kind AS kind, e.event_code AS code, e.payload,
      ${utc("e.event_at")} AS "eventAt", ${utc("e.observed_at")} AS "observedAt",
      ${utc("e.occurred_at")} AS "occurredAt", ${utc("e.received_at")} AS "receivedAt"
    FROM ops.events e
    JOIN ops.services sv ON sv.id = e.service_id AND sv.project_id = e.project_id AND sv.environment_id = e.environment_id
    JOIN ops.sources s ON s.id = e.source_id AND s.service_id = e.service_id AND s.project_id = e.project_id
    JOIN ops.source_bindings b ON b.id = e.binding_id AND b.source_id = s.id
    WHERE e.project_id = $1 AND e.environment_id = $2 AND ($3::uuid IS NULL OR e.service_id = $3)
      AND e.event_at >= $4::timestamptz AND e.event_at < $5::timestamptz AND e.ingest_seq <= $6::bigint
      AND ($7::text IS NULL OR e.event_kind = $7) AND ($8::text IS NULL OR e.event_code = $8)
      AND ($9::timestamptz IS NULL OR (e.event_at, e.id) < ($9::timestamptz, $10::uuid))
    ORDER BY e.event_at DESC, e.id DESC LIMIT $11`,
    [project.id, environment.id, service?.id ?? null, filters.from, filters.to, watermark, filters.kind,
      filters.code, anchor?.at ?? null, anchor?.id ?? null, filters.limit + 1]);
  const hasMore = rows.length > filters.limit;
  const events = rows.slice(0, filters.limit).map(eventView);
  const last = events.at(-1);
  const nextCursor = hasMore && last ? encodeCursor(cursorKey, project.id, filters, {
    watermark, epoch: project.epoch, at: last.eventAt, id: last.id, expiresAt: anchor?.expiresAt ?? pageExpiry(now),
  }) : null;
  return { events, page: { from: filters.from, to: filters.to, nextCursor, watermark, retentionEpoch: project.epoch } };
}

export async function readOpsProject(key: string, query: OpsProjectQuery): Promise<ProjectDetail> {
  return snapshot(async (client, cursorKey) => {
    const now = Date.now();
    const { rows: [project] } = await client.query<SnapshotProject>(`
      SELECT ${projectFields}, last_ingest_seq::text AS watermark, retention_epoch::text AS epoch FROM ops.projects WHERE key = $1`, [key]);
    if (!project) return missingScope();
    const { rows: environments } = await client.query<Environment>(`
      SELECT id, key, label, kind FROM ops.environments WHERE project_id = $1 ORDER BY key`, [project.id]);
    const { rows: services } = await client.query<Service>(`
      SELECT id, environment_id AS "environmentId", key, label, kind FROM ops.services WHERE project_id = $1 ORDER BY key`, [project.id]);
    const environment = environments.find(row => row.key === query.environment) ?? null;
    const service = services.find(row => row.environmentId === environment?.id && row.key === query.service) ?? null;
    if ((query.environment && !environment) || (query.service && !service)) return missingScope();
    const ids = services.filter(row => (!environment || row.environmentId === environment.id) && (!service || row.id === service.id)).map(row => row.id);
    const result: ProjectDetail = {
      project: publicProject(project), environments, services, selected: { environment, service },
      sources: [], checks: [], bindings: [], events: [], page: null,
    };
    if (query.tab === "settings") result.bindings = await readBindings(client, project.id, now);
    else if (query.tab === "overview" || environment) {
      if (query.filters && environment) Object.assign(result, await readEvents(client, cursorKey, project, environment, service, query.filters, now));
      result.sources = await readSources(client, ids, now);
      if (query.tab === "overview") result.checks = await readChecks(client, project.id, ids, now);
    }
    return result;
  });
}

const conflict = () => new OpsProjectError(409, "REGISTRATION_CONFLICT", "등록 정보가 바뀌었습니다. 최신 개정과 연결 근거를 확인해 주세요.");

export async function submitRegistration(
  key: string | null, command: RegistrationForm, reauthorize: () => Promise<string>,
): Promise<string> {
  const { reader, registrar } = await getConfiguration();
  let projectId: string | undefined;
  if (key !== null) {
    const { rows: [scope] } = await reader.query<{ id: string; allowed: boolean; environmentId: string | null; serviceId: string | null }>(`
      SELECT p.id, env.id AS "environmentId", sv.id AS "serviceId", ($4::uuid IS NULL OR EXISTS (
        SELECT 1 FROM ops.sources s JOIN ops.source_bindings b ON s.id = b.source_id WHERE s.project_id = p.id AND b.id = $4
      )) AS allowed
      FROM ops.projects p
      LEFT JOIN ops.environments env ON env.project_id = p.id AND env.key = $2
      LEFT JOIN ops.services sv ON sv.project_id = p.id AND sv.environment_id = env.id AND sv.key = $3
      WHERE p.key = $1`, [key, command.environmentKey ?? null, command.serviceKey ?? null, command.bindingId ?? null]);
    if (!scope?.allowed) return missingScope();
    if ((command.environmentKind && scope.environmentId) || (command.serviceKind && scope.serviceId)) throw conflict();
    if ((command.environmentKey && !command.environmentKind && !scope.environmentId)
      || (command.serviceKey && !command.serviceKind && !scope.serviceId)) return missingScope();
    projectId = scope.id;
  }
  const actorId = await reauthorize();
  const input = { ...command, ...(projectId ? { projectId } : {}), actorId,
    ...(command.portfolioRef === "" ? { portfolioRef: null } : {}) };
  try {
    const { rows: [{ result }] } = await registrar.query<{ result: { ok: boolean; status?: number; code?: string } | null }>(
      "SELECT ops.registration_command($1::jsonb) AS result", [JSON.stringify(input)],
    );
    if (!result) throw new Error("Missing ops command result");
    if (result.ok !== true) {
      if (result.status === 404) return missingScope();
      if (result.status === 409) throw new OpsProjectError(409, result.code ?? "REGISTRATION_CONFLICT", conflict().message);
      if (result.status === 400) throw new OpsProjectError(400, "REGISTRATION_REJECTED", "등록 정보가 허용된 형식인지 확인해 주세요.");
      throw new Error("Unexpected ops command result");
    }
    return key ?? command.projectKey;
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "23505" || code === "40001" || code === "55000" || code === "P0001") throw conflict();
    if (code === "P0002" || code === "23503") return missingScope();
    if (code === "22023" || code === "23514") throw new OpsProjectError(400, "REGISTRATION_REJECTED", "등록 정보가 허용된 형식인지 확인해 주세요.");
    throw error;
  }
}
