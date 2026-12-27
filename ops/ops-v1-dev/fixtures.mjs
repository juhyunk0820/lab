import { strict as assert } from "node:assert";
import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { describeSource } from "../operations/adapters.mjs";
import { root, sqlText, waitHttp } from "./stack.mjs";

export const hash = value => createHash("sha256").update(value).digest("hex");
export const iso = offset => new Date(Date.now() + offset).toISOString();
const profiles = [
  ["lab", "docker", "docker"], ["lab", "probe", "probe"], ["lab", "deploy", "deploy"],
  ["sandbox", "docker", "docker"], ["sandbox", "probe", "probe"], ["sandbox", "app", "app"],
];

export async function fixtureConfig({ lab, sandbox, webOrigin, sandboxOrigin, directory, receiverDir }) {
  const config = { sources: [] };
  const handles = new Map();
  for (const [projectKey, sourceKey, sourceKind] of profiles) {
    const fixtureKey = `${projectKey}-${sourceKey}`;
    const attestToken = randomBytes(32).toString("base64url");
    const ingestToken = randomBytes(32).toString("base64url");
    const attestTokenFile = fixtureKey + "-attest";
    const ingestTokenFile = fixtureKey + "-ingest";
    await writeFile(join(receiverDir, attestTokenFile), attestToken, { mode: 0o600 });
    await writeFile(join(receiverDir, ingestTokenFile), ingestToken, { mode: 0o600 });
    const target = projectKey === "lab" ? lab : sandbox;
    let selector;
    if (sourceKind === "docker" || sourceKind === "deploy") {
      selector = { context: "desktop-linux", project: target, service: "web", instance: 1 };
      if (sourceKind === "deploy") selector.receiptFile = join(directory, "last-success.json");
    } else if (sourceKind === "probe") {
      selector = { url: (projectKey === "lab" ? webOrigin : sandboxOrigin) + "/health/ready",
        checkKey: "web-ready", code: "http.ready", expectedStatus: 200, timeoutMs: 4000 };
    } else {
      selector = { file: join(directory, "app-signals.json"), componentKey: "fixture-db" };
    }
    const collectorSource = {
      projectKey, environmentKey: "dev", serviceKey: "web", sourceKey, sourceKind,
      hostKey: "fixture-desktop", selectorRef: fixtureKey, selector,
    };
    const source = { ...describeSource(collectorSource, directory).descriptor, attestTokenFile };
    config.sources.push(source);
    handles.set(fixtureKey, { source, collectorSource, attestToken, ingestToken, attestTokenFile, ingestTokenFile });
  }
  return { config, handles };
}

export async function request(origin, path, { method = "GET", cookie, headers = {}, body, timeout = 15_000 } = {}) {
  const response = await fetch(origin + path, {
    method, redirect: "manual", headers: cookie ? { ...headers, cookie } : headers, body, signal: AbortSignal.timeout(timeout),
  });
  return { status: response.status, headers: response.headers, text: await response.text() };
}

export function field(html, name) {
  for (const input of html.matchAll(/<input\b[^>]*>/gi)) {
    if (new RegExp(`\\bname=["']${name}["']`, "i").test(input[0])) {
      const match = /\bvalue=["']([^"']*)["']/i.exec(input[0]);
      if (match) return match[1];
    }
  }
  throw new Error(`Fixture form field missing: ${name}`);
}

export async function ownerLogin(stack) {
  const loginPage = await request(stack.webOrigin, "/login");
  assert.equal(loginPage.status, 200, "login form");
  const body = new URLSearchParams({ username: stack.ownerUsername, password: stack.ownerPassword, csrf: field(loginPage.text, "csrf") });
  const login = await request(stack.webOrigin, "/login/submit", {
    method: "POST", body, headers: { origin: stack.webOrigin, "content-type": "application/x-www-form-urlencoded" },
  });
  assert.equal(login.status, 303, "fixture owner authenticated");
  assert.equal(login.headers.get("location"), "/admin");
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie?.startsWith(`${stack.ownerCookie ?? "lab_owner_session"}=`), "owner session issued");
  return cookie;
}

export async function privateReceiver(stack, action, token, body) {
  const source = [...stack.receiverConfig.handles.values()].find(item => [item.attestToken, item.ingestToken].includes(token))?.source;
  const result = await request(stack.receiverOrigin, `/v1/${action}`, {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
    headers: {
      authorization: "Bearer " + token, "content-type": "application/json",
      ...(source ? { "x-lab-ops-config-digest": source.configDigest } : {}),
    },
  });
  return { status: result.status, data: JSON.parse(result.text), text: result.text };
}

export async function writeCollectorConfig(stack) {
  const configFile = join(stack.directory, "collector.json");
  await writeFile(configFile, JSON.stringify({
    receiverUrl: stack.receiverOrigin,
    queueDir: "queue",
    sources: [...stack.receiverConfig.handles.values()].map(handle => ({
      ...handle.collectorSource, attestTokenFile: join(stack.receiverDir, handle.attestTokenFile),
      ...(handle.binding ? {
        ingestTokenFile: join(stack.receiverDir, handle.ingestTokenFile),
        bindingId: handle.binding.bindingId, bindingGeneration: handle.binding.generation,
      } : {}),
    })),
  }), { mode: 0o600 });
  return configFile;
}

export async function runCollector(configFile, command, selectorRef) {
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [join(root, "ops/operations/collect.mjs"), command, selectorRef], {
      env: { ...process.env, LAB_OPS_COLLECTOR_CONFIG_FILE: configFile },
      windowsHide: true, timeout: 35_000, maxBuffer: 16_384,
    });
    return JSON.parse(stdout);
  } catch (error) {
    const known = String(error.stderr ?? "").match(/\b(?:LAB_OPS_COLLECTOR_FAILED|COLLECTION_UNAVAILABLE)\b/)?.[0];
    throw new Error(`Fixture collector ${command} ${selectorRef} failed (${known ?? error.code ?? "unknown"})`);
  }
}

export async function restartReceiverWithBindings(stack) {
  await writeFile(join(stack.receiverDir, "receiver-config.json"), JSON.stringify(stack.receiverConfig.config), { mode: 0o600 });
  await stack.compose(["restart", "ops-receiver"]);
  await waitHttp(stack.receiverOrigin + "/health/live", [200]);
}

export function profile(projectKey, name = projectKey === "lab" ? "개발 Lab" : "개발 Sandbox") {
  return {
    action: "create", actorId: "ops-fixture-owner", projectKey, name, description: "격리 개발 인수 fixture",
    environmentKey: "dev", environmentLabel: "개발", environmentKind: "development",
    serviceKey: "web", serviceLabel: "웹", serviceKind: "web",
  };
}

export function databaseCommand(stack, role, payload, preamble = "", tail = "") {
  const functions = { registrar: "registration_command", receiver: "receiver_command" };
  const fn = functions[role];
  if (!fn) throw new Error("Unknown fixture role");
  return stack.psql(`${preamble}
SET ROLE lab_ops_${role}_dev;
SELECT ops.${fn}(${sqlText(JSON.stringify(payload))}::jsonb);
${tail}`).then(result => JSON.parse(result.output.split(/\r?\n/).find(line => line.startsWith("{"))));
}

export function register(stack, payload) {
  return databaseCommand(stack, "registrar", payload);
}

export function rawReceiver(stack, payload, preamble, tail) {
  return databaseCommand(stack, "receiver", payload, preamble, tail);
}

export function mutation(action, project, extra = {}) {
  return { action, actorId: "ops-fixture-owner", projectId: project.projectId, expectedRevision: project.revision, ...extra };
}

export function sourceIdentity(projectKey, sourceKey, details = {}) {
  return {
    action: "attest", projectKey, environmentKey: "dev", serviceKey: "web", sourceKey, sourceKind: "probe",
    hostKey: "fixture-desktop", selectorRef: `${projectKey}-${sourceKey}`,
    targetKey: `probe:${projectKey}:${sourceKey}`, configDigest: hash(`${projectKey}:${sourceKey}:1`),
    ...details,
  };
}

export function expectOk(value, description) {
  assert.equal(value?.ok, true, description + (value?.code ? ` (${value.code})` : ""));
  return value;
}

export function expectError(value, code) {
  assert.equal(value?.ok, false);
  assert.equal(value.code, code);
}

export function probeEvent({ key = randomUUID(), offset = -5000, status = 200 } = {}) {
  const at = iso(offset);
  return {
    occurrenceKey: `probe:${key}`, eventKind: "probe.result", eventCode: "http.ready",
    occurredAt: at, observedAt: at,
    payload: { checkKey: "web-ready", result: status === 200 ? "pass" : "fail", statusCode: status, latencyMs: 5,
      ...(status === 200 ? {} : { reasonCode: "UNEXPECTED_STATUS" }) },
  };
}

export function batch(generation, events, options = {}) {
  const finished = iso(options.offset ?? 0);
  return {
    schemaVersion: 1, batchKey: randomUUID(), bindingGeneration: generation, collectedAt: finished,
    windowFrom: iso((options.offset ?? 0) - 60_000), windowTo: finished, attemptResult: "ok", coverage: "verified", events,
    ...options.fields,
  };
}

export function ingestCommand(identity, binding, body) {
  return {
    action: "ingest", bindingId: binding.bindingId, hostKey: identity.hostKey, configDigest: identity.configDigest,
    requestDigest: hash(JSON.stringify(body)), batch: body,
  };
}

export async function createSource(stack, projectKey, key, options = {}) {
  const identity = sourceIdentity(projectKey, key, options);
  const binding = expectOk(await rawReceiver(stack, identity), "attest fixture source");
  return { identity, binding };
}

export async function waitSql(stack, script, expected) {
  for (let i = 0; i < 30; i++) {
    if ((await stack.psql(script)).output === expected) return;
    await delay(50);
  }
  throw new Error("Fixture transaction did not reach its synchronization point");
}
