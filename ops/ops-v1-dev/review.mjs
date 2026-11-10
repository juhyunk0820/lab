import { strict as assert } from "node:assert";
import { mkdir, mkdtemp, readFile, realpath, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  expectOk, fixtureConfig, mutation, ownerLogin, profile, register, request, restartReceiverWithBindings,
  runCollector, writeCollectorConfig,
} from "./fixtures.mjs";
import { createStack, productionFingerprint, waitHttp } from "./stack.mjs";

const prefix = "juhkang-ops-review-";
const lifetime = 4 * 60 * 60_000;
const tick = 60_000;
const eventPath = key => "/admin/projects/" + key + "?tab=events&environment=dev&service=web";
const parent = await realpath(tmpdir());

async function stop(folder) {
  const checked = await realpath(folder);
  const name = relative(parent, checked);
  assert.ok(name.startsWith(prefix) && !name.includes(sep), "Expected a review control folder under the Windows temp directory");
  assert.equal(await readFile(join(checked, "fixture"), "utf8"), prefix, "Expected a review control marker");
  await writeFile(join(checked, "stop"), "", { flag: "wx" });
}

async function shouldStop(folder) {
  try {
    await readFile(join(folder, "stop"));
    return true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return false;
  }
}

async function review() {
  const password = process.env.LAB_OPS_REVIEW_PASSWORD;
  delete process.env.LAB_OPS_REVIEW_PASSWORD;
  assert.match(password ?? "", /^[A-Za-z0-9_-]{24,32}$/, "Set a new random development-only review password");
  const control = await mkdtemp(join(parent, prefix));
  const controller = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => controller.abort());
  let stack;
  try {
    await writeFile(join(control, "fixture"), prefix, { flag: "wx" });
    const before = await productionFingerprint();
    stack = await createStack(async options => {
      const fixture = await fixtureConfig(options);
      for (const [ref, handle] of fixture.handles) {
        if (!["docker", "probe"].includes(handle.source.sourceKind)) fixture.handles.delete(ref);
      }
      fixture.config.sources = [...fixture.handles.values()].map(handle => handle.source);
      return fixture;
    }, { reviewPassword: password });
    await stack.migrateOperations();
    await stack.startWeb();
    await stack.startReceiver();
    await waitHttp(stack.receiverOrigin + "/health/live", [200]);
    await mkdir(join(stack.directory, "queue"));
    const projects = new Map();
    for (const key of ["lab", "sandbox"]) projects.set(key, expectOk(await register(stack, profile(key)), "register review project"));
    let config = await writeCollectorConfig(stack);
    for (const handle of stack.receiverConfig.handles.values()) {
      handle.binding = expectOk(await runCollector(config, "attest", handle.source.selectorRef), "attest review source");
      const key = handle.source.projectKey;
      const project = expectOk(await register(stack, mutation("activate", projects.get(key), { bindingId: handle.binding.bindingId })), "activate review source");
      projects.set(key, project);
      Object.assign(handle.source, {
        ingestTokenFile: handle.ingestTokenFile, bindingId: handle.binding.bindingId, bindingGeneration: handle.binding.generation,
      });
    }
    await restartReceiverWithBindings(stack);
    config = await writeCollectorConfig(stack);
    const poll = () => Promise.allSettled([...stack.receiverConfig.handles.keys()].map(ref => runCollector(config, "once", ref)));
    const first = await poll();
    assert.ok(first.every(item => item.status === "fulfilled" && item.value.acknowledged > 0), "Initial review collection");
    const owner = await ownerLogin(stack);
    const [lab, sandbox] = await Promise.all(["lab", "sandbox"].map(async key => {
      const path = eventPath(key);
      assert.equal((await request(stack.webOrigin, path)).status, 401, "Anonymous event request");
      const result = await request(stack.webOrigin, path, { cookie: owner, headers: { accept: "application/json" } });
      assert.equal(result.status, 200, "Owner event request");
      return JSON.parse(result.text).events.map(row => row.payload.statusCode).filter(Number.isInteger);
    }));
    assert.deepEqual([...new Set(lab)], [200]);
    assert.deepEqual([...new Set(sandbox)], [503]);
    assert.deepEqual(await productionFingerprint(), before, "Production fingerprint");
    const expiresAt = Date.now() + lifetime;
    console.log(JSON.stringify({ origin: stack.webOrigin, username: stack.ownerUsername, control, expiresAt: new Date(expiresAt).toISOString(),
      lab: stack.lab, sandbox: stack.sandbox, labStatus: 200, sandboxStatus: 503, productionFingerprint: "unchanged" }));
    let nextPoll = Date.now() + tick;
    while (!controller.signal.aborted && Date.now() < expiresAt && !(await shouldStop(control))) {
      await delay(1000);
      if (Date.now() >= nextPoll) {
        const results = await poll();
        if (results.some(item => item.status === "rejected")) console.error("REVIEW_COLLECTION_PARTIAL");
        nextPoll = Date.now() + tick;
      }
    }
  } finally {
    if (stack) await stack.cleanup();
    if (await shouldStop(control)) await rm(join(control, "stop"));
    await rm(join(control, "fixture"));
    await rmdir(control);
  }
}

const [mode, target, ...extra] = process.argv.slice(2);
if (mode === "start" && !target) await review();
else if (mode === "stop" && target && !extra.length) await stop(target);
else throw new Error("Use review.mjs start or review.mjs stop <control folder>");
