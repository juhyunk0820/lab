import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { performance } from "node:perf_hooks";
import { basename, dirname, resolve } from "node:path";
import { readText } from "./private-files.mjs";
import {
  MAX_BYTES, MAX_EVENTS, digest, hash, imageDigest, integer, isKey, matches, nanoTime, pick,
  probeCodes, reference, revision, scopeFields, shape, timeNano, uuid, validScope,
} from "./protocol.mjs";

const runFile = promisify(execFile);
const labels = ["com.docker.compose.project", "com.docker.compose.service", "com.docker.compose.container-number", "com.docker.compose.oneoff"];
const dockerFields = ["context", "project", "service", "instance"];
const devReceiptName = "dev-deploy-results.json";
const deploymentStates = ["revision", "imageId", "containerId"];
const devResultCodes = new Map([
  ["succeeded", "deploy.succeeded"], ["failed", "deploy.failed"], ["rolled_back", "deploy.rolled_back"],
]);
const composeProject = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const dockerName = /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/;
const dockerActions = new Map([
  ["start", "container.started"], ["stop", "container.stopped"], ["die", "container.exited"],
  ["health_status: healthy", "container.healthy"], ["health_status: unhealthy", "container.unhealthy"],
]);
const labelFormat = (field, label) => '{{json (index ' + field + ' "' + label + '")}}';
const dockerInspect = '{{json .Id}}\t' + labels.map((label) => labelFormat(".Config.Labels", label)).join("\t")
  + '\t{{json .Image}}\t' + labelFormat(".Config.Labels", "org.opencontainers.image.revision")
  + '\t{{json .State.Running}}\t{{with index .State "Health"}}{{json .Status}}{{else}}""{{end}}';
const dockerEvent = '{{.TimeNano}}\t{{json .Action}}\t{{json .Actor.ID}}\t'
  + labels.map((label) => labelFormat(".Actor.Attributes", label)).join("\t")
  + '\t' + labelFormat(".Actor.Attributes", "exitCode");

export function loopbackUrl(value) {
  if (typeof value !== "string" || !/^http:\/\/127\.0\.0\.1:\d{1,5}(?:\/|$)/.test(value)) {
    throw new Error("INVALID_LOOPBACK_URL");
  }
  const url = new URL(value);
  if (url.hostname !== "127.0.0.1" || url.protocol !== "http:" || url.username || url.password || url.hash || url.search) {
    throw new Error("INVALID_LOOPBACK_URL");
  }
  return url;
}

const filePath = (directory, value) => {
  if (typeof value !== "string" || !value || value.includes("\0")) throw new Error("INVALID_FILE_PATH");
  return resolve(directory, value);
};

export function describeSource(source, directory) {
  if (!validScope(source)) throw new Error("INVALID_SOURCE_SCOPE");
  const raw = source.selector;
  const descriptor = pick(source, scopeFields);
  let selector;
  let targetKey;
  if (source.sourceKind === "docker" || source.sourceKind === "deploy") {
    const fields = source.sourceKind === "docker" ? dockerFields : [...dockerFields, "receiptFile"];
    if (!shape(raw, fields) || !matches(dockerName, raw.context) || !matches(composeProject, raw.project)
      || !matches(dockerName, raw.service)
      || !integer(raw.instance, 1, 10_000)) throw new Error("INVALID_DOCKER_SELECTOR");
    selector = pick(raw, dockerFields);
    targetKey = [source.sourceKind, ...Object.values(selector)].join(":");
    if (source.sourceKind === "deploy") {
      selector.receiptFile = filePath(directory, raw.receiptFile);
      const name = basename(selector.receiptFile);
      if (name !== "last-success.json" && (name !== devReceiptName || descriptor.environmentKey !== "dev"
        || selector.project === "lab-prod")) throw new Error("INVALID_RECEIPT_PATH");
    }
  } else if (source.sourceKind === "probe") {
    if (!shape(raw, ["url", "checkKey", "code", "expectedStatus", "timeoutMs"]) || !isKey(raw.checkKey)
      || !probeCodes.includes(raw.code) || raw.code === "https.public" || !integer(raw.expectedStatus, 200, 299)
      || !integer(raw.timeoutMs, 100, 10_000)) throw new Error("INVALID_PROBE_SELECTOR");
    selector = { ...pick(raw, ["checkKey", "code", "expectedStatus", "timeoutMs"]), url: loopbackUrl(raw.url).href };
    descriptor.checkKey = selector.checkKey;
    descriptor.probeCode = selector.code;
    targetKey = "probe:" + hash(selector.url);
  } else {
    if (source.environmentKey !== "dev" || !shape(raw, ["file", "componentKey"]) || !isKey(raw.componentKey)) {
      throw new Error("INVALID_APP_SELECTOR");
    }
    selector = { componentKey: raw.componentKey, file: filePath(directory, raw.file) };
    descriptor.componentKey = selector.componentKey;
    targetKey = "app:" + hash(selector.file);
  }
  descriptor.targetKey = targetKey;
  descriptor.configDigest = hash(JSON.stringify([descriptor, selector]));
  return { descriptor, selector };
}

export async function dockerCommand(context, args) {
  const { stdout } = await runFile("docker", ["--context", context, ...args], {
    encoding: "utf8", timeout: 12_000, maxBuffer: MAX_BYTES * 2, windowsHide: true,
  });
  return stdout.trimEnd();
}

function exactLabels(values, selector) {
  return values[0] === selector.project && values[1] === selector.service
    && values[2] === String(selector.instance) && /^false$/i.test(values[3]);
}

async function inspectTarget(selector, docker, sample = false) {
  const filters = labels.slice(0, 3).flatMap((label, index) =>
    ["--filter", "label=" + label + "=" + [selector.project, selector.service, selector.instance][index]]);
  const listed = await docker(selector.context, ["ps", "-aq", "--no-trunc", ...filters]);
  if (!matches(digest, listed)) throw new Error("SOURCE_UNAVAILABLE");
  const format = sample ? dockerInspect + '\t{{json .State.Status}}' : dockerInspect;
  const row = await docker(selector.context, ["inspect", "--type", "container", "--format", format, listed]);
  const [id, project, service, instance, oneOff, image, commit, running, health, status] = row.split("\t").map((value) => JSON.parse(value));
  if (id !== listed || !exactLabels([project, service, instance, oneOff], selector)) throw new Error("SOURCE_CHANGED");
  return { id, image, commit, running, health, status };
}

export async function runtimeSample(source, deps) {
  if (source.descriptor.sourceKind !== "docker") throw new Error("DOCKER_SOURCE_REQUIRED");
  const actual = await inspectTarget(source.selector, deps.docker, true);
  const state = actual.status === "running" && actual.running === true
    ? (actual.health === "unhealthy" ? "unhealthy" : "running")
    : ["exited", "dead"].includes(actual.status) && actual.running === false ? "stopped" : null;
  // A missing, ambiguous, created, paused or restarting container is not a stop observation.
  if (!state) throw new Error("SOURCE_UNAVAILABLE");
  return { containerId: actual.id, state, observedAt: new Date(deps.clock()).toISOString() };
}

function lifecycleEvent(line, descriptor, selector, id, from, to, now) {
  const [rawTime, ...raw] = line.split("\t");
  if (!/^\d{19}$/.test(rawTime) || raw.length !== 7) throw new Error("INVALID_SOURCE_DATA");
  const [action, eventId, ...attributes] = raw.map((value) => JSON.parse(value));
  if (eventId !== id || !exactLabels(attributes, selector)) throw new Error("SOURCE_CHANGED");
  const eventCode = dockerActions.get(action);
  const nanos = BigInt(rawTime);
  if (!eventCode || nanos < timeNano(from) || nanos >= timeNano(to)) return null;
  const instanceRef = descriptor.hostKey + ":docker:" + id;
  const payload = { instanceRef };
  const exitCode = attributes[4];
  if (action === "die" && /^\d{1,3}$/.test(exitCode) && integer(Number(exitCode), 0, 255)) payload.exitCode = Number(exitCode);
  return {
    occurrenceKey: "docker:" + hash([instanceRef, action, rawTime].join(":")),
    eventKind: "docker.lifecycle", eventCode, occurredAt: nanoTime(nanos / 1_000n * 1_000n),
    observedAt: new Date(now()).toISOString(), payload,
  };
}

async function dockerEvents(source, from, to, deps, previousInstance) {
  const { descriptor, selector } = source;
  const target = await inspectTarget(selector, deps.docker);
  const output = await deps.docker(selector.context, ["events", "--since", from, "--until", to,
    "--filter", "type=container", "--filter", "container=" + target.id, "--format", dockerEvent]);
  const lines = output ? output.split(/\r?\n/) : [];
  const events = new Map();
  let gapReason = previousInstance && previousInstance !== target.id ? "SOURCE_CHANGED" : undefined;
  for (const line of lines) {
    const event = lifecycleEvent(line, descriptor, selector, target.id, from, to, deps.clock);
    if (!event) continue;
    const prior = events.get(event.occurrenceKey);
    if (prior && JSON.stringify(prior.payload) !== JSON.stringify(event.payload)) throw new Error("INVALID_SOURCE_DATA");
    events.set(event.occurrenceKey, prior ?? event);
  }
  if (lines.length >= 256 || events.size > MAX_EVENTS) gapReason = "SOURCE_TRUNCATED";
  const current = await inspectTarget(selector, deps.docker);
  if (current.id !== target.id) gapReason = "SOURCE_CHANGED";
  return { events: [...events.values()].slice(0, MAX_EVENTS), gapReason, instance: current.id };
}

async function probe(source, deps) {
  const { selector } = source;
  const started = deps.clock();
  const elapsed = performance.now();
  const payload = { checkKey: selector.checkKey, result: "unknown" };
  const signal = AbortSignal.timeout(selector.timeoutMs);
  try {
    const response = await deps.fetch(selector.url, { redirect: "manual", signal, method: "GET" });
    payload.statusCode = response.status;
    payload.result = response.status === selector.expectedStatus ? "pass" : "fail";
    if (payload.result === "fail") payload.reasonCode = "UNEXPECTED_STATUS";
    void response.body?.cancel().catch(() => {});
  } catch {
    payload.reasonCode = signal.aborted ? "TIMEOUT" : "NETWORK_ERROR";
  }
  payload.latencyMs = Math.min(60_000, Math.round(performance.now() - elapsed));
  const finished = Math.max(started + 1, deps.clock());
  return {
    from: new Date(started).toISOString(), to: new Date(finished).toISOString(), coverage: "verified",
    events: [{ occurrenceKey: "probe:" + randomUUID(), eventKind: "probe.result", eventCode: selector.code,
      occurredAt: new Date(started).toISOString(), observedAt: new Date(finished).toISOString(), payload }],
  };
}

async function appSignals(source) {
  const { selector } = source;
  const records = JSON.parse(await readText(selector.file, MAX_BYTES, { privatePath: true, exactPath: true }));
  if (!Array.isArray(records) || records.length > 1024) throw new Error("INVALID_SOURCE_DATA");
  const ids = new Set();
  return records.map((record) => {
    if (!shape(record, ["id", "observedAt", "severity", "componentKey"], ["occurredAt", "traceRef"])
      || !matches(reference, record.id) || ids.has(record.id) || timeNano(record.observedAt) === null
      || (Object.hasOwn(record, "occurredAt") && timeNano(record.occurredAt) === null)
      || !["warn", "error"].includes(record.severity) || record.componentKey !== selector.componentKey
      || (Object.hasOwn(record, "traceRef") && !matches(/^[a-f0-9]{32}$/, record.traceRef))) {
      throw new Error("INVALID_SOURCE_DATA");
    }
    ids.add(record.id);
    return {
      occurrenceKey: "app:" + hash(record.id), eventKind: "app.signal", eventCode: "app.dependency_unavailable",
      observedAt: record.observedAt, ...(record.occurredAt && { occurredAt: record.occurredAt }),
      payload: { severity: record.severity, componentKey: record.componentKey, ...(record.traceRef && { traceRef: record.traceRef }) },
    };
  });
}

async function deployment(source, deps) {
  const { selector } = source;
  const receipt = JSON.parse(await readText(selector.receiptFile, 16_384, { privatePath: true, exactPath: true }));
  if (basename(selector.receiptFile) === devReceiptName) return devDeployments(receipt, source, deps);
  const required = ["commit", "imageId", "artifactImageId", "configId", "artifactSha256", "previousCommit", "completedUtc"];
  if (!shape(receipt, required, ["previousImageId"]) || !matches(revision, receipt.commit)
    || !matches(revision, receipt.previousCommit) || !matches(digest, receipt.artifactSha256)
    || !["imageId", "artifactImageId", "configId"].every((field) => matches(imageDigest, receipt[field]))
    || (Object.hasOwn(receipt, "previousImageId") && !matches(imageDigest, receipt.previousImageId))
    || timeNano(receipt.completedUtc) === null || Date.parse(receipt.completedUtc) > deps.clock()) {
    throw new Error("INVALID_SOURCE_DATA");
  }
  const actual = await inspectTarget(selector, deps.docker);
  if (actual.image !== receipt.imageId || actual.commit !== receipt.commit || actual.running !== true || actual.health !== "healthy") {
    throw new Error("SOURCE_CHANGED");
  }
  const deploymentRef = "delivery:" + hash([receipt.commit, receipt.imageId, receipt.completedUtc].join(":"));
  return [{ occurrenceKey: deploymentRef, eventKind: "deploy.result", eventCode: "deploy.succeeded",
    occurredAt: receipt.completedUtc, observedAt: new Date(deps.clock()).toISOString(),
    payload: { deploymentRef, revision: receipt.commit, imageDigest: receipt.imageId } }];
}

function validDeploymentState(state) {
  return shape(state, deploymentStates) && matches(revision, state.revision)
    && matches(imageDigest, state.imageId) && matches(digest, state.containerId);
}

async function devDeployments(receipt, { descriptor, selector }, deps) {
  if (!shape(receipt, ["schemaVersion", "scope", "target", "baseline", "attempts"]) || receipt.schemaVersion !== 1
    || !shape(receipt.scope, scopeFields) || !shape(receipt.target, dockerFields)
    || !validDeploymentState(receipt.baseline) || !Array.isArray(receipt.attempts)
    || !integer(receipt.attempts.length, 1, 32)) throw new Error("INVALID_SOURCE_DATA");
  if (!scopeFields.every((field) => receipt.scope[field] === descriptor[field])
    || !dockerFields.every((field) => receipt.target[field] === selector[field])) throw new Error("SOURCE_CHANGED");

  const observedAt = new Date(deps.clock()).toISOString();
  const observed = timeNano(observedAt);
  const seen = new Set();
  let previousTime = null;
  let active = receipt.baseline;
  const events = receipt.attempts.map((attempt) => {
    if (!shape(attempt, ["attemptId", "outcome", "attemptedRevision", "completedUtc", "active"], ["candidateImageId"])
      || !matches(uuid, attempt.attemptId) || seen.has(attempt.attemptId)
      || !devResultCodes.has(attempt.outcome) || !matches(revision, attempt.attemptedRevision)
      || !validDeploymentState(attempt.active)) throw new Error("INVALID_SOURCE_DATA");
    const at = timeNano(attempt.completedUtc);
    if (at === null || at % 1_000_000n !== 0n || (previousTime !== null && at <= previousTime)
      || at > observed) throw new Error("INVALID_SOURCE_DATA");

    const next = attempt.active;
    const sameImage = next.imageId === active.imageId;
    const sameRevision = next.revision === active.revision;
    const sameContainer = next.containerId === active.containerId;
    const rollback = attempt.outcome === "rolled_back";
    const succeeded = attempt.outcome === "succeeded";
    const candidate = rollback ? matches(imageDigest, attempt.candidateImageId) && attempt.candidateImageId !== active.imageId
      : !Object.hasOwn(attempt, "candidateImageId");
    const transition = succeeded ? !sameImage && !sameContainer && next.revision === attempt.attemptedRevision
      : sameImage && sameRevision && (sameContainer === !rollback);
    if (!candidate || !transition) throw new Error("INVALID_SOURCE_DATA");

    seen.add(attempt.attemptId);
    previousTime = at;
    active = next;
    const deploymentRef = "dev-delivery:" + hash(JSON.stringify([pick(descriptor, scopeFields), descriptor.targetKey, attempt.attemptId]));
    return { occurrenceKey: deploymentRef, eventKind: "deploy.result", eventCode: devResultCodes.get(attempt.outcome),
      occurredAt: new Date(Number(at / 1_000_000n)).toISOString(), observedAt,
      payload: { deploymentRef, revision: attempt.attemptedRevision,
        ...(succeeded && { imageDigest: next.imageId }), ...(rollback && { restoredRevision: next.revision }) } };
  });
  const actual = await inspectTarget(selector, deps.docker);
  if (actual.id !== active.containerId || actual.image !== active.imageId || actual.commit !== active.revision
    || actual.running !== true || actual.health !== "healthy") throw new Error("SOURCE_CHANGED");
  return events;
}

export async function verifySource(source, deps) {
  switch (source.descriptor.sourceKind) {
    case "docker": await inspectTarget(source.selector, deps.docker); break;
    case "probe": {
      const { events } = await probe(source, deps);
      if (!events[0].payload.statusCode) throw new Error("SOURCE_UNAVAILABLE");
      break;
    }
    case "app": await appSignals(source); break;
    case "deploy": await deployment(source, deps); break;
  }
}

export async function readSource(source, from, to, deps, previousInstance) {
  switch (source.descriptor.sourceKind) {
    case "probe": return probe(source, deps);
    case "docker": return dockerEvents(source, from, to, deps, previousInstance);
    default: {
      const records = source.descriptor.sourceKind === "app" ? await appSignals(source) : await deployment(source, deps);
      const events = records.filter((event) => {
        const at = timeNano(event.occurredAt ?? event.observedAt);
        return at >= timeNano(from) && at < timeNano(to);
      });
      return { events: events.slice(0, MAX_EVENTS), gapReason: events.length > MAX_EVENTS ? "SOURCE_TRUNCATED" : undefined };
    }
  }
}

export function relativeToConfig(configFile, value) {
  return filePath(dirname(configFile), value);
}
