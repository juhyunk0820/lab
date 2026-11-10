import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer, request as httpRequest } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { describeSource, readSource, verifySource } from "./adapters.mjs";
import { collectOnce, loadCollectorConfig, sendCommand } from "./collect.mjs";
import { MAX_BYTES, DAY, hash } from "./protocol.mjs";
import { createReceiver, loadReceiverConfig } from "./receiver.mjs";
import { withQueue } from "./queue.mjs";

const start = Date.parse("2026-11-10T02:00:00.000Z");
const iso = (offset = 0) => new Date(start + offset).toISOString();
const token = () => randomBytes(32).toString("base64url");
const dockerId = "a".repeat(64);
const image = "sha256:" + "b".repeat(64);
const commit = "a".repeat(40);
const identity = (projectKey, sourceKind, selector) => ({
  projectKey, environmentKey: "dev", serviceKey: "web", sourceKey: sourceKind, sourceKind,
  hostKey: "fixture-host", selectorRef: projectKey + "-" + sourceKind, selector,
});
const probe = (port, expectedStatus = 200) => ({
  url: "http://127.0.0.1:" + port + "/health/ready", checkKey: "web-ready",
  code: "http.ready", expectedStatus, timeoutMs: 1000,
});
const docker = (project = "lab-fixture") => ({ context: "fixture", project, service: "web", instance: 1 });
const batch = (fields = {}) => ({
  schemaVersion: 1, batchKey: randomUUID(), bindingGeneration: 1, collectedAt: iso(), windowFrom: iso(-1000),
  windowTo: iso(), attemptResult: "ok", coverage: "verified", events: [], ...fields,
});
const event = (fields = {}) => ({
  occurrenceKey: "probe:" + randomUUID(), eventKind: "probe.result", eventCode: "http.ready",
  occurredAt: iso(-500), observedAt: iso(-100),
  payload: { checkKey: "web-ready", result: "fail", statusCode: 503, latencyMs: 20, reasonCode: "UNEXPECTED_STATUS" },
  ...fields,
});

async function folder(t) {
  const directory = await mkdtemp(join(tmpdir(), "lab-ops-fixture-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

async function listen(t, server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return "http://127.0.0.1:" + server.address().port;
}

async function request(url, body, credential, { path = "/v1/ingest", extra = {} } = {}) {
  const response = await fetch(url + path, {
    method: "POST", headers: { authorization: "Bearer " + credential, "content-type": "application/json", ...extra },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
  return [response.status, await response.json()];
}

function receipt(input) {
  return { ok: true, batchId: randomUUID(), batchKey: input.batch.batchKey, receivedAt: iso(),
    insertedCount: input.batch.events.length, dedupedCount: 0 };
}

test("loopback receiver authenticates action and scopes, hashes exact bytes and bounds v1 input", async (t) => {
  const directory = await folder(t);
  const labAttest = token();
  const labIngest = token();
  const sandboxIngest = token();
  const lab = { ...describeSource(identity("lab", "probe", probe(12181)), directory).descriptor,
    bindingId: randomUUID(), bindingGeneration: 1, attestTokenFile: "lab-attest", ingestTokenFile: "lab-ingest" };
  const sandbox = { ...describeSource(identity("sandbox", "probe", probe(12182)), directory).descriptor,
    bindingId: randomUUID(), bindingGeneration: 1, ingestTokenFile: "sandbox-ingest" };
  const configuration = join(directory, "receiver.json");
  await Promise.all([
    writeFile(join(directory, "lab-attest"), labAttest), writeFile(join(directory, "lab-ingest"), labIngest),
    writeFile(join(directory, "sandbox-ingest"), sandboxIngest),
    writeFile(configuration, JSON.stringify({ sources: [lab, sandbox] })),
  ]);
  const credentials = await loadReceiverConfig(configuration);
  const inputs = [];
  const replay = new Map();
  const url = await listen(t, createReceiver({ credentials, clock: () => start, command: (input) => {
    inputs.push(input);
    if (input.action === "attest") {
      return { ok: true, sourceId: randomUUID(), bindingId: lab.bindingId, generation: 1,
        state: "candidate", verifiedAt: iso(), raw: "must-not-return" };
    }
    const key = input.bindingId + input.batch.batchKey;
    const previous = replay.get(key);
    if (previous) return previous.digest === input.requestDigest ? previous.receipt : { ok: false, status: 409, code: "BATCH_CONFLICT" };
    const result = receipt(input);
    replay.set(key, { digest: input.requestDigest, receipt: result });
    return result;
  } }));
  const attest = { path: "/v1/attest" };
  const [attestStatus, attested] = await request(url, {}, labAttest, attest);
  assert.equal(attestStatus, 200);
  assert.equal(attested.bindingId, lab.bindingId);
  assert.equal(attested.raw, undefined);
  assert.equal(inputs[0].targetKey, lab.targetKey);
  assert.equal(inputs[0].projectKey, "lab");
  assert.equal(inputs[0].attestTokenFile, undefined);
  const payload = batch({ events: [event()] });
  const bytes = JSON.stringify(payload, null, 2);
  const [firstStatus, first] = await request(url, bytes, labIngest);
  assert.equal(firstStatus, 200);
  assert.equal(inputs[1].requestDigest, hash(bytes));
  assert.equal(inputs[1].bindingId, lab.bindingId);
  assert.deepEqual(await request(url, bytes, labIngest), [200, first]);
  assert.deepEqual(await request(url, payload, labIngest), [409, { ok: false, code: "BATCH_CONFLICT" }]);
  assert.equal((await request(url, bytes, sandboxIngest))[0], 200);
  assert.equal(inputs.at(-1).bindingId, sandbox.bindingId);

  const commandCount = inputs.length;
  const failures = [
    [payload, labAttest, {}, 401, "UNAUTHORIZED"],
    [{}, labIngest, attest, 401, "UNAUTHORIZED"],
    [{ projectKey: "sandbox" }, labAttest, attest, 400, "INVALID_INPUT"],
    [{ ...payload, bindingId: sandbox.bindingId }, labIngest, {}, 400, "INVALID_BATCH"],
    [payload, labIngest, { path: "/v1/ingest?projectKey=sandbox" }, 404, "NOT_FOUND"],
    [payload, labIngest, { extra: { "X-Lab-Ops-Config-Digest": sandbox.configDigest } }, 403, "CONFIG_DIGEST_MISMATCH"],
    [payload, labIngest, { extra: { Origin: url } }, 403, "ORIGIN_NOT_ALLOWED"],
    [payload, labIngest, { extra: { "Content-Type": "text/plain" } }, 415, "UNSUPPORTED_MEDIA_TYPE"],
    ["!", labIngest, {}, 400, "INVALID_JSON"],
    [batch({ schemaVersion: 2 }), labIngest, {}, 422, "UNSUPPORTED_SCHEMA"],
    [batch({ bindingGeneration: 2 }), labIngest, {}, 409, "BINDING_INACTIVE"],
    [batch({ events: Array.from({ length: 101 }, () => event()) }), labIngest, {}, 413, "BATCH_TOO_LARGE"],
    [" ".repeat(MAX_BYTES + 1), labIngest, {}, 413, "BATCH_TOO_LARGE"],
    [batch({ events: [event({ payload: { ...payload.events[0].payload, raw: "fixture-secret" } })] }), labIngest, {}, 400, "INVALID_EVENT"],
    [batch({ events: [event({ payload: { ...payload.events[0].payload, checkKey: "other-ready" } })] }), labIngest, {}, 400, "INVALID_EVENT"],
    [batch({ events: [event({ occurredAt: iso() })] }), labIngest, {}, 400, "INVALID_EVENT"],
    [batch({ events: [event({ observedAt: "2026-02-31T00:00:00Z" })] }), labIngest, {}, 400, "INVALID_EVENT"],
  ];
  for (const [body, credential, options, status, code] of failures) {
    assert.deepEqual(await request(url, body, credential, options), [status, { ok: false, code }], code);
  }
  const streamed = await new Promise((resolve, reject) => {
    const req = httpRequest(url + "/v1/ingest", {
      method: "POST", headers: { authorization: "Bearer " + labIngest, "content-type": "application/json" },
    }, async (response) => {
      const chunks = [];
      for await (const chunk of response) chunks.push(chunk);
      resolve([response.statusCode, JSON.parse(Buffer.concat(chunks).toString())]);
    });
    req.on("error", reject);
    req.write(" ".repeat(MAX_BYTES));
    req.end(" ");
  });
  assert.deepEqual(streamed, [413, { ok: false, code: "BATCH_TOO_LARGE" }]);
  assert.equal(inputs.length, commandCount);
});

const row = (...fields) => fields.map((field) => JSON.stringify(field)).join("\t");
const inspected = (selector, overrides = {}) => row(dockerId, selector.project, selector.service, String(selector.instance),
  "False", overrides.image ?? image, overrides.commit ?? commit, true, "healthy");

test("Docker verifies exact instance and preserves distinct timeNano keys and half-open bounds", async () => {
  const source = describeSource(identity("lab", "docker", docker()), ".");
  const { selector } = source;
  const line = (nanoseconds, action, project = selector.project) =>
    nanoseconds + "\t" + row(action, dockerId, project, "web", "1", "False", "5");
  const from = iso(-1000);
  const to = iso();
  const beforeEnd = BigInt(start) * 1_000_000n - 1n;
  const deps = { clock: () => start + 1, docker: async (context, args) => {
    assert.equal(context, "fixture");
    if (args[0] === "ps") {
      assert.ok(args.includes("label=com.docker.compose.project=lab-fixture"));
      assert.ok(args.includes("label=com.docker.compose.service=web"));
      assert.ok(args.includes("label=com.docker.compose.container-number=1"));
      return dockerId;
    }
    if (args[0] === "inspect") return inspected(selector);
    assert.ok(args.includes("container=" + dockerId));
    assert.ok(args.at(-1).startsWith("{{.TimeNano}}"));
    return [line(beforeEnd, "die"), line(beforeEnd - 1n, "die"), line(beforeEnd + 1n, "die")].join("\n");
  } };
  const observed = await readSource(source, from, to, deps);
  assert.equal(observed.events.length, 2);
  assert.equal(observed.events[0].occurredAt, "2026-11-10T01:59:59.999999000Z");
  assert.notEqual(observed.events[0].occurrenceKey, observed.events[1].occurrenceKey);
  assert.equal(observed.events[1].payload.exitCode, 5);
  assert.deepEqual(await readSource(source, from, to, deps), observed);
  assert.equal((await readSource(source, from, to, deps, "c".repeat(64))).gapReason, "SOURCE_CHANGED");
  await assert.rejects(verifySource(source, { docker: async (ctx, args) => args[0] === "ps" ? dockerId :
    inspected(docker("sandbox-fixture")) }), /SOURCE_CHANGED/);
  await assert.rejects(verifySource(source, { docker: async () => dockerId + "\n" + "c".repeat(64) }), /SOURCE_UNAVAILABLE/);
  await assert.rejects(readSource(source, from, to, { ...deps, docker: async (ctx, args) => args[0] === "events" ?
    line(beforeEnd, "start", "sandbox-fixture") : deps.docker(ctx, args) }), /SOURCE_CHANGED/);
});

test("host probe only reports allowed fields, keeps scopes apart and avoids redirects", async (t) => {
  const labOrigin = await listen(t, createServer((_request, response) => response.writeHead(200).end("private fixture body")));
  const sandboxOrigin = await listen(t, createServer((_request, response) => response.writeHead(503).end("private fixture body")));
  const directory = await folder(t);
  const targets = [[labOrigin, "lab"], [sandboxOrigin, "sandbox"]];
  const outcomes = [];
  for (const [origin, project] of targets) {
    const selector = probe(new URL(origin).port);
    const source = describeSource(identity(project, "probe", selector), directory);
    await verifySource(source, { fetch, clock: () => start });
    const result = await readSource(source, iso(-1000), iso(), { fetch, clock: () => start });
    const payload = result.events[0].payload;
    assert.equal(result.coverage, "verified");
    assert.equal(JSON.stringify(result).includes("private fixture body"), false);
    outcomes.push({ target: source.descriptor.targetKey, status: payload.statusCode, result: payload.result });
  }
  assert.notEqual(outcomes[0].target, outcomes[1].target);
  assert.deepEqual(outcomes.map(({ status, result }) => [status, result]), [[200, "pass"], [503, "fail"]]);
  const redirectOrigin = await listen(t, createServer((_request, response) => response.writeHead(302, { Location: labOrigin }).end()));
  const redirected = describeSource(identity("sandbox", "probe", probe(new URL(redirectOrigin).port)), directory);
  const result = await readSource(redirected, iso(-1000), iso(), { fetch, clock: () => start });
  assert.equal(result.events[0].payload.statusCode, 302);
  assert.throws(() => describeSource(identity("sandbox", "probe", { ...probe(1234), url: "http://example.com/" }), directory));
});

test("structured app and verified deployment adapters reject raw and mismatched records", async (t) => {
  const directory = await folder(t);
  const app = describeSource(identity("sandbox", "app", { file: "signals.json", componentKey: "fixture-db" }), directory);
  const signal = { id: "producer-1", observedAt: iso(-500), severity: "warn", componentKey: "fixture-db", traceRef: "d".repeat(32) };
  await writeFile(app.selector.file, JSON.stringify([signal]));
  const readApp = () => readSource(app, iso(-1000), iso(), {}, null);
  const { events } = await readApp();
  assert.equal(events[0].occurrenceKey, "app:" + hash(signal.id));
  assert.equal(events[0].occurredAt, undefined);
  assert.deepEqual((await readApp()).events, events);
  await writeFile(app.selector.file, JSON.stringify([{ ...signal, message: "fixture-secret" }]));
  await assert.rejects(readApp(), /INVALID_SOURCE_DATA/);
  assert.throws(() => describeSource({ ...identity("sandbox", "app", { file: "signals.json", componentKey: "fixture-db" }),
    environmentKey: "prod" }, directory));

  const deploy = describeSource(identity("lab", "deploy", { ...docker(), receiptFile: "last-success.json" }), directory);
  const verified = { commit, imageId: image, artifactImageId: image, configId: image, artifactSha256: "b".repeat(64),
    previousCommit: "c".repeat(40), completedUtc: iso(-500) };
  await writeFile(deploy.selector.receiptFile, JSON.stringify(verified));
  const deps = { clock: () => start, docker: async (_ctx, args) => args[0] === "ps" ? dockerId : inspected(deploy.selector) };
  const completion = await readSource(deploy, iso(-1000), iso(), deps);
  assert.deepEqual(completion.events[0].payload, { deploymentRef: completion.events[0].occurrenceKey, revision: commit, imageDigest: image });
  await assert.rejects(readSource(deploy, iso(-1000), iso(), { ...deps, docker: async (_ctx, args) =>
    args[0] === "ps" ? dockerId : inspected(deploy.selector, { commit: "d".repeat(40) }) }), /SOURCE_CHANGED/);
  await writeFile(deploy.selector.receiptFile, JSON.stringify({ ...verified, pending: true }));
  await assert.rejects(verifySource(deploy, deps), /INVALID_SOURCE_DATA/);
});

test("atomic queue reuses exact bytes after an unacknowledged write and reports queue overflow and expiry", async (t) => {
  const directory = await folder(t);
  const queueDir = join(directory, "queue");
  await mkdir(queueDir);
  const configFile = join(directory, "host.json");
  const credential = token();
  const bindingId = randomUUID();
  const target = await listen(t, createServer((_req, response) => response.writeHead(200).end()));
  const receiver = await listen(t, createServer());
  await writeFile(join(directory, "ingest"), credential);
  await writeFile(configFile, JSON.stringify({ receiverUrl: receiver, queueDir, sources: [
    { ...identity("lab", "probe", probe(new URL(target).port)), bindingId, bindingGeneration: 1, ingestTokenFile: "ingest" },
  ] }));
  const config = await loadCollectorConfig(configFile);
  const source = config.sources[0];
  const queueFile = join(queueDir, bindingId + ".json");
  let now = start;
  let reachable = false;
  let malformedAck = false;
  let wrongErrorStatus = false;
  const attempted = [];
  const deps = { clock: () => now, queueLimit: 1, fetch: async (url, options) => {
    if (!String(url).startsWith(receiver)) return fetch(url, options);
    assert.equal(options.headers.Authorization, "Bearer " + credential);
    assert.equal(options.headers["X-Lab-Ops-Config-Digest"], source.descriptor.configDigest);
    attempted.push(options.body);
    if (!reachable) throw new Error("fixture-connection-lost");
    if (wrongErrorStatus) return Response.json({ ok: false, code: "BATCH_CONFLICT" }, { status: 503 });
    const result = receipt({ batch: JSON.parse(options.body) });
    return Response.json(malformedAck ? { ...result, batchKey: randomUUID() } : result);
  } };
  assert.equal((await collectOnce(config, source, deps)).retry, true);
  const persisted = JSON.parse(await readFile(queueFile));
  assert.equal(persisted.entries[0].body, attempted[0]);
  assert.equal(persisted.cursor, persisted.entries[0].to);
  reachable = true;
  wrongErrorStatus = true;
  assert.equal((await collectOnce(config, source, deps)).retry, true);
  assert.equal(attempted[1], attempted[0]);
  assert.deepEqual(JSON.parse(await readFile(queueFile)), persisted);
  wrongErrorStatus = false;
  now += 60_000;
  malformedAck = true;
  assert.equal((await collectOnce(config, source, deps)).retry, true);
  assert.equal(attempted[2], attempted[0]);
  assert.equal(JSON.parse(await readFile(queueFile)).gaps[0].reason, "QUEUE_FULL");
  now += DAY + 1;
  malformedAck = false;
  const recovered = await collectOnce(config, source, deps);
  assert.equal(recovered.retry, false);
  const results = attempted.slice(3).map(JSON.parse);
  assert.ok(results.some((batch) => batch.gapReason === "QUEUE_EXPIRED" && batch.events.length === 0));
  assert.ok(results.some((batch) => batch.gapReason === "QUEUE_FULL" && batch.coverage === "unknown"));
  assert.ok(results.some((batch) => batch.gapReason === "MISSED_POLL"));
  assert.equal(JSON.parse(await readFile(queueFile)).entries.length, 0);
  await withQueue(queueFile, source, async () => {
    await assert.rejects(collectOnce(config, source, deps), /QUEUE_LOCKED/);
  });
});

test("receipt scope and transport failures are fixed responses", async (t) => {
  const url = await listen(t, createServer((_request, response) => response.writeHead(500).end("private error")));
  assert.deepEqual(await sendCommand(url, "attest", token(), "{}", "b".repeat(64)), { ok: false, code: "RECEIVER_UNAVAILABLE" });
  const reply = { ok: false, code: "BATCH_CONFLICT" };
  const ingest = status => sendCommand(url, "ingest", token(), "{}", "b".repeat(64),
    async () => Response.json(reply, { status }));
  assert.deepEqual(await ingest(409), reply);
  assert.deepEqual(await ingest(503), { ok: false, code: "RECEIVER_UNAVAILABLE" });
});
