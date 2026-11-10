import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { describeSource, readSource, verifySource } from "./adapters.mjs";
import { pick, scopeFields } from "./protocol.mjs";

const time = Date.parse("2026-11-10T02:00:00.000Z");
const iso = (offset = 0) => new Date(time + offset).toISOString();
const selector = { context: "fixture", project: "isolated-dev", service: "web", instance: 1 };
const scope = { projectKey: "lab", environmentKey: "dev", serviceKey: "web", sourceKey: "delivery",
  sourceKind: "deploy", hostKey: "fixture-host", selectorRef: "lab-delivery" };
const input = { ...scope, selector: { ...selector, receiptFile: "dev-deploy-results.json" } };
const state = (revision, image, container) => ({ revision: revision.repeat(40),
  imageId: "sha256:" + image.repeat(64), containerId: container.repeat(64) });
const a = state("a", "a", "a");
const b = state("b", "b", "b");
const bRestored = state("b", "b", "c");
const aRetry = state("a", "a", "d");

const attempt = (outcome, attemptedRevision, active, offset, extra) => ({
  attemptId: randomUUID(), outcome, attemptedRevision, completedUtc: iso(offset), active, ...extra,
});

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "lab-deploy-events-"));
  const source = describeSource(input, dir);
  const file = source.selector.receiptFile;
  const receipt = { schemaVersion: 1, scope: pick(scope, scopeFields), target: { ...selector }, baseline: a,
    attempts: [attempt("succeeded", b.revision, b, -4000), attempt("failed", a.revision, b, -3000),
      attempt("rolled_back", a.revision, bRestored, -2000, { candidateImageId: a.imageId }),
      attempt("succeeded", a.revision, aRetry, -1000)] };
  t.after(async () => {
    await unlink(file).catch((error) => { if (error.code !== "ENOENT") throw error; });
    await rmdir(dir);
  });
  const write = (value) => writeFile(file, JSON.stringify(value));
  await write(receipt);
  const deps = (active = aRetry, overrides = {}) => ({ clock: () => time, docker: async (context, args) => {
    assert.equal(context, selector.context);
    if (args[0] === "ps") return overrides.listed ?? active.containerId;
    assert.equal(args.at(-1), active.containerId);
    return [active.containerId, overrides.project ?? selector.project, selector.service, "1", "False",
      active.imageId, active.revision, overrides.running ?? true, overrides.health ?? "healthy"].map(JSON.stringify).join("\t");
  } });
  const read = (options = {}) => readSource(source, options.from ?? iso(-5000), options.to ?? iso(), options.deps ?? deps());
  return { source, receipt, write, deps, read, file };
}

test("development results are opt-in, with their own filename and no lab-prod selector", () => {
  assert.throws(() => describeSource({ ...input, environmentKey: "prod" }, tmpdir()), /INVALID_RECEIPT_PATH/);
  assert.throws(() => describeSource({ ...input, selector: { ...input.selector, project: "lab-prod" } }, tmpdir()), /INVALID_RECEIPT_PATH/);
  assert.throws(() => describeSource({ ...input, selector: { ...input.selector, receiptFile: "pending.json" } }, tmpdir()), /INVALID_RECEIPT_PATH/);
  const legacy = describeSource({ ...input, environmentKey: "prod",
    selector: { ...input.selector, project: "lab-prod", receiptFile: "last-success.json" } }, tmpdir());
  assert.equal(legacy.descriptor.targetKey, "deploy:fixture:lab-prod:web:1");
});

test("ordered completed results survive retries and export only the v1 payload allowlist", async (t) => {
  const f = await fixture(t);
  await verifySource(f.source, f.deps());
  const { events } = await f.read();
  assert.deepEqual(events.map((event) => event.eventCode), ["deploy.succeeded", "deploy.failed", "deploy.rolled_back", "deploy.succeeded"]);
  assert.equal(new Set(events.map((event) => event.occurrenceKey)).size, 4);
  assert.deepEqual(events.map(({ payload }) => payload.revision), [b.revision, a.revision, a.revision, a.revision]);
  assert.deepEqual(events.map(({ payload, occurrenceKey }) => {
    assert.equal(payload.deploymentRef, occurrenceKey);
    assert.match(occurrenceKey, /^dev-delivery:[a-f0-9]{64}$/);
    const { deploymentRef: _, ...facts } = payload;
    return facts;
  }), [{ revision: b.revision, imageDigest: b.imageId }, { revision: a.revision },
    { revision: a.revision, restoredRevision: b.revision }, { revision: a.revision, imageDigest: a.imageId }]);
  assert.ok(!JSON.stringify(events).includes(bRestored.containerId));
  assert.deepEqual((await f.read({ from: iso(-3000), to: iso(-1000) })).events, events.slice(1, 3));
  assert.deepEqual((await f.read()).events, events);

  f.receipt.baseline = b;
  f.receipt.attempts.shift();
  await f.write(f.receipt);
  assert.deepEqual((await f.read()).events, events.slice(1));
});

test("receipt scope and live tip must match the selected service instance", async (t) => {
  const f = await fixture(t);
  for (const group of ["scope", "target"]) {
    for (const field of Object.keys(f.receipt[group])) {
      const swapped = structuredClone(f.receipt);
      swapped[group][field] = field === "instance" ? 2 : "wrong";
      await f.write(swapped);
      await assert.rejects(f.read({ deps: { clock: () => time, docker: () => assert.fail("wrong scope called Docker") } }),
        { message: "SOURCE_CHANGED" });
    }
  }
  await f.write(f.receipt);
  for (const [active, overrides] of [[a, {}], [b, {}], [{ ...aRetry, revision: b.revision }, {}],
    [{ ...aRetry, imageId: b.imageId }, {}], [aRetry, { project: "other" }], [aRetry, { running: false }],
    [aRetry, { health: "unhealthy" }]]) {
    await assert.rejects(f.read({ deps: f.deps(active, overrides) }), { message: "SOURCE_CHANGED" });
  }
  await assert.rejects(f.read({ deps: f.deps(aRetry, { listed: `${aRetry.containerId}\n${a.containerId}` }) }),
    { message: "SOURCE_UNAVAILABLE" });
});

test("a rollback can restore the same revision from a different immutable image", async (t) => {
  const f = await fixture(t);
  f.receipt.baseline = b;
  f.receipt.attempts = [attempt("rolled_back", b.revision, bRestored, -1000, { candidateImageId: a.imageId })];
  await f.write(f.receipt);
  const { events: [rollback] } = await f.read({ deps: f.deps(bRestored) });
  assert.equal(rollback.payload.revision, rollback.payload.restoredRevision);
  assert.equal(rollback.eventCode, "deploy.rolled_back");
  assert.equal(Object.hasOwn(rollback.payload, "imageDigest"), false);
});

test("bad timestamps, repeated attempts, unsupported transitions and extra fields fail closed", async (t) => {
  const f = await fixture(t);
  for (const corrupt of [
    (r) => { r.schemaVersion = 2; },
    (r) => { r.attempts = []; },
    (r) => { r.attempts.reverse(); },
    (r) => { r.attempts[2].attemptId = r.attempts[1].attemptId; },
    (r) => { r.attempts[0].completedUtc = "2026-02-30T00:00:00Z"; },
    (r) => { r.attempts[0].completedUtc = "2026-11-10T01:59:56.000000001Z"; },
    (r) => { r.attempts[3].completedUtc = iso(1); },
    (r) => { r.attempts[3].completedUtc = r.attempts[2].completedUtc; },
    (r) => { r.attempts[0].attemptedRevision = a.revision; },
    (r) => { r.attempts[0].active = a; },
    (r) => { r.attempts[1].active = bRestored; },
    (r) => { r.attempts[2].active = b; },
    (r) => { r.attempts[2].active = { ...bRestored, revision: a.revision }; },
    (r) => { delete r.attempts[2].candidateImageId; },
    (r) => { r.attempts[2].candidateImageId = b.imageId; },
    (r) => { r.attempts[2].outcome = "rollback_pending"; },
    (r) => { r.attempts[1].message = "fixture-secret"; },
    (r) => { r.attempts[1].candidateImageId = a.imageId; },
    (r) => { r.baseline.log = "fixture-secret"; },
  ]) {
    const malformed = structuredClone(f.receipt);
    corrupt(malformed);
    await f.write(malformed);
    await assert.rejects(f.read({ deps: { clock: () => time, docker: () => assert.fail("invalid receipt called Docker") } }),
      { message: "INVALID_SOURCE_DATA" });
  }
  await writeFile(f.file, " ".repeat(16_385));
  await assert.rejects(f.read(), { message: "INVALID_LOCAL_FILE" });
});
