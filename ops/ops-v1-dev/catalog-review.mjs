import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { expectOk, fixtureConfig, mutation, profile, register, restartReceiverWithBindings, runCollector, writeCollectorConfig } from "./fixtures.mjs";
import { createStack, productionFingerprint, root, sqlText, waitHttp } from "./stack.mjs";

const prefix = "juhkang-catalog-review-";
const parent = await realpath(tmpdir());
const period = 180_000;
const retentionPeriod = 60 * 60_000;
const pending = async (folder, name) => {
  try { await readFile(join(folder, name)); return true; }
  catch (error) { if (error.code !== "ENOENT") throw error; return false; }
};

async function command(folder, name) {
  const checked = await realpath(folder);
  const local = relative(parent, checked);
  assert.ok(local.startsWith(prefix) && !local.includes(sep), "Expected the review control directory");
  assert.equal(await readFile(join(checked, "fixture"), "utf8"), prefix);
  await writeFile(join(checked, name), "", { flag: "wx" });
}

async function reviewConfig(options) {
  const fixture = await fixtureConfig(options);
  for (const [ref, handle] of fixture.handles) {
    if (!["docker", "probe"].includes(handle.source.sourceKind)) fixture.handles.delete(ref);
  }
  fixture.config.sources = [...fixture.handles.values()].map(handle => handle.source);
  return fixture;
}

async function connectDevelopment(stack) {
  await stack.startReceiver();
  await waitHttp(stack.receiverOrigin + "/health/live", [200]);
  await mkdir(join(stack.directory, "queue"));
  const projects = new Map();
  for (const key of ["lab", "sandbox"]) projects.set(key, expectOk(await register(stack, profile(key)), "register review project"));
  const initial = await writeCollectorConfig(stack);
  for (const handle of stack.receiverConfig.handles.values()) {
    handle.binding = expectOk(await runCollector(initial, "attest", handle.source.selectorRef), "attest review source");
    const key = handle.source.projectKey;
    const project = expectOk(await register(stack, mutation("activate", projects.get(key), { bindingId: handle.binding.bindingId })), "activate review source");
    projects.set(key, project);
    Object.assign(handle.source, {
      ingestTokenFile: handle.ingestTokenFile, bindingId: handle.binding.bindingId, bindingGeneration: handle.binding.generation,
    });
  }
  await restartReceiverWithBindings(stack);
  const config = await writeCollectorConfig(stack);
  const lab = projects.get("lab");
  const result = await stack.psql(`SELECT content.catalog_configure(
    '${randomUUID()}', '${randomUUID()}', id, catalog_revision,'local','${lab.projectId}',NULL,true,false,'[]')
    FROM content.projects WHERE catalog_key='lab';`);
  expectOk({ ok: JSON.parse(result.output).revision > 1 }, "link public Lab record to development operations");
  const poll = () => Promise.allSettled([...stack.receiverConfig.handles.values()].map(async handle => {
    const ref = handle.source.selectorRef;
    const collection = await runCollector(config, "once", ref);
    if (handle.source.sourceKind === "docker") {
      try { await runCollector(config, "runtime", ref); }
      catch { console.error("CATALOG_REVIEW_RUNTIME_NOT_OBSERVED", ref); }
    }
    return collection;
  }));
  const expire = () => stack.psql("SET ROLE lab_ops_retention_dev;\n" + [...projects.values()]
    .map(project => `SELECT ops.expire_project(${sqlText(project.projectId)}::uuid);`).join("\n"));
  return { poll, expire };
}

async function start() {
  const password = process.env.LAB_CATALOG_REVIEW_PASSWORD;
  delete process.env.LAB_CATALOG_REVIEW_PASSWORD;
  assert.match(password ?? "", /^[A-Za-z0-9_-]{24,32}$/, "Set a new development-only password");
  const control = await mkdtemp(join(parent, prefix));
  await writeFile(join(control, "fixture"), prefix, { flag: "wx" });
  let closing = false;
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { closing = true; });
  let stack;
  try {
    const before = await productionFingerprint();
    stack = await createStack(reviewConfig, { catalog: true, reviewPorts: true, reviewPassword: password });
    await stack.migrateOperations();
    await stack.migrateCatalog();
    const seed = await readFile(join(root, "web/content/public.json"), "utf8");
    await stack.psql(`SELECT content.seed_catalog(${sqlText(seed)}::jsonb);`);
    await stack.startCatalog();
    const { poll, expire } = await connectDevelopment(stack);
    const first = await poll();
    assert.ok(first.every(item => item.status === "fulfilled" && (item.value.acknowledged > 0 || item.value.ok === true)), "Initial development collection");
    assert.deepEqual(await productionFingerprint(), before);
    console.log(JSON.stringify({ editor:stack.editorOrigin, web:stack.webOrigin, username:stack.ownerUsername, lab:stack.lab, control }));
    let nextPoll = Date.now() + period;
    let nextRetention = Date.now() + retentionPeriod;
    while (!closing && !(await pending(control, "stop"))) {
      if (await pending(control, "refresh")) {
        await rm(join(control, "refresh"));
        try {
          await stack.refreshCatalog();
          console.log("CATALOG_REVIEW_REFRESHED");
        } catch (error) {
          console.error("CATALOG_REVIEW_REFRESH_FAILED", error.message);
        }
      }
      if (Date.now() >= nextPoll) {
        const results = await poll();
        if (results.some(result => result.status === "rejected")) console.error("CATALOG_REVIEW_COLLECTION_PARTIAL");
        nextPoll = Date.now() + period;
      }
      if (Date.now() >= nextRetention) {
        try { await expire(); }
        catch { console.error("CATALOG_REVIEW_RETENTION_FAILED"); }
        nextRetention = Date.now() + retentionPeriod;
      }
      await delay(1000);
    }
  } finally {
    if (stack) await stack.cleanup();
    for (const name of ["stop", "refresh", "fixture"]) await rm(join(control, name), { force: true });
    await rmdir(control);
  }
}

const [mode, directory, ...extra] = process.argv.slice(2);
if (mode === "start" && !directory) await start();
else if (["stop", "refresh"].includes(mode) && directory && !extra.length) await command(directory, mode);
else throw new Error("Use catalog-review.mjs start, refresh <control>, or stop <control>");
