import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { describeSource, dockerCommand } from "./adapters.mjs";
import { collectOnce, loadCollectorConfig } from "./collect.mjs";
import { digest, imageDigest, matches, pick, scopeFields } from "./protocol.mjs";
import { createStack, docker, productionFingerprint, waitHttp } from "../ops-v1-dev/stack.mjs";
import {
  expectOk, mutation, profile, register, restartReceiverWithBindings, runCollector, writeCollectorConfig,
} from "../ops-v1-dev/fixtures.mjs";

async function fixtureConfig({ lab, directory, receiverDir }) {
  const selector = { context: "desktop-linux", project: lab + "-deploy", service: "web", instance: 1 };
  const scope = { projectKey: "lab", environmentKey: "dev", serviceKey: "web", sourceKey: "delivery",
    sourceKind: "deploy", hostKey: "fixture-desktop", selectorRef: "lab-dev-delivery" };
  const receiptFile = join(directory, "dev-deploy-results.json");
  const collectorSource = { ...scope, selector: { ...selector, receiptFile } };
  const attestTokenFile = "deploy-attest";
  const ingestTokenFile = "deploy-ingest";
  await Promise.all([attestTokenFile, ingestTokenFile].map((file) =>
    writeFile(join(receiverDir, file), randomBytes(32).toString("base64url"), { mode: 0o600, flag: "wx" })));
  const source = { ...describeSource(collectorSource, directory).descriptor, attestTokenFile };
  const handle = { source, collectorSource, attestTokenFile, ingestTokenFile };
  return { config: { sources: [source] }, handles: new Map([[scope.selectorRef, handle]]), scope, selector, receiptFile, handle };
}

const program = "require('node:http').createServer((_, res) => res.end('ready')).listen(3000, '127.0.0.1')";
const health = "fetch('http://127.0.0.1:3000').then(res => process.exit(res.ok ? 0 : 1)).catch(() => process.exit(1))";

function deploymentTarget(stack) {
  const { project, service, instance } = stack.receiverConfig.selector;
  assert.match(project, /^lab-ops-v1-dev-[0-9a-f]{10}-deploy$/);
  const name = project + "-web-1";
  const images = [];
  const ownershipFormat = '{{.Id}}|{{index .Config.Labels "io.lab.ops-deploy-fixture"}}|{{index .Config.Labels "com.docker.compose.project"}}';
  async function removeTarget() {
    const { code, output } = await docker(["container", "inspect", "--format", ownershipFormat, name], { allowFailure: true });
    if (code !== 0) return;
    const [id, marker, composeProject] = output.split("|");
    assert.ok(matches(digest, id) && marker === project && composeProject === project, "fixture owns the target");
    await docker(["container", "rm", "--force", id]);
  }
  return {
    async build(suffix) {
      const revision = randomBytes(20).toString("hex");
      const tag = `${project}:${suffix}`;
      images.push(tag);
      await docker(["build", "--pull=false", "--tag", tag, "-"], { timeout: 90_000, input: `FROM node:24-alpine
LABEL org.opencontainers.image.revision=${revision}
HEALTHCHECK --interval=1s --timeout=2s --retries=10 CMD ${JSON.stringify(["node", "-e", health])}
CMD ${JSON.stringify(["node", "-e", program])}
` });
      const { output: imageId } = await docker(["image", "inspect", "--format", "{{.Id}}", tag]);
      assert.ok(matches(imageDigest, imageId), "immutable test image");
      return { revision, imageId };
    },
    async activate(image) {
      await removeTarget();
      const { output: containerId } = await docker(["run", "--detach", "--name", name, "--pull", "never", "--network", "none",
        "--read-only", "--user", "1000:1000", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "--memory", "96m", "--pids-limit", "40", "--label", `io.lab.ops-deploy-fixture=${project}`,
        "--label", `com.docker.compose.project=${project}`, "--label", `com.docker.compose.service=${service}`,
        "--label", `com.docker.compose.container-number=${instance}`, "--label", "com.docker.compose.oneoff=False", image.imageId]);
      assert.ok(matches(digest, containerId), "immutable test container ID");
      for (let i = 0; i < 30; i++) {
        const { output } = await docker(["container", "inspect", "--format", "{{.State.Health.Status}}", containerId]);
        if (output === "healthy") return { ...image, containerId };
        await delay(400);
      }
      throw new Error("Isolated target did not pass its HTTP healthcheck");
    },
    async cleanup() {
      await removeTarget();
      for (const tag of images) await docker(["image", "rm", tag], { allowFailure: true });
    },
  };
}

async function exercise(stack, target) {
  const { receiptFile, selector, scope, handle } = stack.receiverConfig;
  const a = await target.build("a");
  const b = await target.build("b");
  const baseline = await target.activate(a);
  const receipt = { schemaVersion: 1, scope: pick(scope, scopeFields), target: selector, baseline, attempts: [] };
  async function publish(data = receipt) {
    const temporary = receiptFile + ".tmp";
    await writeFile(temporary, JSON.stringify(data), { mode: 0o600, flag: "wx" });
    await rename(temporary, receiptFile);
    await delay(350);
  }
  async function record(outcome, attemptedRevision, active, extra) {
    receipt.attempts.push({ attemptId: randomUUID(), outcome, attemptedRevision, active, completedUtc: new Date().toISOString(), ...extra });
    await publish();
  }

  await stack.migrateOperations();
  await stack.startReceiver();
  await waitHttp(stack.receiverOrigin + "/health/live", [200]);
  const lab = expectOk(await register(stack, profile("lab")), "create lab");
  expectOk(await register(stack, profile("sandbox")), "create second scope");
  await mkdir(join(stack.directory, "queue"));

  const bActivated = await target.activate(b);
  await record("succeeded", b.revision, bActivated);
  let configFile = await writeCollectorConfig(stack);
  handle.binding = expectOk(await runCollector(configFile, "attest", scope.selectorRef), "attest dev deployment source");
  expectOk(await register(stack, mutation("activate", lab, { bindingId: handle.binding.bindingId })), "activate dev deployment source");
  Object.assign(handle.source, { bindingId: handle.binding.bindingId, bindingGeneration: handle.binding.generation,
    ingestTokenFile: handle.ingestTokenFile });
  await restartReceiverWithBindings(stack);
  configFile = await writeCollectorConfig(stack);
  const config = await loadCollectorConfig(configFile);
  const poll = async (expected = "best_effort") => {
    const result = expected === "best_effort" ? await runCollector(configFile, "once", scope.selectorRef)
      : await collectOnce(config, config.sources[0], { clock: Date.now, fetch, docker: dockerCommand });
    assert.equal(result.coverage, expected);
    assert.ok(result.acknowledged >= 1);
  };
  await poll();
  console.log("PASS isolated activation and collector attestation");

  // A controlled preactivation rejection leaves the previously verified container intact.
  await record("failed", a.revision, bActivated);
  await poll();

  // A controlled post-cutover rejection forces an actual restore of the previous image.
  const aCandidate = await target.activate(a);
  assert.notEqual(aCandidate.containerId, baseline.containerId);
  await poll("unknown");
  const bRestored = await target.activate(b);
  assert.notEqual(bRestored.containerId, bActivated.containerId);
  await record("rolled_back", a.revision, bRestored, { candidateImageId: a.imageId });
  await poll();
  await record("succeeded", a.revision, await target.activate(a));
  await poll();
  await poll();
  console.log("PASS failed attempt, real image restore, same-revision retry and repeated polling");

  await publish({ ...receipt, scope: { ...scope, projectKey: "sandbox" } });
  await poll("unknown");
  await publish({ ...receipt, log: "forbidden-fixture-raw-data" });
  await poll("unknown");
  await writeFile(receiptFile, Buffer.from([0xff]));
  await poll("unknown");

  const rows = JSON.parse((await stack.psql(`SELECT json_agg(json_build_object(
    'scope', array[p.key, env.key, s.key, src.key], 'code', e.event_code, 'occurrenceKey', e.occurrence_key, 'payload', e.payload
  ) ORDER BY e.event_at) FROM ops.events e JOIN ops.projects p ON p.id = e.project_id
  JOIN ops.environments env ON env.id = e.environment_id JOIN ops.services s ON s.id = e.service_id
  JOIN ops.sources src ON src.id = e.source_id;`)).output);
  assert.equal(rows.length, 4);
  assert.equal(new Set(rows.map((row) => row.occurrenceKey)).size, 4);
  assert.deepEqual(rows.map(({ code, scope: storedScope, occurrenceKey, payload }) => {
    assert.deepEqual(storedScope, ["lab", "dev", "web", "delivery"]);
    assert.equal(payload.deploymentRef, occurrenceKey);
    const { deploymentRef: _, ...facts } = payload;
    return [code, facts];
  }), [["deploy.succeeded", { revision: b.revision, imageDigest: b.imageId }], ["deploy.failed", { revision: a.revision }],
    ["deploy.rolled_back", { revision: a.revision, restoredRevision: b.revision }],
    ["deploy.succeeded", { revision: a.revision, imageDigest: a.imageId }]]);
  const gaps = (await stack.psql("SELECT gap_reason FROM ops.ingest_batches WHERE coverage = 'unknown' ORDER BY received_at;")).output;
  assert.deepEqual(gaps.split(/\r?\n/), ["SOURCE_CHANGED", "SOURCE_CHANGED", "INVALID_SOURCE_DATA", "INVALID_SOURCE_DATA"]);
  console.log("PASS receiver and PostgreSQL scope, exact allowlist, deduplication and four source gaps");
}

const before = await productionFingerprint();
let stack;
let target;
try {
  stack = await createStack(fixtureConfig);
  target = deploymentTarget(stack);
  await exercise(stack, target);
} finally {
  try { await target?.cleanup(); } finally {
    try { await stack?.cleanup(); } finally {
      assert.deepEqual(await productionFingerprint(), before, "lab-prod fingerprint unchanged");
    }
  }
}
console.log(`PASS isolated fixtures removed and ${before.length} production containers verified read-only`);
