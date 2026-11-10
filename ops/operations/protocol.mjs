import { createHash } from "node:crypto";

export const MAX_BYTES = 128 * 1024;
export const MAX_EVENTS = 100;
export const DAY = 86_400_000;
export const scopeFields = ["projectKey", "environmentKey", "serviceKey", "sourceKey", "sourceKind", "hostKey", "selectorRef"];
export const key = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const digest = /^[a-f0-9]{64}$/;
export const tokenFormat = /^[A-Za-z0-9_-]{43,128}$/;
export const reference = /^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,159}$/;
export const revision = /^[a-f0-9]{40}$/;
export const imageDigest = /^sha256:[a-f0-9]{64}$/;
export const releaseVersion = /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/;
export const probeCodes = ["http.live", "http.ready", "db.ready", "https.public"];
const dockerCodes = ["container.started", "container.stopped", "container.exited", "container.healthy", "container.unhealthy"];
const deployCodes = ["deploy.succeeded", "deploy.failed", "deploy.rolled_back"];
const gapReasons = [
  "SOURCE_UNAVAILABLE", "SOURCE_CHANGED", "SOURCE_TRUNCATED", "INVALID_SOURCE_DATA",
  "QUEUE_FULL", "QUEUE_EXPIRED", "BATCH_REJECTED", "MISSED_POLL", "STORAGE_LIMIT",
];
const receiverDatabaseErrors = new Map([
  [400, ["INVALID_INPUT", "INVALID_BATCH", "INVALID_EVENT"]],
  [403, ["BINDING_SCOPE_MISMATCH"]],
  [404, ["PROJECT_NOT_FOUND", "SCOPE_NOT_FOUND", "BINDING_NOT_FOUND"]],
  [409, ["PROJECT_ARCHIVED", "TARGET_IN_USE", "SOURCE_KIND_CONFLICT", "BINDING_INACTIVE", "BATCH_CONFLICT", "OCCURRENCE_CONFLICT", "RUNTIME_INSTANCE_NOT_REGISTERED"]],
  [410, ["BATCH_EXPIRED", "EVENT_EXPIRED"]],
  [413, ["BATCH_TOO_LARGE"]],
  [422, ["UNSUPPORTED_SCHEMA"]],
  [429, ["STORAGE_LIMIT"]],
]);
const receiverHttpErrors = new Map([
  [400, ["INVALID_JSON"]],
  [401, ["UNAUTHORIZED"]],
  [403, ["ORIGIN_NOT_ALLOWED", "CONFIG_DIGEST_MISMATCH"]],
  [404, ["NOT_FOUND"]],
  [415, ["UNSUPPORTED_MEDIA_TYPE"]],
  [417, ["EXPECTATION_FAILED"]],
  [503, ["RECEIVER_UNAVAILABLE"]],
]);

export function isReceiverDatabaseError(status, code) {
  return receiverDatabaseErrors.get(status)?.includes(code) === true;
}

export function isReceiverError(status, code) {
  return isReceiverDatabaseError(status, code) || receiverHttpErrors.get(status)?.includes(code) === true;
}

export class ContractError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const matches = (pattern, value) => typeof value === "string" && pattern.exec(value)?.[0] === value;
export const isKey = (value) => typeof value === "string" && value.length <= 48 && matches(key, value);
export const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
export const pick = (object, fields) => Object.fromEntries(fields.map((field) => [field, object[field]]));

export function shape(object, required, optional = []) {
  return object !== null && typeof object === "object" && !Array.isArray(object)
    && required.every((name) => Object.hasOwn(object, name))
    && Object.keys(object).every((name) => required.includes(name) || optional.includes(name));
}

export function validScope(source) {
  return scopeFields.filter((field) => field !== "sourceKind").every((field) => isKey(source[field]))
    && ["docker", "probe", "deploy", "app"].includes(source.sourceKind);
}

// Date.parse provides the UTC second after a round trip checks calendar validity.
// Keep the fractional part outside Date so a Docker event cannot cross a bound by rounding.
export function timeNano(value) {
  const parts = typeof value === "string" && /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/.exec(value);
  if (!parts || parts[0] !== value) return null;
  const seconds = Date.parse(parts[1] + "Z");
  if (!Number.isFinite(seconds) || new Date(seconds).toISOString().slice(0, 19) !== parts[1]) return null;
  return BigInt(seconds) * 1_000_000n + BigInt((parts[2] ?? "").padEnd(9, "0"));
}

export function nanoTime(value) {
  const second = new Date(Number(value / 1_000_000_000n) * 1000).toISOString().slice(0, 19);
  return second + "." + String(value % 1_000_000_000n).padStart(9, "0") + "Z";
}

const optional = (object, field, predicate) => !Object.hasOwn(object, field) || predicate(object[field]);

function validPayload(kind, code, payload, source) {
  switch (kind) {
    case "docker":
      return dockerCodes.includes(code) && shape(payload, ["instanceRef"], ["exitCode"])
        && typeof payload.instanceRef === "string" && payload.instanceRef.startsWith(source.hostKey + ":docker:")
        && matches(digest, payload.instanceRef.slice(source.hostKey.length + 8))
        && optional(payload, "exitCode", (value) => code === "container.exited" && integer(value, 0, 255));
    case "probe":
      return probeCodes.includes(code) && shape(payload, ["checkKey", "result"], ["statusCode", "latencyMs", "reasonCode"])
        && isKey(payload.checkKey) && (!source.checkKey || payload.checkKey === source.checkKey)
        && (!source.probeCode || code === source.probeCode)
        && ["pass", "fail", "unknown"].includes(payload.result)
        && optional(payload, "statusCode", (value) => integer(value, 100, 599))
        && optional(payload, "latencyMs", (value) => integer(value, 0, 60_000))
        && optional(payload, "reasonCode", (value) => ["UNEXPECTED_STATUS", "TIMEOUT", "NETWORK_ERROR"].includes(value));
    case "deploy":
      return deployCodes.includes(code)
        && shape(payload, ["deploymentRef", "revision"], ["imageDigest", "releaseVersion", "restoredRevision"])
        && matches(reference, payload.deploymentRef) && matches(revision, payload.revision)
        && optional(payload, "imageDigest", (value) => matches(imageDigest, value))
        && optional(payload, "releaseVersion", (value) => matches(releaseVersion, value))
        && (code === "deploy.rolled_back" ? matches(revision, payload.restoredRevision) : !Object.hasOwn(payload, "restoredRevision"));
    case "app":
      return code === "app.dependency_unavailable" && shape(payload, ["severity", "componentKey"], ["traceRef"])
        && ["warn", "error"].includes(payload.severity) && isKey(payload.componentKey)
        && (!source.componentKey || payload.componentKey === source.componentKey)
        && optional(payload, "traceRef", (value) => matches(/^[a-f0-9]{32}$/, value));
    default:
      return false;
  }
}

export function validateBatch(batch, source, now = Date.now()) {
  if (!shape(batch, ["schemaVersion", "batchKey", "bindingGeneration", "collectedAt", "windowFrom", "windowTo",
    "attemptResult", "coverage", "events"], ["gapReason"])) {
    throw new ContractError(400, "INVALID_BATCH");
  }
  if (batch.schemaVersion !== 1) throw new ContractError(422, "UNSUPPORTED_SCHEMA");
  if (!integer(batch.bindingGeneration, 1, 2_147_483_647)) throw new ContractError(400, "INVALID_BATCH");
  if (batch.bindingGeneration !== source.bindingGeneration) throw new ContractError(409, "BINDING_INACTIVE");
  if (Array.isArray(batch.events) && batch.events.length > MAX_EVENTS) throw new ContractError(413, "BATCH_TOO_LARGE");
  const collected = timeNano(batch.collectedAt);
  const from = timeNano(batch.windowFrom);
  const to = timeNano(batch.windowTo);
  const latest = BigInt(now + 60_000) * 1_000_000n;
  const gap = gapReasons.includes(batch.gapReason);
  const validAttempt = (
    batch.attemptResult === "ok" && ["verified", "best_effort"].includes(batch.coverage) && !Object.hasOwn(batch, "gapReason")
    && (source.sourceKind !== "docker" || batch.coverage === "best_effort")
  ) || (batch.attemptResult === "partial" && batch.coverage === "partial" && gap)
    || (batch.attemptResult === "failed" && batch.coverage === "unknown" && gap && batch.events?.length === 0);
  if (!matches(uuid, batch.batchKey) || !Array.isArray(batch.events) || !validAttempt
    || collected === null || from === null || to === null || from >= to || to > collected || collected > latest) {
    throw new ContractError(400, "INVALID_BATCH");
  }
  const kinds = { docker: "docker.lifecycle", probe: "probe.result", deploy: "deploy.result", app: "app.signal" };
  for (const event of batch.events) {
    if (!shape(event, ["occurrenceKey", "eventKind", "eventCode", "observedAt", "payload"], ["occurredAt"])) {
      throw new ContractError(400, "INVALID_EVENT");
    }
    const observed = timeNano(event.observedAt);
    const occurred = event.occurredAt == null ? null : timeNano(event.occurredAt);
    const at = occurred ?? observed;
    if (!matches(reference, event.occurrenceKey) || event.eventKind !== kinds[source.sourceKind]
      || observed === null || observed > collected || (event.occurredAt != null && occurred === null)
      || (Object.hasOwn(event, "occurredAt") && event.occurredAt === undefined)
      || at < from || at >= to || !validPayload(source.sourceKind, event.eventCode, event.payload, source)) {
      throw new ContractError(400, "INVALID_EVENT");
    }
  }
}
