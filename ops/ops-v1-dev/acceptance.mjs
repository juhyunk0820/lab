import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describeSource, dockerCommand, verifySource } from "../operations/adapters.mjs";
import { createStack, docker, productionFingerprint, root, sqlText, waitHttp } from "./stack.mjs";
import {
  batch, createSource, databaseCommand, expectError, expectOk, field, fixtureConfig, hash, ingestCommand, iso,
  mutation, ownerLogin, privateReceiver, probeEvent, profile, rawReceiver, register, request, restartReceiverWithBindings,
  runCollector, waitSql, writeCollectorConfig,
} from "./fixtures.mjs";

const report = {};
const started = Date.now();
let stack;

async function record(id, action) {
  const at = Date.now();
  try {
    report[id] = { status: "pass", ms: Date.now() - at, ...(await action()) };
    report[id].ms = Date.now() - at;
    console.log(`${id} PASS`);
  } catch (error) {
    report[id] = { status: "fail", ms: Date.now() - at, error: String(error.message).slice(0, 700) };
    console.log(`${id} FAIL: ${report[id].error}`);
  }
}

function safeId(value) {
  assert.match(value, /^[a-f0-9-]{36}$/);
  return sqlText(value);
}

const jsonSql = async sql => JSON.parse((await stack.psql(sql)).output);
const scalar = async sql => (await stack.psql(sql)).output;
const projectState = async key => jsonSql(`SELECT json_build_object('projectId',id,'revision',revision,'state',state)
  FROM ops.projects WHERE key=${sqlText(key)};`);
const countProject = async key => Number(await scalar(`SELECT count(*) FROM ops.events e JOIN ops.projects p ON p.id=e.project_id WHERE p.key=${sqlText(key)};`));

async function newActive(key) {
  const p = expectOk(await register(stack, profile(key, key)), "create isolated case");
  const handle = await createSource(stack, key, "probe");
  const project = expectOk(await register(stack, mutation("activate", p, { bindingId: handle.binding.bindingId })), "activate isolated case");
  return { ...handle, project };
}

const ownerPath = key => `/admin/projects/${key}`;
const overviewPath = key => ownerPath(key) + "?environment=dev&service=web";
const eventPath = key => ownerPath(key) + "?tab=events&environment=dev&service=web";

async function readyReceipt() {
  const web = (await stack.compose(["ps", "-q", "web"])).output;
  const { output: image } = await docker(["inspect", "--format", "{{.Image}}", web]);
  assert.match(image, /^sha256:[0-9a-f]{64}$/);
  await writeFile(join(stack.directory, "last-success.json"), JSON.stringify({
    commit: stack.fixtureRevision, imageId: image, artifactImageId: image, configId: image,
    artifactSha256: hash("fixture-artifact"), previousCommit: "a".repeat(40), completedUtc: iso(-500),
  }), { mode: 0o600 });
  await writeFile(join(stack.directory, "app-signals.json"), JSON.stringify([
    { id: "fixture-sandbox-app", observedAt: iso(-500), severity: "error", componentKey: "fixture-db" },
  ]), { mode: 0o600 });
}

async function ownerPost(path, cookie, values, options = {}) {
  const ref = await request(stack.webOrigin, path === "/admin/projects" ? path : path + "?tab=settings", { cookie });
  assert.equal(ref.status, 200, "owner form available");
  const csrf = options.csrf ?? field(ref.text, "csrf");
  return request(stack.webOrigin, path, {
    method: "POST", cookie, body: new URLSearchParams({ ...values, csrf }),
    headers: { origin: options.origin ?? stack.webOrigin, accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
  });
}

const asOwner = (path, cookie) => request(stack.webOrigin, path, { cookie, headers: { accept: "application/json" } });

async function bindFixtureSources(cookie) {
  await mkdir(join(stack.directory, "queue"));
  const configFile = await writeCollectorConfig(stack);
  for (const handle of stack.receiverConfig.handles.values()) {
    try {
      handle.binding = expectOk(await runCollector(configFile, "attest", handle.source.selectorRef), "bind verified source");
    } catch (error) {
      const descriptor = describeSource(handle.collectorSource, stack.directory);
      try {
        await verifySource(descriptor, { docker: dockerCommand, fetch, clock: Date.now });
      } catch (verifyError) {
        throw new Error(`${handle.source.selectorRef} target check: ${String(verifyError.stderr ?? verifyError.message).trim().slice(0, 360)}`);
      }
      const diagnostic = await privateReceiver(stack, "attest", handle.attestToken, {});
      throw new Error(`${error.message}. Receiver returned ${diagnostic.status} ${diagnostic.data.code ?? "ok"}`);
    }
    const project = await projectState(handle.source.projectKey);
    const result = await ownerPost(ownerPath(handle.source.projectKey), cookie,
      { action: "activate", expectedRevision: project.revision, bindingId: handle.binding.bindingId });
    assert.equal(result.status, 303, "owner activates verified fixture (" + result.status + ")");
    Object.assign(handle.source, {
      ingestTokenFile: handle.ingestTokenFile, bindingId: handle.binding.bindingId, bindingGeneration: handle.binding.generation,
    });
  }
  await restartReceiverWithBindings(stack);
  return writeCollectorConfig(stack);
}

function nextPage(html) {
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1].replaceAll("&amp;", "&"));
  const found = links.find(link => link.startsWith("/admin/projects/") && link.includes("cursor="));
  assert.ok(found, "next signed cursor in owner page");
  return found;
}

async function verifyAuth(cookie) {
  for (const path of ["/admin/projects", overviewPath("lab"), eventPath("sandbox"), ownerPath("lab") + "?tab=settings"]) {
    const denied = await request(stack.webOrigin, path);
    assert.equal(denied.status, 401, `anonymous denied ${path}`);
    assert.match(denied.headers.get("cache-control") ?? "", /no-store/);
  }
  const forged = await request(stack.webOrigin, eventPath("lab"), { cookie: `lab_owner_session=${"Q".repeat(43)}` });
  assert.equal(forged.status, 401, "forged session denied");
  const foreign = await request(stack.webOrigin, ownerPath("lab") + "?tab=events&environment=prod&service=web", { cookie });
  assert.equal(foreign.status, 404, "cross-environment selector denied");
  const owner = await request(stack.webOrigin, "/admin/projects", { cookie });
  assert.equal(owner.status, 200, "owner list");
  assert.match(owner.headers.get("cache-control") ?? "", /private.*no-store/);
}

async function scopedWrite(role, payload, label) {
  return databaseCommand(stack, role, payload,
    `SET application_name=${sqlText(label)}; BEGIN;`, "SELECT pg_sleep(2); COMMIT;");
}

async function runningWrite(label) {
  await waitSql(stack, `SELECT count(*) FROM pg_stat_activity WHERE application_name=${sqlText(label)} AND wait_event='PgSleep';`, "1");
}

const before = await productionFingerprint();
try {
  stack = await createStack(fixtureConfig);
  await stack.startWeb();
  let cookie = await ownerLogin(stack);
  const prior = await Promise.all(["/", "/projects", "/admin/logs", "/health/ready"].map(path => request(stack.webOrigin, path, { cookie })));
  assert.deepEqual(prior.map(result => result.status), [200, 200, 200, 200], "baseline before ops migration");
  await stack.migrateOperations();
  await stack.startReceiver();
  await waitHttp(stack.receiverOrigin + "/health/live", [200]);
  for (const key of ["lab", "sandbox"]) {
    const { actorId: _, ...input } = profile(key);
    const created = await ownerPost("/admin/projects", cookie, input);
    assert.equal(created.status, 303, `owner registers ${key}`);
  }
  await readyReceipt();
  const collectorConfig = await bindFixtureSources(cookie);
  const labProbe = stack.receiverConfig.handles.get("lab-probe");
  const sandProbe = stack.receiverConfig.handles.get("sandbox-probe");
  const labDocker = stack.receiverConfig.handles.get("lab-docker");

  await record("R1", async () => {
    await stack.sandboxCompose(["restart", "web"]);
    await waitHttp(stack.sandboxOrigin + "/health/live", [200]);
    await stack.compose(["restart", "web"]);
    await stack.startWeb();
    cookie = await ownerLogin(stack);
    await readyReceipt();
    for (const handle of stack.receiverConfig.handles.values()) {
      const collected = await runCollector(collectorConfig, "once", handle.source.selectorRef);
      assert.ok(collected.acknowledged >= 1, `collector ACK ${handle.source.selectorRef}`);
    }
    const sourceKinds = await jsonSql(`SELECT json_agg(d ORDER BY key) FROM (
      SELECT p.key, array_agg(DISTINCT e.event_kind ORDER BY e.event_kind) AS kinds
      FROM ops.events e JOIN ops.projects p ON p.id=e.project_id GROUP BY p.key
    ) d;`);
    assert.deepEqual(sourceKinds, [
      { key: "lab", kinds: ["deploy.result", "docker.lifecycle", "probe.result"] },
      { key: "sandbox", kinds: ["app.signal", "docker.lifecycle", "probe.result"] },
    ]);
    const beforeRename = await countProject("lab");
    const renamed = expectOk(await register(stack, mutation("edit", await projectState("lab"), { name: "개발 Lab 검증" })), "rename lab");
    assert.equal(await countProject("lab"), beforeRename);
    assert.equal(renamed.projectId, (await projectState("lab")).projectId);
    const lab = await request(stack.webOrigin, overviewPath("lab"), { cookie });
    const sand = await request(stack.webOrigin, overviewPath("sandbox"), { cookie });
    assert.equal(lab.status, 200);
    assert.equal(sand.status, 200);
    assert.ok(lab.text.includes("개발 Lab 검증") && !lab.text.includes("개발 Sandbox"));
    assert.ok(sand.text.includes("개발 Sandbox") && !sand.text.includes("개발 Lab 검증"));
    const [labEvents, sandboxEvents] = await Promise.all([asOwner(eventPath("lab"), cookie), asOwner(eventPath("sandbox"), cookie)]);
    const labRows = JSON.parse(labEvents.text).events;
    const sandboxRows = JSON.parse(sandboxEvents.text).events;
    assert.ok(labRows.some(row => row.payload.statusCode === 200) && labRows.every(row => row.payload.statusCode !== 503));
    assert.ok(sandboxRows.some(row => row.payload.statusCode === 503) && sandboxRows.every(row => row.payload.statusCode !== 200));
    const [labChecks, sandboxChecks] = await Promise.all([asOwner(overviewPath("lab"), cookie), asOwner(overviewPath("sandbox"), cookie)]);
    assert.equal(JSON.parse(labChecks.text).checks.find(row => row.code === "http.ready")?.state, "pass");
    assert.equal(JSON.parse(sandboxChecks.text).checks.find(row => row.code === "http.ready")?.state, "fail");
    const scoped = await jsonSql(`SELECT json_agg(a ORDER BY key) FROM (
      SELECT p.key, array_agg(DISTINCT e.payload->>'statusCode') FILTER (WHERE e.event_kind='probe.result') AS statuses
      FROM ops.events e JOIN ops.projects p ON p.id=e.project_id GROUP BY p.key
    ) a;`);
    assert.deepEqual(scoped, [{ key: "lab", statuses: ["200"] }, { key: "sandbox", statuses: ["503"] }]);
    return { actualDocker: 2, labReady: 200, sandboxReady: 503, scopedRows: await countProject("lab") + await countProject("sandbox") };
  });

  await record("R2", async () => {
    const project = expectOk(await register(stack, profile("register-case", "등록 경합")), "new draft");
    const first = await createSource(stack, "register-case", "probe");
    await stack.psql(`UPDATE ops.source_bindings SET verified_at=now()-interval '16 minutes' WHERE id=${safeId(first.binding.bindingId)};`);
    expectError(await register(stack, mutation("activate", project, { bindingId: first.binding.bindingId })), "VERIFICATION_REQUIRED");
    const newer = await createSource(stack, "register-case", "probe", { configDigest: hash("changed-candidate") });
    assert.notEqual(newer.binding.bindingId, first.binding.bindingId);
    expectError(await register(stack, mutation("activate", project, { bindingId: first.binding.bindingId })), "VERIFICATION_REQUIRED");
    const active = expectOk(await register(stack, mutation("activate", project, { bindingId: newer.binding.bindingId })), "verified current candidate");
    const edits = await Promise.all(["첫 수정", "다른 수정"].map(name => ownerPost(ownerPath("register-case"), cookie,
      { action: "edit", expectedRevision: active.revision, name })));
    assert.deepEqual(edits.map(item => item.status).sort(), [303, 409]);
    const archive = mutation("archive", await projectState("register-case"));
    const original = expectOk(await register(stack, archive), "first archive");
    const repeated = expectOk(await register(stack, archive), "idempotent archive");
    assert.equal(repeated.revision, original.revision);
    assert.equal(await scalar(`SELECT count(*) FROM ops.registration_changes WHERE project_id=${safeId(project.projectId)} AND action='archive';`), "1");
  });

  await record("R3", async () => {
    await verifyAuth(cookie);
    const unauthenticatedPost = await request(stack.webOrigin, ownerPath("lab"), {
      method: "POST", body: new URLSearchParams({ action: "edit", name: "거절되어야 함" }),
      headers: { origin: stack.webOrigin, "content-type": "application/x-www-form-urlencoded" },
    });
    assert.equal(unauthenticatedPost.status, 401);
    const edit = { action: "edit", expectedRevision: (await projectState("lab")).revision, name: "거절되어야 함" };
    assert.equal((await ownerPost(ownerPath("lab"), cookie, edit, { csrf: "x".repeat(43) })).status, 403);
    assert.equal((await ownerPost(ownerPath("lab"), cookie, edit, { origin: stack.sandboxOrigin })).status, 403);
    const foreignToken = await privateReceiver(stack, "ingest", labProbe.attestToken, batch(labProbe.binding.generation, []));
    assert.equal(foreignToken.status, 401, "attestation credential cannot ingest");
    const badScope = await privateReceiver(stack, "ingest", labProbe.ingestToken,
      { ...batch(labProbe.binding.generation, []), projectId: (await projectState("sandbox")).projectId });
    assert.equal(badScope.status, 400, "body cannot choose project");
    const wrongProfile = await request(stack.receiverOrigin, "/v1/ingest", {
      method: "POST", body: JSON.stringify(batch(labProbe.binding.generation, [])),
      headers: { authorization: "Bearer " + sandProbe.ingestToken, "content-type": "application/json",
        "x-lab-ops-config-digest": labProbe.source.configDigest },
    });
    assert.equal(wrongProfile.status, 403, "wrong source configuration rejected");
    const wrongHost = ingestCommand(labProbe.source, labProbe.binding, batch(labProbe.binding.generation, []));
    wrongHost.hostKey = "other-dev-host";
    expectError(await rawReceiver(stack, wrongHost), "BINDING_SCOPE_MISMATCH");
    for (const role of ["lab_public", "lab_editor"]) {
      const denied = await stack.psql(`SET ROLE ${role}; SELECT count(*) FROM ops.events;`, { allowFailure: true });
      assert.notEqual(denied.code, 0);
      assert.match(denied.errors, /permission denied/);
    }
    const deniedWrite = await stack.psql("SET ROLE lab_ops_reader_dev; UPDATE ops.projects SET name='forbidden';", { allowFailure: true });
    assert.notEqual(deniedWrite.code, 0);
    const crossed = await stack.psql(`INSERT INTO ops.services(project_id,environment_id,key,label,kind)
      SELECT p.id,e.id,'forged','forged','web' FROM ops.projects p CROSS JOIN ops.environments e
      JOIN ops.projects s ON s.id=e.project_id WHERE p.key='lab' AND s.key='sandbox';`, { allowFailure: true });
    assert.notEqual(crossed.code, 0);
    assert.match(crossed.errors, /foreign key constraint/);
    const p = expectOk(await register(stack, profile("duplicate-case", "중복 대상")), "register duplicate test");
    const duplicate = await createSource(stack, "duplicate-case", "probe", { targetKey: labProbe.source.targetKey });
    expectError(await register(stack, mutation("activate", p, { bindingId: duplicate.binding.bindingId })), "TARGET_IN_USE");
  });

  await record("R4", async () => {
    const x = await newActive("race-case");
    const writes = scopedWrite("receiver", ingestCommand(x.identity, x.binding, batch(x.binding.generation, [probeEvent()])), "lab-ops-v1-race-ingest");
    await runningWrite("lab-ops-v1-race-ingest");
    const archival = register(stack, mutation("archive", x.project));
    assert.equal(expectOk(await writes, "earlier ingest").insertedCount, 1);
    expectOk(await archival, "archive after committed ingest");
    expectError(await rawReceiver(stack, ingestCommand(x.identity, x.binding, batch(x.binding.generation, [probeEvent()]))), "BINDING_INACTIVE");
    assert.equal(await countProject("race-case"), 1);

    const y = await newActive("swap-case");
    const newer = await createSource(stack, "swap-case", "probe", { configDigest: hash("replacement") });
    const swapping = scopedWrite("registrar", mutation("activate", y.project, { bindingId: newer.binding.bindingId }), "lab-ops-v1-race-swap");
    await runningWrite("lab-ops-v1-race-swap");
    const late = rawReceiver(stack, ingestCommand(y.identity, y.binding, batch(y.binding.generation, [probeEvent()])));
    expectOk(await swapping, "commit replacement");
    expectError(await late, "BINDING_INACTIVE");
    assert.equal(await countProject("swap-case"), 0);
    assert.equal(expectOk(await rawReceiver(stack,
      ingestCommand(newer.identity, newer.binding, batch(newer.binding.generation, [probeEvent()]))), "new generation").insertedCount, 1);
  });

  await record("E1", async () => {
    const second = new Date(Date.now() - 5000).toISOString().slice(0, 19);
    const instanceRef = "fixture-desktop:docker:" + "a".repeat(64);
    const events = ["123456711", "123456712"].map(fraction => ({
      occurrenceKey: "docker:" + hash(instanceRef + second + fraction), eventKind: "docker.lifecycle", eventCode: "container.started",
      occurredAt: `${second}.${fraction}Z`, observedAt: iso(-1000), payload: { instanceRef },
    }));
    const body = batch(labDocker.binding.generation, events, { fields: { coverage: "best_effort" } });
    const first = await privateReceiver(stack, "ingest", labDocker.ingestToken, body);
    assert.equal(first.status, 200);
    assert.equal(first.data.insertedCount, 2);
    const after = await countProject("lab");
    const replay = await privateReceiver(stack, "ingest", labDocker.ingestToken, body);
    assert.deepEqual(replay.data, first.data, "exact ACK replay");
    const overlap = await privateReceiver(stack, "ingest", labDocker.ingestToken, { ...body, batchKey: randomUUID() });
    assert.equal(overlap.data.dedupedCount, 2);
    const changed = await privateReceiver(stack, "ingest", labDocker.ingestToken, { ...body, events: events.slice(1) });
    assert.equal(changed.status, 409);
    assert.equal(changed.data.code, "BATCH_CONFLICT");
    const conflict = await privateReceiver(stack, "ingest", labDocker.ingestToken, { ...body, batchKey: randomUUID(),
      events: [{ ...events[1], occurrenceKey: "docker:" + hash("tentative") }, { ...events[0], eventCode: "container.stopped" }] });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.data.code, "OCCURRENCE_CONFLICT");
    assert.equal(await countProject("lab"), after, "all replay and rejected attempts preserve counts");
    return { sameSecondDistinct: 2, overlapDeduped: overlap.data.dedupedCount };
  });

  await record("E2", async () => {
    const clean = await newActive("zero-case");
    expectOk(await rawReceiver(stack, ingestCommand(clean.identity, clean.binding, batch(clean.binding.generation, []))), "fresh zero");
    const cleanPage = JSON.parse((await asOwner(eventPath("zero-case"), cookie)).text);
    assert.equal(cleanPage.sources[0].state, "recent");
    assert.deepEqual(cleanPage.events, []);
    const x = await newActive("freshness-case");
    const zero = batch(x.binding.generation, [], { offset: -600_000 });
    expectOk(await rawReceiver(stack, ingestCommand(x.identity, x.binding, zero)), "successful zero");
    const stale = await request(stack.webOrigin, overviewPath("freshness-case"), { cookie });
    assert.equal(stale.status, 200);
    assert.match(stale.text, /지연|오래된/);
    const noOccurredAt = probeEvent({ offset: -1200, status: 503 });
    delete noOccurredAt.occurredAt;
    const partial = batch(x.binding.generation, [noOccurredAt], { fields: {
      attemptResult: "partial", coverage: "partial", gapReason: "SOURCE_TRUNCATED",
    } });
    expectOk(await rawReceiver(stack, ingestCommand(x.identity, x.binding, partial)), "partial observations");
    assert.equal(JSON.parse((await asOwner(eventPath("freshness-case"), cookie)).text).sources[0].state, "partial");
    const failure = batch(x.binding.generation, [], { fields: {
      attemptResult: "failed", coverage: "unknown", gapReason: "SOURCE_UNAVAILABLE",
    } });
    expectOk(await rawReceiver(stack, ingestCommand(x.identity, x.binding, failure)), "recent failure");
    expectOk(await rawReceiver(stack, ingestCommand(x.identity, x.binding, { ...zero, batchKey: randomUUID() })), "old success arrives last");
    const latest = await scalar(`SELECT attempt_result FROM ops.ingest_batches WHERE binding_id=${safeId(x.binding.bindingId)} ORDER BY collected_at DESC,received_at DESC LIMIT 1;`);
    assert.equal(latest, "failed");
    assert.equal(await scalar(`SELECT count(*) FROM ops.events WHERE source_id=${safeId(x.binding.sourceId)} AND occurred_at IS NULL AND event_at=observed_at;`), "1");
    const page = await request(stack.webOrigin, eventPath("freshness-case"), { cookie });
    assert.equal(page.status, 200);
    assert.match(page.text, /수집 실패|확인 불가/);
    assert.match(page.text, /관측 시각|관측 기준/);
  });

  await record("E3", async () => {
    const x = await newActive("pages-case");
    const second = iso(-5000);
    const rows = Array.from({ length: 23 }, () => ({ ...probeEvent(), occurredAt: second, observedAt: second }));
    const seeded = expectOk(await rawReceiver(stack, ingestCommand(x.identity, x.binding, batch(x.binding.generation, rows))), "seed tied event timestamps");
    assert.equal(seeded.insertedCount, 23);
    const path = eventPath("pages-case");
    const first = await request(stack.webOrigin, path, { cookie });
    assert.equal(first.status, 200);
    const next = nextPage(first.text);
    const oldPage = await request(stack.webOrigin, next, { cookie });
    assert.equal(oldPage.status, 200);
    const arrivals = await Promise.all([200, 503].map(status => rawReceiver(stack,
      ingestCommand(x.identity, x.binding, batch(x.binding.generation, [{ ...probeEvent({ status }), occurredAt: second, observedAt: second }])))));
    assert.equal(arrivals.reduce((total, item) => total + (item.insertedCount ?? 0), 0), 2);
    const stablePage = await request(stack.webOrigin, next, { cookie });
    assert.equal(stablePage.status, 200);
    const timeline = html => [...html.matchAll(/id="event-([a-f0-9-]+)"/g)].map(match => match[1]);
    assert.equal(timeline(oldPage.text).length, 3);
    assert.deepEqual(timeline(stablePage.text), timeline(oldPage.text), "older event arrival preserves issued event page");
    const freshPage = await request(stack.webOrigin, path, { cookie });
    assert.equal(freshPage.status, 200);
    assert.notEqual(nextPage(freshPage.text), next, "new first page issues a different watermark");
    const tampered = await request(stack.webOrigin, next.replace("limit=20", "limit=19").replace("environment=dev", "environment=invalid"), { cookie });
    assert.ok([400, 404].includes(tampered.status));
    await ageOneEventAndExpire(x.project.projectId);
    assert.equal((await request(stack.webOrigin, next, { cookie })).status, 409);
  });

  await record("E4", async () => {
    const fakeSecret = "FIXTURE_ONLY_SENSITIVE_VALUE";
    const good = batch(labProbe.binding.generation, []);
    const denied = await privateReceiver(stack, "ingest", labProbe.ingestToken,
      { ...good, events: [{ ...probeEvent(), payload: { ...probeEvent().payload, raw: fakeSecret } }] });
    assert.equal(denied.status, 400);
    assert.ok(!denied.text.includes(fakeSecret));
    const unknown = await privateReceiver(stack, "ingest", labProbe.ingestToken, { ...good, schemaVersion: 2 });
    assert.equal(unknown.status, 422);
    const big = await privateReceiver(stack, "ingest", labProbe.ingestToken, " ".repeat(131073));
    assert.equal(big.status, 413);
    assert.ok(!big.text.includes(fakeSecret));
    const retained = await scalar(`SELECT count(*) FROM ops.events WHERE payload::text LIKE ${sqlText("%" + fakeSecret + "%")};`);
    assert.equal(retained, "0");
  });

  await record("O1", async () => {
    const sandboxId = (await stack.sandboxCompose(["ps", "-q", "web"])).output;
    const identity = async () => (await docker(["inspect", "--format", "{{.Id}}|{{.State.StartedAt}}", sandboxId])).output;
    const beforeStop = await identity();
    await stack.compose(["stop", "db"]);
    try {
      assert.equal((await request(stack.webOrigin, "/admin/projects", { cookie })).status, 503);
      assert.equal((await request(stack.sandboxOrigin, "/health/live")).status, 200);
    } finally {
      await stack.compose(["start", "db"]);
      await waitHttp(stack.webOrigin + "/health/ready", [200]);
    }
    await stack.compose(["stop", "web"]);
    try {
      assert.equal((await request(stack.sandboxOrigin, "/health/live")).status, 200);
      assert.equal(await identity(), beforeStop);
    } finally {
      await stack.startWeb();
      cookie = await ownerLogin(stack);
    }
  });

  await record("O2", async () => {
    const after = await Promise.all(["/", "/projects", "/admin/logs", "/health/ready"].map(path => request(stack.webOrigin, path, { cookie })));
    assert.deepEqual(after.map(result => result.status), prior.map(result => result.status));
    assert.deepEqual(JSON.parse(after[3].text), JSON.parse(prior[3].text));
    assert.equal((await request(stack.webOrigin, "/admin/logs")).status, 401);
    const migrations = await scalar("SELECT string_agg(version,',' ORDER BY version) FROM lab_meta.schema_migrations;");
    assert.equal(migrations, "001_content,002_operations");
    const settings = await request(stack.webOrigin, ownerPath("lab") + "?tab=settings", { cookie });
    assert.equal(settings.status, 200);
    const csrf = field(settings.text, "csrf");
    const logout = await request(stack.webOrigin, "/logout", {
      method: "POST", cookie, body: new URLSearchParams({ csrf }),
      headers: { origin: stack.webOrigin, "content-type": "application/x-www-form-urlencoded" },
    });
    assert.equal(logout.status, 303);
    assert.equal((await request(stack.webOrigin, eventPath("lab"), { cookie })).status, 401);
    cookie = await ownerLogin(stack);
    await stack.disableOps();
    cookie = await ownerLogin(stack);
    assert.equal((await request(stack.webOrigin, "/admin/projects", { cookie })).status, 404, "feature disabled by configuration");
    assert.equal((await request(stack.webOrigin, "/admin/logs", { cookie })).status, 200, "legacy logs survive disabled feature");
    return { baseline: prior.map(result => result.status), postMigration: after.map(result => result.status) };
  });

  await record("O3", async () => {
    const x = await newActive("retention-case");
    const inserted = expectOk(await rawReceiver(stack, ingestCommand(x.identity, x.binding,
      batch(x.binding.generation, [probeEvent(), probeEvent()]))), "retention fixtures");
    const batchId = safeId(inserted.batchId);
    await stack.psql(`UPDATE ops.ingest_batches SET received_at=now()-interval '17 days' WHERE id=${batchId};`);
    const expires = await ageOneEventAndExpire(x.project.projectId);
    assert.equal(expires.eventsDeleted, 1);
    assert.equal(await scalar(`SELECT count(*) FROM ops.ingest_batches WHERE id=${batchId};`), "1", "live row protects receipt");
    const old = probeEvent({ offset: -15 * 86_400_000 });
    const late = batch(x.binding.generation, [old], { fields: { windowFrom: iso(-15 * 86_400_000 - 1000), windowTo: iso(-15 * 86_400_000 + 1000) } });
    expectError(await rawReceiver(stack, ingestCommand(x.identity, x.binding, late)), "EVENT_EXPIRED");
    expectError(await rawReceiver(stack, ingestCommand(x.identity, x.binding, batch(x.binding.generation, [], { offset: -25 * 3600_000 }))), "BATCH_EXPIRED");
    await stack.psql(`INSERT INTO ops.ingest_batches
      (source_id,binding_id,batch_key,request_digest,collected_at,received_at,window_from,window_to,attempt_result,coverage)
      SELECT ${safeId(x.binding.sourceId)},${safeId(x.binding.bindingId)},gen_random_uuid(),repeat('b',64),now()-interval '1 second',now(),
        now()-interval '1 minute',now()-interval '1 second','ok','verified' FROM generate_series(1,20000);`);
    expectError(await rawReceiver(stack, ingestCommand(x.identity, x.binding, batch(x.binding.generation, [probeEvent()]))), "STORAGE_LIMIT");
    const gap = batch(x.binding.generation, [], { fields: { attemptResult: "partial", coverage: "partial", gapReason: "STORAGE_LIMIT" } });
    expectOk(await rawReceiver(stack, ingestCommand(x.identity, x.binding, gap)), "reserved space for a gap report");
    assert.equal(await countProject("retention-case"), 1, "recent row preserved");
    assert.equal(await scalar(`SELECT count(*) FROM ops.ingest_batches WHERE binding_id=${safeId(x.binding.bindingId)} AND gap_reason='STORAGE_LIMIT';`), "1");
  });
} catch (error) {
  report.setup = { status: "fail", error: String(error.message).slice(0, 700) };
  console.error(report.setup.error);
} finally {
  try {
    if (stack) await stack.cleanup();
  } catch (error) {
    report.cleanup = { status: "fail", error: String(error.message).slice(0, 400) };
  }
  try {
    assert.deepEqual(await productionFingerprint(), before, "production container fingerprint");
    report.production = { status: "pass", containers: before.length };
  } catch (error) {
    report.production = { status: "fail", error: String(error.message).split("\n")[0] };
  }
  const target = join(root, ".local");
  await mkdir(target, { recursive: true });
  await writeFile(join(target, "ops-v1-acceptance.json"), JSON.stringify({ at: iso(0), elapsedMs: Date.now() - started, report }, null, 2));
  const criteria = Object.keys(report).filter(key => /^[REO]\d$/.test(key));
  const passed = criteria.filter(key => report[key].status === "pass").length;
  console.log(`Acceptance: ${passed}/11. Production fingerprint: ${report.production.status}.`);
  if (passed !== 11 || Object.values(report).some(result => result.status !== "pass")) process.exitCode = 1;
}

async function ageOneEventAndExpire(projectId) {
  await stack.psql(`UPDATE ops.events SET occurred_at=now()-interval '15 days', event_at=now()-interval '15 days'
    WHERE id=(SELECT id FROM ops.events WHERE project_id=${safeId(projectId)} ORDER BY ingest_seq LIMIT 1);`);
  return expectOk(await jsonSql(`SET ROLE lab_ops_retention_dev; SELECT ops.expire_project(${safeId(projectId)}::uuid);`), "expire fixture rows");
}
