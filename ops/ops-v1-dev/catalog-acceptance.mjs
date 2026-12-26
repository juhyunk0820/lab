import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { createStack, docker, productionFingerprint, root, sqlText, waitHttp } from "./stack.mjs";
import { checkContent, checkInsight } from "./content-check.mjs";
import {
  batch, expectOk, field, fixtureConfig, hash, ingestCommand, iso, mutation, ownerLogin, privateReceiver, probeEvent,
  profile, rawReceiver, register, request, restartReceiverWithBindings, runCollector, waitSql, writeCollectorConfig,
} from "./fixtures.mjs";

const { DEFAULT_SITE } = await import(pathToFileURL(join(root, "web/lib/site-content.ts")).href);
const source = JSON.parse(await readFile(join(root, "web/content/public.json"), "utf8"));
const seedSlugs = source.projects.map(project => project.slug);
// Diagnostic mode: run every check even after one fails. The run still counts as failed.
const keepGoing = process.env.LAB_CATALOG_ACCEPTANCE_CONTINUE === "1";
const fixturePassword = process.env.LAB_CATALOG_REVIEW_PASSWORD;
delete process.env.LAB_CATALOG_REVIEW_PASSWORD;
if (fixturePassword && !/^[A-Za-z0-9_-]{24,32}$/.test(fixturePassword)) throw new Error("Use a new development-only password");
const started = Date.now();
const results = {};
const productionBefore = await productionFingerprint();
let stack;
let editorCookie;
let publicCookie;
let csrf;
const editPath = "/admin/catalog";
const json = value => sqlText(JSON.stringify(value)) + "::jsonb";
const uuid = value => sqlText(value) + "::uuid";
const time = value => sqlText(value) + "::timestamptz";
const scalar = async script => (await stack.psql(script)).output;
const read = (path, options) => request(stack.webOrigin, path, options);
const editor = (path, options) => request(stack.editorOrigin, path, { cookie: editorCookie, ...options });

async function check(id, test) {
  const at = Date.now();
  try {
    const evidence = await test();
    results[id] = { status: "pass", ms: Date.now() - at, ...evidence };
    console.log(id + " PASS");
  } catch (error) {
    results[id] = { status: "fail", ms: Date.now() - at, error: String(error.message).slice(0, 500) };
    console.error(id + " FAIL", results[id].error);
    process.exitCode = 1;
    if (!keepGoing) throw error;
  }
}

function draft(title) {
  return { title, summary: title + "의 공개 소개", kind: "personal", progress: "in-progress", art: "host",
    updatedAt: "2026-11-10", tags: "Docker, PostgreSQL", body: "## 프로젝트 소개\n공개할 상세 문단입니다." };
}
const pathFor = id => editPath + "/" + id;
const homeProjects = html => ({
  featured: [...html.matchAll(/data-project="([^"]+)"/g)].map(match => match[1]),
  others: [...html.matchAll(/data-project-row="([^"]+)"/g)].map(match => match[1]),
});
// The home shows three cards, one per place; a place without a public project takes the newest of the rest. Every other project is listed below.
function expectedHome(newestFirst) {
  const rest = newestFirst.filter(slug => !DEFAULT_SITE.featured.includes(slug));
  const featured = DEFAULT_SITE.featured.flatMap(slug => newestFirst.includes(slug) ? slug : rest.shift() ?? []);
  return { featured, others: newestFirst.filter(slug => !featured.includes(slug)) };
}

async function revision(id) {
  const page = await editor(pathFor(id));
  assert.equal(page.status, 200, "editor project form");
  return field(page.text, "revision");
}

function post(path, values, options = {}) {
  const form = new URLSearchParams({ csrf, command: randomUUID(), ...values });
  for (const check of options.checks ?? []) form.append("check", check);
  return editor(path, {
    method: "POST", body: form, cookie: options.cookie ?? editorCookie,
    headers: { origin: stack.editorOrigin, "content-type": "application/x-www-form-urlencoded", ...options.headers },
  });
}

async function create(slug, values = draft(slug)) {
  const response = await post(editPath, { action: "create", slug, ...values });
  assert.equal(response.status, 303, "create draft: " + response.text.slice(0, 300));
  const id = response.headers.get("location").split("/").at(-1).split("?")[0];
  assert.match(id, /^[a-f0-9-]{36}$/);
  return id;
}

async function mutate(id, action, values = {}, options = {}) {
  return post(pathFor(id), { action, revision: await revision(id), ...values }, options);
}

async function publish(id) {
  const preview = await editor(pathFor(id) + "?view=preview");
  assert.equal(preview.status, 200);
  assert.match(preview.text, /발행 미리보기/);
  return post(pathFor(id), { action: "publish", confirm: "1", revision: field(preview.text, "revision"), command: field(preview.text, "command") });
}

async function hosting(id, profile, target, showHosting, checks = []) {
  return mutate(id, "hosting", {
    hosting: profile, target: target?.id ?? "", showHosting: showHosting ? "1" : "", showStatus: checks.length ? "1" : "",
  }, { checks: checks.map(s => [s.environment, s.binding, "http.ready", "web-ready"].join("/")) });
}

const catalogFingerprint = () => scalar(`SELECT jsonb_build_object(
  'projects',(SELECT jsonb_agg(jsonb_build_array(id,slug,catalog_key,seed_order,publication_revision) ORDER BY seed_order) FROM content.projects),
  'notes',(SELECT jsonb_agg(jsonb_build_array(id,slug,catalog_key,project_id) ORDER BY slug) FROM content.posts));`);

async function operationsTarget(key, withApi = false) {
  const id = randomUUID();
  const prod = randomUUID();
  const dev = randomUUID();
  const alternate = withApi ? randomUUID() : null;
  const types = [[prod,"web","probe"], [dev,"web","probe"], [prod,"web","docker"]];
  if (withApi) types.push([prod,"api","probe"]);
  if (alternate) types.push([alternate,"web","probe"]);
  let sql = `INSERT INTO ops.projects (id,key,name,description,state) VALUES (${uuid(id)},${sqlText(key)},${sqlText(key)},'synthetic development fixture','active');
    INSERT INTO ops.environments(id,project_id,key,label,kind) VALUES
    (${uuid(prod)},${uuid(id)},'simulated-production','모의 운영','production'),(${uuid(dev)},${uuid(id)},'dev','개발','development');`;
  if (alternate) sql += `INSERT INTO ops.environments(id,project_id,key,label,kind)
    VALUES (${uuid(alternate)},${uuid(id)},'simulated-alternate','다른 모의 운영','production');`;
  const services = new Map();
  const bindings = [];
  for (const [environment, keyName, kind] of types) {
    const serviceKey = environment + keyName;
    if (!services.has(serviceKey)) {
      const service = randomUUID();
      services.set(serviceKey, service);
      sql += `INSERT INTO ops.services(id,project_id,environment_id,key,label,kind) VALUES
      (${uuid(service)},${uuid(id)},${uuid(environment)},${sqlText(keyName)},${sqlText(keyName)},${sqlText(keyName)});`;
    }
    const service = services.get(serviceKey);
    const sourceId = randomUUID();
    const binding = randomUUID();
    const keyHash = hash(binding);
    sql += `INSERT INTO ops.sources(id,project_id,environment_id,service_id,key,kind) VALUES
      (${uuid(sourceId)},${uuid(id)},${uuid(environment)},${uuid(service)},${sqlText(kind)},${sqlText(kind)});
      INSERT INTO ops.source_bindings (id,source_id,generation,host_key,selector_ref,target_key,config_digest,state,verified_at,verified_digest,verified_by,activated_at)
      VALUES (${uuid(binding)},${uuid(sourceId)},1,'fixture-desktop',${sqlText("source:" + keyHash)},${sqlText("target:" + keyHash)},
      ${sqlText(keyHash)},'active',now(),${sqlText(keyHash)},'fixture-desktop',now());`;
    bindings.push({ project: id, environment, service, sourceId, binding, kind, keyName, configDigest: keyHash });
  }
  const dockerSource = bindings.find(item => item.kind === "docker");
  dockerSource.instance = randomUUID();
  dockerSource.runtimeRef = "fixture-desktop:docker:" + hash(dockerSource.instance);
  sql += `INSERT INTO ops.instances (id,service_id,runtime_ref,first_seen_at,last_seen_at)
    VALUES (${uuid(dockerSource.instance)},${uuid(dockerSource.service)},${sqlText(dockerSource.runtimeRef)},now()-interval '1 day',now());`;
  await stack.psql(sql);
  return { id, prod, dev, web: bindings[0], devWeb: bindings[1], docker: dockerSource, api: bindings[3], alternateWeb: bindings[4] };
}

async function observe(source, state, offset = -1500) {
  const at = iso(offset - 500);
  const events = state === "empty" || state === "collection-error" ? [] : [
    { ...probeEvent({ status: state === "fail" ? 503 : 200 }), occurredAt: at, observedAt: at },
  ];
  const body = batch(1, events, { offset, ...(state === "collection-error" && {
    fields: { attemptResult: "failed", coverage: "unknown", gapReason: "SOURCE_UNAVAILABLE" },
  }) });
  const identity = { hostKey: "fixture-desktop", configDigest: source.configDigest };
  const binding = { bindingId: source.binding };
  return expectOk(await rawReceiver(stack, ingestCommand(identity, binding, body)), "accept synthetic scoped check");
}

async function lifecycle(source, code, offset) {
  const at = iso(offset - 500);
  const event = { occurrenceKey: "fixture:" + randomUUID(), eventKind: "docker.lifecycle", eventCode: code,
    occurredAt: at, observedAt: at, payload: { instanceRef: source.runtimeRef } };
  const body = batch(1, [event], { offset, fields: { coverage: "best_effort" } });
  const identity = { hostKey: "fixture-desktop", configDigest: source.configDigest };
  return expectOk(await rawReceiver(stack, ingestCommand(identity, { bindingId: source.binding }, body)), "accept synthetic lifecycle");
}

async function clearChecks(...bindings) {
  const filter = bindings.map(item => uuid(item.binding)).join(",");
  await stack.psql(`DELETE FROM ops.events WHERE binding_id IN (${filter}); DELETE FROM ops.ingest_batches WHERE binding_id IN (${filter});`);
}

async function sample(source, state, offset = -1000) {
  await stack.psql(`SET ROLE lab_catalog_sampler; SELECT content.catalog_sample(${uuid(source.binding)},${uuid(source.instance)},${sqlText(state)},${time(iso(offset))});`);
}

async function badge(id) {
  const output = await scalar(`SET ROLE lab_public; SELECT status FROM published.catalog_badges(ARRAY[${uuid(id)}]);`);
  return output || null;
}

async function writeReport() {
  const directory = join(root,".local");
  await mkdir(directory,{recursive:true});
  const filename = process.env.LAB_CATALOG_WEB_TARGET === "runner" ? "catalog-acceptance.runner.json" : "catalog-acceptance.json";
  await writeFile(join(directory,filename),JSON.stringify({ at:new Date().toISOString(), elapsedMs:Date.now()-started, results },null,2));
}

async function dbDenied(role, script) {
  const denied = await stack.psql("SET ROLE " + role + "; " + script, { allowFailure: true });
  assert.notEqual(denied.code, 0, role + " denied");
  assert.match(denied.errors, /permission denied/);
}

try {
  stack = await createStack(fixtureConfig, { catalog: true, reviewPassword: fixturePassword });
  await stack.startWeb();
  const prior = await read("/");
  assert.equal(prior.status, 200);
  await stack.migrateOperations();
  await stack.migrateCatalog();
  const labLegacyId = randomUUID();
  const existing = source.projects[0];
  await stack.psql(`INSERT INTO content.projects(id,slug,title,summary,is_public)
    VALUES (${uuid(labLegacyId)},${sqlText(existing.slug)},${sqlText(existing.title)},${sqlText(existing.summary)},true);`);

  await check("C2", async () => {
    const conflicting = structuredClone(source);
    conflicting.projects[2].slug = conflicting.projects[1].slug;
    const rejected = await stack.psql("SELECT content.seed_catalog(" + json(conflicting) + ");", { allowFailure: true });
    assert.notEqual(rejected.code, 0);
    assert.equal(await scalar("SELECT count(*) FROM content.project_publications; SELECT count(*) FROM content.posts; SELECT count(*) FROM content.catalog_seed;"), "0\n0\n0");
    await stack.psql("SELECT content.seed_catalog(" + json(source) + ");");
    const fingerprint = await catalogFingerprint();
    await stack.psql("SELECT content.seed_catalog(" + json(source) + ");");
    assert.equal(await catalogFingerprint(), fingerprint);
    assert.equal(await scalar("SELECT id FROM content.projects WHERE slug='home-lab';"), labLegacyId);
    assert.equal(await scalar("SELECT count(*) FROM published.catalog_projects; SELECT count(*) FROM published.catalog_notes;"), "10\n4");
    assert.equal(await scalar(`SELECT count(*) FROM content.posts WHERE project_id=${uuid(labLegacyId)};`), "3");
    await stack.startCatalog();
    const home = await read("/");
    assert.equal(home.status, 200);
    assert.deepEqual(homeProjects(home.text), homeProjects(prior.text));
    assert.deepEqual(homeProjects(home.text), expectedHome(seedSlugs));
    const list = await read("/projects");
    assert.match(list.text, /id="collaboration"/);
    for (const project of source.projects) {
      const page = await read("/projects/" + project.slug);
      assert.equal(page.status, 200, project.slug);
      assert.ok(page.text.includes(project.title), project.slug);
      for (const link of project.links ?? []) assert.ok(page.text.includes(link.url), project.slug + " reviewed link");
      if (project.clientOwnedCode || project.sourceVisibility === "private") assert.match(page.text, /Private/);
      if (project.sourceUrl) assert.ok(page.text.includes(project.sourceUrl));
    }
    for (const note of source.notes) {
      const page = await read("/blog/" + note.slug);
      assert.equal(page.status, 200, note.slug);
      assert.ok(page.text.includes(note.title), note.slug);
      if (note.projectId) assert.ok(page.text.includes("/projects/home-lab"));
    }
    editorCookie = await ownerLogin({ ...stack, webOrigin: stack.editorOrigin, ownerCookie: "lab_catalog_owner_session" });
    publicCookie = await ownerLogin(stack);
    const form = await editor(editPath + "/new");
    assert.equal(form.status, 200);
    csrf = field(form.text, "csrf");
    return { projects: 10, notes: 4, preservedUuid: true, conflictRows: 0 };
  });

  const unpublished = "카탈로그검증-비공개-고유표식";
  let first;
  let second;
  await check("C1", async () => {
    first = await create("catalog-first", draft("카탈로그 첫 발행"));
    const draftPage = await editor(pathFor(first) + "?view=preview");
    assert.match(draftPage.text, /카탈로그 첫 발행/);
    assert.match(draftPage.headers.get("cache-control"), /private.*no-store/);
    assert.equal((await editor(pathFor(first) + "?view=preview", { cookie: null })).status, 404);
    assert.equal((await read("/projects/catalog-first")).status, 404);
    assert.doesNotMatch((await read("/")).text, /카탈로그 첫 발행/);
    const webBefore = (await stack.compose(["ps","-q","web"])).output;
    const at = Date.now();
    assert.equal((await publish(first)).status, 303);
    const home = await read("/");
    assert.deepEqual(homeProjects(home.text), expectedHome(["catalog-first", ...seedSlugs]));
    assert.match((await read("/projects")).text, /catalog-first/);
    const detail = await read("/projects/catalog-first");
    assert.match(detail.text, /<title(?:\s[^>]*)?>카탈로그 첫 발행/);
    assert.match(detail.text, /공개할 상세 문단/);
    assert.equal((await stack.compose(["ps","-q","web"])).output, webBefore);
    const visibleMs = Date.now()-at;
    second = await create("catalog-second", draft("카탈로그 둘째 발행"));
    assert.equal((await publish(second)).status, 303);
    assert.equal((await mutate(first,"save",draft(unpublished))).status, 303);
    assert.match((await editor(pathFor(first)+"?view=preview")).text, new RegExp(unpublished));
    assert.doesNotMatch((await read("/projects/catalog-first")).text, new RegExp(unpublished));
    assert.equal((await publish(first)).status, 303);
    assert.match((await read("/projects/catalog-first")).text, new RegExp(unpublished));
    assert.deepEqual(homeProjects((await read("/")).text), expectedHome(["catalog-second", "catalog-first", ...seedSlugs]), "republishing keeps the order");
    return { publishToHomeAndDetailMs: visibleMs, imageUnchanged: true };
  });

  await check("T1", async () => {
    const slug = "personal-trading";
    const detailPath = "/projects/" + slug;
    const title = "Personal Trading fixture";
    const id = await create(slug, { ...draft(title), sourceVisibility: "private" });
    const previewPath = pathFor(id) + "?view=preview";
    const preview = await editor(previewPath);
    assert.equal(preview.status, 200);
    assert.match(preview.headers.get("cache-control"), /private.*no-store/);
    assert.match(preview.text, /오너 미리보기 · 가상 데이터/);
    assert.match(preview.text, /T-020/);
    assert.equal((await editor(previewPath, { cookie: null })).status, 404);
    assert.equal((await request(stack.gatewayOrigin, previewPath)).status, 404);
    assert.equal((await request(stack.gatewayOrigin, detailPath)).status, 404);
    for (const path of ["/", "/projects"]) assert.ok(!(await read(path)).text.includes(title));
    assert.equal((await publish(id)).status, 303);
    const published = await request(stack.gatewayOrigin, detailPath);
    assert.equal(published.status, 200);
    assert.match(published.text, /검증이 끝난 성과를 기다리고 있습니다/);
    assert.doesNotMatch(published.text, /T-020|가상 데이터|\+5\.8%/);

    const now = Date.now();
    const kstPastDate = days => new Date(now + 9 * 3600000 - days * 86400000).toISOString().slice(0, 10);
    const trading = { schemaVersion: 1, projectSlug: slug, environment: "paper", execution: "automatic",
      fromDate: kstPastDate(8), throughDate: kstPastDate(2), calculatedAt: new Date(now).toISOString(),
      metrics: { returnPercent: 37.26, maxDrawdownPercent: 8.43, fillCount: 26 } };
    const snapshotPath = join(stack.tradingSnapshotsDir, "current.json");
    const metricMarkers = /37\.26|42\.81|8\.43|대조한 체결 수|일별 종가 기준 성과/;
    await writeFile(snapshotPath, JSON.stringify({ ...trading, accountNumber: "fixture-secret-field" }));
    const rejected = await request(stack.gatewayOrigin, detailPath);
    assert.equal(rejected.status, 200);
    assert.match(rejected.text, /검증이 끝난 성과를 기다리고 있습니다/);
    assert.doesNotMatch(rejected.text, /fixture-secret-field|37\.26|8\.43/);

    await writeFile(snapshotPath, JSON.stringify(trading));
    const summaryOnly = await request(stack.gatewayOrigin, detailPath);
    assert.equal(summaryOnly.status, 200);
    assert.match(summaryOnly.text, /\+37\.26%/);
    assert.match(summaryOnly.text, /일별 성과를 받으면 차트를 표시합니다/);
    assert.doesNotMatch(summaryOnly.text, /<svg class="trading-chart|T-020/);

    const series = [
      { date: trading.fromDate, returnPercent: 23.15, drawdownPercent: 0 },
      { date: kstPastDate(5), returnPercent: 12.77, drawdownPercent: 8.43 },
      { date: trading.throughDate, returnPercent: 37.26, drawdownPercent: 0 },
    ];
    await writeFile(snapshotPath, JSON.stringify({ ...trading, series }));
    function assertCharts(page, pointCount, lastDate) {
      assert.match(page.text, /전략의 일별 종가 기준 성과/);
      assert.match(page.text, /일별 평가액의 고점 대비 낙폭/);
      assert.ok(page.text.includes(`<span>${trading.fromDate}</span><span>${lastDate} KST</span>`));
      for (const section of ["trading-performance", "trading-drawdown"]) {
        const html = page.text.split(`id="${section}"`)[1]?.split("</section>")[0];
        const polyline = html?.match(/<polyline points="([\d., ]+)"/);
        assert.ok(polyline, `${section} should render an SVG curve`);
        assert.equal(polyline[1].split(" ").length, pointCount);
      }
      assert.doesNotMatch(page.text, /가상 데이터|T-0(?:17|18|19|20)|55\.0%|fixture-secret-field/);
    }
    for (const page of [await editor(previewPath), await request(stack.gatewayOrigin, detailPath)]) {
      assert.equal(page.status, 200);
      assert.match(page.headers.get("cache-control"), /private.*no-store/);
      assert.match(page.text, /\+37\.26%/);
      assert.match(page.text, /−8\.43%/);
      assert.match(page.text, /대조한 체결 수/);
      assert.match(page.text, /26건/);
      assert.ok(page.text.includes(trading.throughDate));
      assertCharts(page, 3, trading.throughDate);
    }

    const nextDay = kstPastDate(1);
    const replacementPath = join(stack.tradingSnapshotsDir, "current.next.json");
    await writeFile(replacementPath, JSON.stringify({ ...trading, throughDate: nextDay,
      metrics: { ...trading.metrics, returnPercent: 42.81, fillCount: 27 },
      series: [...series, { date: nextDay, returnPercent: 42.81, drawdownPercent: 0 }] }));
    await rename(replacementPath, snapshotPath);
    for (const page of [await editor(previewPath), await request(stack.gatewayOrigin, detailPath)]) {
      assert.equal(page.status, 200);
      assert.match(page.text, /\+42\.81%/);
      assert.match(page.text, /27건/);
      assert.doesNotMatch(page.text, /\+37\.26%|26건/);
      assertCharts(page, 4, nextDay);
    }
    for (const path of ["/", "/projects", "/projects/catalog-first"]) {
      const page = await request(stack.gatewayOrigin, path);
      assert.equal(page.status, 200);
      assert.doesNotMatch(page.text, metricMarkers);
    }
    assert.equal((await mutate(id, "withdraw", { confirm: "1" })).status, 303);
    assert.equal((await request(stack.gatewayOrigin, detailPath, { method: "HEAD" })).status, 404);
    const withdrawn = await request(stack.gatewayOrigin, detailPath);
    assert.equal(withdrawn.status, 404);
    assert.doesNotMatch(withdrawn.text, metricMarkers);
    assert.equal((await mutate(id, "archive", { confirm: "1" })).status, 303);
    return { privatePreview: true, samplesExcludedAfterPublishing: true, verifiedSnapshotPublished: true,
      summaryOnlySnapshotCompatible: true, normalizedCharts: true, changesVisibleAfterSnapshotReplacement: true,
      unexpectedFieldsRejected: true, snapshotScopedToProjectDetail: true, hiddenAfterWithdrawal: true };
  });

  const target = await operationsTarget("catalog-fixture", true);
  const other = await operationsTarget("catalog-other");
  await observe(target.web,"pass",-12_000);
  await observe(target.api,"pass",-12_000);
  await observe(target.devWeb,"pass",-12_000);
  await observe(target.alternateWeb,"pass",-12_000);
  await observe(other.web,"pass",-12_000);

  await check("C3", async () => {
    assert.equal((await hosting(first,"local",target,false)).status, 303);
    assert.doesNotMatch((await read("/projects/catalog-first")).text, /이 Lab에서 운영/);
    assert.equal((await hosting(first,"local",target,true)).status, 303);
    assert.match((await read("/projects/catalog-first")).text, /이 Lab에서 운영/);
    assert.doesNotMatch((await read("/projects/catalog-first")).text, /로컬 운영 상태/);
    assert.equal((await hosting(first,"local",target,true,[target.web,target.api])).status, 303);
    assert.equal(await badge(first), "healthy");
    const at = Date.now();
    assert.equal((await hosting(first,"local",target,true)).status, 303);
    const withdrawn = await read("/projects/catalog-first");
    assert.match(withdrawn.text, /이 Lab에서 운영/);
    assert.doesNotMatch(withdrawn.text, /로컬 운영 상태/);
    const revokeMs = Date.now()-at;
    assert.equal((await hosting(first,"unspecified",null,false)).status, 303);
    assert.doesNotMatch((await read("/projects/catalog-first")).text, /이 Lab에서 운영/);
    const external = await create("catalog-external", { ...draft("외부 프로젝트"), githubOrganization: "https://github.com/isolated-catalog-fixture" });
    assert.equal((await hosting(external,"external",null,true)).status, 303);
    assert.equal((await publish(external)).status, 303);
    const out = await read("/projects/catalog-external");
    assert.match(out.text, /외부 운영/);
    assert.match(out.text, /https:\/\/github.com\/isolated-catalog-fixture/);
    const done = await create("catalog-finished", { ...draft("완료한 오프라인 프로젝트"), progress:"complete" });
    assert.equal((await hosting(done,"none",null,true)).status, 303);
    assert.equal((await publish(done)).status, 303);
    assert.match((await read("/projects/catalog-finished")).text, /호스팅 없음/);
    return { revokeMs, publicModes: ["local","external","none","unspecified"] };
  });

  await check("C4", async () => {
    for (const scopes of [[target.devWeb],[other.web],[target.web,target.devWeb],[target.web,other.web],[target.web,target.alternateWeb]]) {
      assert.equal((await hosting(first,"local",target,true,scopes)).status, 400);
    }
    assert.equal((await hosting(first,"local",target,true,[target.web,target.api])).status, 303);
    const rejected = await stack.psql(`INSERT INTO content.catalog_checks
      SELECT id,ops_project_id,${uuid(other.prod)},${uuid(other.web.service)},${uuid(other.web.sourceId)},${uuid(other.web.binding)},NULL,NULL,'http.ready','web-ready'
      FROM content.catalog_links WHERE project_id=${uuid(first)} AND ended_at IS NULL;`, { allowFailure:true });
    assert.notEqual(rejected.code,0);
    assert.match(rejected.errors,/foreign key/);
    await observe(target.web,"fail");
    await observe(target.devWeb,"pass");
    assert.equal(await badge(first),"partial");
    assert.equal((await hosting(second,"local",target,false)).status,409,"unique live link");
    return { crossScopeHttpRejected:5, crossScopeForeignKeyRejected:true };
  });

  await check("C5", async () => {
    const expect = async state => assert.equal(await badge(first),state);
    await clearChecks(target.web,target.api);
    await expect("unknown");
    await observe(target.web,"pass",-20_000);
    await expect("partial");
    await observe(target.api,"pass",-20_000);
    await expect("healthy");
    await observe(target.web,"fail",-15_000);
    await observe(target.web,"pass",-18_000);
    await expect("partial");
    await clearChecks(target.web,target.api);
    await observe(target.web,"pass",-300_100);
    await observe(target.api,"pass",-300_100);
    await expect("stale");
    await observe(target.web,"collection-error",-10_000);
    await expect("unknown");
    await observe(target.api,"empty",-10_000);
    await expect("unknown");
    await observe(target.web,"pass",-9_000);
    await observe(target.api,"pass",-9_000);
    await lifecycle(target.docker,"container.unhealthy",-8_000);
    await expect("partial");
    await lifecycle(target.docker,"container.stopped",-7_000);
    await expect("partial");
    assert.equal((await hosting(first,"local",target,true,[target.web])).status,303);
    await expect("unknown");
    await sample(target.docker,"stopped",-6_000);
    await expect("stopped");
    await lifecycle(target.docker,"container.started",-5_000);
    await expect("unknown");
    await sample(target.docker,"running",-4_000);
    await expect("unknown");
    await observe(target.web,"pass",-2_000);
    await expect("healthy");
    const page = await read("/projects/catalog-first");
    assert.match(page.text,/로컬 운영 상태:.*정상/s);
    assert.doesNotMatch(page.text,/공개 HTTPS에서 정상|외부에서 접근 가능/);
    const replaced = { ...target.docker, instance: randomUUID() };
    await stack.psql(`INSERT INTO ops.instances (id,service_id,runtime_ref,first_seen_at,last_seen_at)
      VALUES (${uuid(replaced.instance)},${uuid(replaced.service)},${sqlText("fixture-desktop:docker:" + hash(replaced.instance))},now(),now());`);
    await sample(replaced,"running",-50);
    await expect("unknown");
    await delay(800);
    await observe(target.web,"pass",-100);
    await expect("healthy");
    const dockerFixture = stack.receiverConfig.handles.get("sandbox-docker");
    await stack.startReceiver();
    await waitHttp(stack.receiverOrigin+"/health/live",[200]);
    await mkdir(join(stack.directory,"queue"));
    const project = expectOk(await register(stack,profile("sandbox")),"development runtime target");
    const initialConfig = await writeCollectorConfig(stack);
    dockerFixture.binding = expectOk(await runCollector(initialConfig,"attest","sandbox-docker"),"actual Sandbox selector attested");
    expectOk(await register(stack,mutation("activate",project,{bindingId:dockerFixture.binding.bindingId})),"activate actual Sandbox");
    Object.assign(dockerFixture.source,{ ingestTokenFile:dockerFixture.ingestTokenFile, bindingId:dockerFixture.binding.bindingId,
      bindingGeneration:dockerFixture.binding.generation });
    await restartReceiverWithBindings(stack);
    const config = await writeCollectorConfig(stack);
    await stack.sandboxCompose(["restart","web"]);
    await waitHttp(stack.sandboxOrigin+"/health/live",[200]);
    assert.ok((await runCollector(config,"once","sandbox-docker")).acknowledged>0);
    assert.equal((await runCollector(config,"runtime","sandbox-docker")).state,"running");
    const forged = { bindingGeneration:dockerFixture.binding.generation,containerId:"a".repeat(64),state:"stopped",observedAt:iso(-1000) };
    assert.equal((await privateReceiver(stack,"runtime",dockerFixture.attestToken,forged)).status,401);
    assert.equal((await privateReceiver(stack,"runtime",dockerFixture.ingestToken,{...forged,bindingGeneration:99})).status,409);
    const unregistered = await privateReceiver(stack,"runtime",dockerFixture.ingestToken,forged);
    assert.equal(unregistered.status,409);
    assert.equal(unregistered.data.code,"RUNTIME_INSTANCE_NOT_REGISTERED");
    assert.equal(await scalar("SELECT count(*) FROM ops.instances WHERE runtime_ref='fixture-desktop:docker:"+"a".repeat(64)+"';"),"0");
    await dbDenied("lab_ops_receiver","SELECT ops.catalog_runtime_store('{}');");
    await stack.sandboxCompose(["stop","web"]);
    try {
      assert.equal((await runCollector(config,"runtime","sandbox-docker")).state,"stopped");
      assert.equal(await scalar(`SELECT state FROM content.catalog_runtime_samples WHERE binding_id=${uuid(dockerFixture.binding.bindingId)};`),"stopped");
      assert.equal(await badge(first),"healthy","a dev Sandbox stop cannot change another project's public status");
    } finally { await stack.sandboxCompose(["start","web"]); }
    await waitHttp(stack.sandboxOrigin+"/health/live",[200]);
    assert.equal((await runCollector(config,"runtime","sandbox-docker")).state,"running");
    return { states: ["unknown","partial","healthy","stale","stopped"], actualDockerRuntime:["running","stopped","running"], replacementRequiresNewProbe:true };
  });

  await check("C6", async () => {
    const current = await revision(second);
    const command = randomUUID();
    const one = { action:"save",revision:current,command,...draft("경합 A") };
    const two = { action:"save",revision:current,command:randomUUID(),...draft("경합 B") };
    const contenders = await Promise.all([post(pathFor(second),one),post(pathFor(second),two)]);
    assert.deepEqual(contenders.map(r=>r.status).sort(),[303,409]);
    const winning = contenders[0].status === 303 ? one : two;
    assert.equal((await post(pathFor(second),winning)).status,303);
    assert.equal(await scalar(`SELECT count(*) FROM content.catalog_commands WHERE command_id=${uuid(winning.command)};`),"1");
    assert.equal((await post(pathFor(second),{...winning,title:"바꾼 재시도"})).status,409);
    const previewRevision = await revision(second);
    const publishResponses = await Promise.all([post(pathFor(second),{action:"publish",confirm:"1",revision:previewRevision}),
      post(pathFor(second),{action:"publish",confirm:"1",revision:previewRevision})]);
    assert.deepEqual(publishResponses.map(r=>r.status).sort(),[303,409]);
    const nextBinding = randomUUID();
    await stack.psql(`BEGIN;
      SELECT id FROM ops.projects WHERE id=${uuid(target.id)} FOR UPDATE;
      UPDATE ops.source_bindings SET state='retired',retired_at=now() WHERE id=${uuid(target.web.binding)};
      INSERT INTO ops.source_bindings(id,source_id,generation,host_key,selector_ref,target_key,config_digest,state,verified_at,verified_digest,verified_by,activated_at)
      SELECT ${uuid(nextBinding)},source_id,2,host_key,selector_ref,target_key,config_digest,'active',now(),config_digest,host_key,now()
      FROM ops.source_bindings WHERE id=${uuid(target.web.binding)}; COMMIT;`);
    assert.equal(await badge(first),null,"approval tied to the old generation");
    const changed = await read("/projects/catalog-first");
    assert.match(changed.text,/이 Lab에서 운영/);
    assert.doesNotMatch(changed.text,/로컬 운영 상태/);
    const linkRevision = await revision(first);
    const archive = stack.psql(`SET application_name='catalog-race'; BEGIN; SELECT id FROM ops.projects WHERE id=${uuid(target.id)} FOR UPDATE;
      UPDATE ops.projects SET state='archived',archived_at=now() WHERE id=${uuid(target.id)}; SELECT pg_sleep(1); COMMIT;`);
    await waitSql(stack,"SELECT count(*) FROM pg_stat_activity WHERE application_name='catalog-race' AND wait_event='PgSleep';","1");
    assert.equal((await post(pathFor(first),{action:"hosting",revision:linkRevision,hosting:"local",target:target.id,showHosting:"1",showStatus:"1"},
      {checks:[[target.web.environment,nextBinding,"http.ready","web-ready"].join("/")]})).status,400);
    await archive;
    assert.doesNotMatch((await read("/projects/catalog-first")).text,/이 Lab에서 운영|로컬 운영 상태/);
    assert.equal((await mutate(second,"withdraw",{confirm:"1"})).status,303);
    assert.equal((await read("/projects/catalog-second")).status,404);
    return { saveRace:contenders.map(r=>r.status), publishRace:publishResponses.map(r=>r.status), retiredBindingBadgeRemoved:true, archivedBadgeRemoved:true };
  });

  await check("C7", async () => {
    for (const cookie of [null,publicCookie,"lab_catalog_owner_session="+"Q".repeat(43)]) {
      assert.equal((await editor(editPath,{cookie})).status,404);
      assert.equal((await post(editPath,{action:"create",slug:"unauthorized-catalog",...draft("차단 대상")},{cookie:cookie ?? "none=1"})).status,404);
    }
    assert.equal((await post(editPath,{action:"create",slug:"csrf-test",...draft("차단 대상"),csrf:"wrong"})).status,403);
    assert.equal((await post(editPath,{action:"create",slug:"origin-test",...draft("차단 대상")},{headers:{origin:stack.webOrigin}})).status,403);
    assert.equal((await editor(editPath,{headers:{forwarded:"host=fixture.invalid"}})).status,403);
    assert.equal((await read(editPath,{cookie:editorCookie})).status,404);
    const proxied = await request(stack.gatewayOrigin,editPath,{cookie:editorCookie,headers:{"x-forwarded-host":new URL(stack.editorOrigin).host}});
    assert.equal(proxied.status,404);
    const rejectedPost = await request(stack.gatewayOrigin,editPath,{method:"POST",cookie:editorCookie,body:new URLSearchParams("action=create")});
    assert.equal(rejectedPost.status,404);
    const publicDetail = await read("/projects/catalog-first", { cookie:publicCookie });
    assert.match(publicDetail.text,/관리 개요/,"existing owner session is available in the catalog document");
    if (process.env.LAB_CATALOG_WEB_TARGET === "runner") {
      const rendered = await request(stack.gatewayOrigin,"/projects/catalog-first");
      assert.equal(rendered.status,200);
      for (const extension of [".js",".css"]) {
        const asset = [...rendered.text.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(match => match[1])
          .find(path => path.endsWith(extension));
        assert.ok(asset,"catalog document references a " + extension + " asset");
        assert.equal((await request(stack.gatewayOrigin,asset)).status,200,"the public gateway serves " + extension);
      }
    }
    await dbDenied("lab_public","SELECT * FROM content.project_drafts;");
    await dbDenied("lab_public","SELECT * FROM content.catalog_links;");
    await dbDenied("lab_public","SELECT * FROM content.catalog_commands;");
    await dbDenied("lab_public","SELECT * FROM ops.events;");
    await dbDenied("lab_public","UPDATE content.projects SET is_public=false;");
    await dbDenied("lab_editor","UPDATE content.projects SET is_public=true;");
    await dbDenied("lab_catalog_editor","SELECT * FROM ops.events;");
    const canary = "PRIVATE_CATALOG_FIXTURE_DRAFT_B7D73";
    const hidden = await create("catalog-hidden",draft(canary));
    assert.match((await editor(pathFor(hidden)+"?view=preview")).text,new RegExp(canary));
    for (const [path,headers] of [["/",{}],["/projects",{}],["/projects",{rsc:"1"}],["/projects/catalog-hidden",{}]]) {
      const out = await read(path,{headers});
      assert.doesNotMatch(out.text,new RegExp(canary));
      assert.ok(!out.text.includes(target.web.binding) && !out.text.includes(target.docker.runtimeRef));
    }
    const logs = await stack.compose(["logs","web","catalog-gateway"]);
    assert.doesNotMatch(logs.output,new RegExp(canary));
    return { proxy404:true, rawDataGrantDenials:7, canaryPublicHits:0 };
  });

  await check("C8", async () => {
    assert.equal((await read("/catalog-render/projects")).status,404,"internal renderer alias is not public");
    assert.equal((await read("/catalog-render?group=projects")).status,404,"internal route is not a public alias");
    const seedDigest = await scalar("DELETE FROM content.catalog_seed RETURNING digest;");
    assert.match(seedDigest,/^[a-f0-9]{64}$/);
    try {
      assert.equal((await read("/health/ready")).status,503);
      assert.equal((await read("/projects/catalog-external")).status,503,"an unseeded catalog is unavailable");
    } finally {
      await stack.psql(`INSERT INTO content.catalog_seed VALUES (true,${sqlText(seedDigest)});`);
    }
    const blocked = stack.psql(`SET application_name='catalog-fault-hold'; BEGIN;
      LOCK TABLE content.projects IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(4); ROLLBACK;`);
    try {
      await waitSql(stack,"SELECT count(*) FROM pg_stat_activity WHERE application_name='catalog-fault-hold' AND wait_event='PgSleep';","1");
      const inFlight = read("/projects/catalog-external");
      await stack.psql(`DO $$ DECLARE victim int; BEGIN
        FOR attempt IN 1..300 LOOP
          PERFORM pg_stat_clear_snapshot();
          SELECT pid INTO victim FROM pg_stat_activity WHERE datname=current_database() AND usename='lab_public'
            AND application_name='lab-web-readiness' AND wait_event_type='Lock' AND query LIKE '%FROM published.catalog_projects%';
          IF victim IS NOT NULL THEN
            IF NOT pg_terminate_backend(victim) THEN RAISE EXCEPTION 'Could not terminate fixture reader'; END IF;
            RETURN;
          END IF;
          PERFORM pg_sleep(0.01);
        END LOOP;
        RAISE EXCEPTION 'Did not observe the fixture catalog read waiting for its lock';
      END $$;`);
      const interrupted = await inFlight;
      assert.equal(interrupted.status,503,"DB session interrupted while retrieving the actual catalog");
      assert.equal(interrupted.headers.get("retry-after"),"15");
      assert.match(interrupted.headers.get("cache-control"),/no-store/);
      assert.doesNotMatch(interrupted.text,/외부 프로젝트의 공개 소개|terminating connection|pg_terminate_backend/);
    } finally { await blocked; }
    await stack.psql("REVOKE EXECUTE ON FUNCTION published.catalog_badges(uuid[]) FROM lab_public;");
    try {
      const out = await read("/projects/catalog-external");
      assert.equal(out.status,200);
      assert.match(out.text,/외부 프로젝트/);
      assert.doesNotMatch(out.text,/외부 운영/);
    } finally {
      await stack.psql("GRANT EXECUTE ON FUNCTION published.catalog_badges(uuid[]) TO lab_public;");
    }
    assert.equal((await mutate(labLegacyId,"withdraw",{confirm:"1"})).status,303);
    assert.equal((await read("/projects/home-lab")).status,404);
    const related = source.notes.find(note=>note.projectId==="lab");
    assert.equal((await read("/blog/"+related.slug)).status,404);
    await stack.compose(["stop","db"]);
    let failedReadMs;
    try {
      const at = Date.now();
      assert.equal((await read("/projects/catalog-external")).status,503);
      const head = await read("/projects/catalog-external",{method:"HEAD"});
      assert.equal(head.status,503);
      assert.equal(head.text,"");
      failedReadMs=Date.now()-at;
      const flight = await read("/blog?_rsc=",{headers:{rsc:"1"}});
      assert.equal(flight.status,503,`valid RSC request (${flight.headers.get("location") ?? "no redirect"})`);
      assert.equal((await request(stack.gatewayOrigin,"/projects")).status,503);
      const home = await read("/");
      assert.equal(home.status,200);
      assert.match(home.text,/강주현/);
      assert.match(home.text,/프로젝트를 잠시 볼 수 없습니다/);
      assert.doesNotMatch(home.text,/data-project="home-lab"/);
      assert.equal((await read("/health/ready")).status,503);
      assert.equal((await request(stack.sandboxOrigin,"/health/live")).status,200);
    } finally { await stack.compose(["start","db"]); }
    await waitHttp(stack.webOrigin+"/health/ready",[200]);
    assert.equal((await read("/projects/home-lab")).status,404);
    assert.equal((await read("/blog/"+related.slug)).status,404);
    assert.equal((await read("/admin/logs",{cookie:publicCookie})).status,200);
    assert.equal((await read("/admin",{cookie:publicCookie})).status,200);
    await stack.compose(["restart","web"]);
    await waitHttp(stack.webOrigin+"/health/ready",[200]);
    assert.equal((await read("/projects/home-lab")).status,404,"compatible image restart does not resurrect Git content");
    await stack.exerciseCatalogReadToggle();
    assert.equal((await read("/projects/home-lab")).status,404,"the cutover guard rejects a Git read fallback");
    const dbId = (await stack.compose(["ps","-q","db"])).output;
    assert.match(dbId,/^[a-f0-9]{12,64}$/);
    await docker(["exec","-u","postgres",dbId,"sh","-ceu",
      "umask 077; pg_dump -Fc -d lab -f /tmp/catalog-recovery.dump; createdb -T template0 catalog_recovery; " +
      "pg_restore --exit-on-error --single-transaction -d catalog_recovery /tmp/catalog-recovery.dump"], { timeout:30_000, sensitive:true });
    const clone = await docker(["exec","-i","-u","postgres",dbId,"psql","-XAtq","-d","catalog_recovery","-v","ON_ERROR_STOP=1"], {
      input:`SET ROLE lab_public;
      SELECT ready FROM published.catalog_ready;
      SELECT count(*) FROM published.catalog_projects WHERE slug='home-lab';
      SELECT count(*) FROM published.catalog_notes WHERE body->>'slug'=${sqlText(related.slug)};
      RESET ROLE;
      SELECT count(*) FROM content.catalog_commands WHERE project_id=${uuid(labLegacyId)} AND action='withdraw';`,
    });
    assert.equal(clone.output,"t\n0\n0\n1","the restored snapshot keeps both the withdrawal and its audit");
    await docker(["exec","-u","postgres",dbId,"rm","-f","/tmp/catalog-recovery.dump"]);
    assert.equal((await publish(labLegacyId)).status,303);
    return { home200:true, dependencyGetHeadRsc503:true, inFlightSessionTerminated503:true,
      restoredWithdrawn404:true, cutoverFallbackPrevented:true, logicalRestorePreservedWithdrawal:true, failedReadMs };
  });

  await check("C9", async () => {
    await stack.psql("UPDATE content.projects SET catalog_archived=true WHERE NOT is_public AND slug IN ('catalog-second','catalog-hidden');");
    const fill = `DO $$ DECLARE key uuid; i int; rows int; actor uuid := gen_random_uuid(); data jsonb; BEGIN
      SELECT count(*) INTO rows FROM content.projects WHERE NOT catalog_archived;
      FOR i IN 1..(100-rows) LOOP
        data := jsonb_build_object('title','Synthetic catalog cap '||i,'summary','Capacity fixture','kind','personal','progress','complete',
          'art','host','updatedAt','2026-11-10','tags','[]'::jsonb,'sections','[]'::jsonb);
        SELECT (content.catalog_edit(actor,gen_random_uuid(),'create',NULL,NULL,'catalog-cap-'||i,data)->>'id')::uuid INTO STRICT key;
        PERFORM content.catalog_edit(actor,gen_random_uuid(),'publish',key,1,NULL,NULL);
      END LOOP; END $$;`;
    await stack.psql(fill);
    const at = Date.now();
    const response = await read("/projects");
    const maxListMs = Date.now()-at;
    assert.equal(response.status,200);
    const count = [...response.text.matchAll(/data-project="([^"]+)"/g)].length;
    const rows = Number(await scalar("SELECT count(*) FROM published.catalog_projects;"));
    assert.equal(rows,100);
    assert.equal(count,rows);
    assert.equal(Number(await scalar("SELECT count(*) FROM content.projects WHERE NOT catalog_archived;")),100);
    assert.match(response.headers.get("cache-control"),/no-store/);
    assert.ok(maxListMs<6000, "bounded public list response");
    const plan = await scalar(`SET ROLE lab_public; EXPLAIN (ANALYZE,FORMAT JSON)
      SELECT id,body FROM published.catalog_projects ORDER BY first_published_at DESC,seed_order NULLS LAST,id LIMIT 100;`);
    const catalogSqlMs = JSON.parse(plan)[0]["Execution Time"];
    await stack.psql(`UPDATE content.projects SET is_public=false,publication_revision=NULL,catalog_archived=true WHERE slug LIKE 'catalog-cap-%';`);
    return { capacity:100, publishedRows:rows, maxListMs, catalogSqlMs, browser:"separate verification" };
  });
  assert.deepEqual(await productionFingerprint(),productionBefore);
  await check("M1", async () => {
    const sharp = createRequire(join(root,"web/package.json"))("sharp");
    const project = await create("catalog-photos",draft("사진 인수 시험"));
    const otherProject = await create("catalog-photos-other",draft("별도 사진 프로젝트"));
    const uploadPath = pathFor(project)+"/media";
    const detailPath = "/projects/catalog-photos";
    const bytes = color => sharp({ create:{ width:48,height:32,channels:3,background:color } }).png().toBuffer();
    async function upload(id, alt, input, { cookie=editorCookie, token=csrf, origin=stack.editorOrigin }={}) {
      const body = new FormData();
      body.set("csrf",token);
      body.set("alt",alt);
      body.set("photo",new Blob([input],{ type:"image/png" }),"fixture.png");
      return editor(pathFor(id)+"/media",{ method:"POST",body,cookie,headers:{ origin } });
    }
    async function add(id, alt, color) {
      const response = await upload(id,alt,await bytes(color));
      assert.equal(response.status,303,response.text.slice(0,350));
      assert.match(response.headers.get("location"),/result=uploaded/);
      return scalar(`SELECT id FROM content.catalog_assets WHERE project_id=${uuid(id)} AND alt=${sqlText(alt)} AND ready;`);
    }
    const publicUrl = id => "/project-media/"+id;
    const privateUrl = id => uploadPath+"/"+id;
    const candidate = await bytes("#abc123");
    assert.equal((await upload(project,"미등록",candidate,{ cookie:null })).status,404);
    assert.equal((await upload(project,"미등록",candidate,{ token:"invalid" })).status,403);
    assert.equal((await upload(project,"미등록",candidate,{ origin:stack.webOrigin })).status,403);
    assert.equal((await upload(project,"가짜 파일",Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).status,415);
    const cover = await add(project,"대표 사진 설명","#34476c");
    const gallery1 = await add(project,"갤러리 첫 번째","#31795c");
    const gallery2 = await add(project,"갤러리 두 번째","#994c65");
    const foreign = await add(otherProject,"다른 프로젝트 사진","#2f4a8a");
    assert.equal((await editor(uploadPath+"/"+foreign)).status,404);
    assert.equal((await editor(privateUrl(cover),{cookie:null})).status,404);
    assert.equal((await read(publicUrl(cover))).status,404);
    assert.equal((await request(stack.gatewayOrigin,publicUrl(cover),{cookie:editorCookie})).status,404);
    assert.equal((await request(stack.gatewayOrigin,publicUrl(cover),{method:"POST"})).status,405);
    assert.equal((await mutate(project,"media",{cover:foreign})).status,400);
    assert.equal((await mutate(project,"media",{cover,gallery1:cover})).status,400);
    assert.equal((await mutate(project,"media",{cover,gallery1,gallery2})).status,303);
    const preview = await editor(pathFor(project)+"?view=preview");
    assert.equal(preview.status,200);
    assert.ok(preview.text.includes(privateUrl(cover)));
    assert.ok(preview.text.indexOf(privateUrl(gallery1)) >= 0 && preview.text.indexOf(privateUrl(gallery1)) < preview.text.indexOf(privateUrl(gallery2)));
    const ownerHead = await editor(privateUrl(cover),{method:"HEAD"});
    assert.equal(ownerHead.status,200);
    assert.equal(ownerHead.headers.get("content-type"),"image/webp");
    assert.equal(ownerHead.text,"");
    assert.equal((await publish(project)).status,303);
    const home = await read("/");
    const list = await read("/projects");
    const detail = await read(detailPath);
    assert.ok(homeProjects(home.text).featured.includes("catalog-photos"), "the newest project takes the open home card");
    assert.ok(home.text.includes(publicUrl(cover)) && list.text.includes(publicUrl(cover)));
    assert.equal(detail.status,200);
    assert.ok(detail.text.indexOf(publicUrl(gallery1)) >= 0 && detail.text.indexOf(publicUrl(gallery1)) < detail.text.indexOf(publicUrl(gallery2)));
    assert.ok(detail.text.includes("갤러리 첫 번째"));
    const publicPhoto = await fetch(stack.gatewayOrigin+publicUrl(cover),{signal:AbortSignal.timeout(15_000)});
    assert.equal(publicPhoto.status,200);
    assert.equal(publicPhoto.headers.get("content-type"),"image/webp");
    assert.match(publicPhoto.headers.get("cache-control"),/no-store/);
    assert.equal((await sharp(Buffer.from(await publicPhoto.arrayBuffer())).metadata()).format,"webp");
    assert.equal((await request(stack.gatewayOrigin,publicUrl(cover),{method:"HEAD"})).status,200);
    await dbDenied("lab_public","SELECT * FROM content.catalog_assets;");
    await stack.compose(["up","-d","--no-build","--no-deps","--force-recreate","web"]);
    await waitHttp(stack.webOrigin+"/health/ready",[200]);
    assert.equal((await read(publicUrl(cover))).status,200);
    assert.equal((await mutate(project,"media",{cover:gallery1})).status,303);
    assert.equal((await read(publicUrl(cover))).status,200,"unpublished changes preserve previous photos");
    assert.equal((await publish(project)).status,303);
    assert.equal((await read(publicUrl(cover))).status,404);
    assert.equal((await read(publicUrl(gallery2))).status,404);
    assert.equal((await read(publicUrl(gallery1))).status,200);
    assert.equal((await mutate(project,"withdraw",{confirm:"1"})).status,303);
    assert.equal((await read(publicUrl(gallery1))).status,404);
    assert.equal((await publish(project)).status,303);
    assert.equal((await read(publicUrl(gallery1))).status,200);
    assert.equal((await mutate(project,"archive",{confirm:"1"})).status,303);
    assert.equal((await read(publicUrl(gallery1))).status,404);
    assert.equal((await read(detailPath)).status,404);
    const archivePath = editPath+"/archive";
    assert.equal((await editor(archivePath,{cookie:null})).status,404);
    assert.equal((await editor(archivePath+"?page=0")).status,400);
    const active = await editor(editPath);
    const archived = await editor(archivePath);
    assert.ok(active.text.includes(archivePath));
    assert.ok(!active.text.includes(pathFor(project)) && archived.text.includes(pathFor(project)));
    assert.equal((await editor(pathFor(project)+"?view=preview")).status,404);
    const archivedItem = await editor(pathFor(project));
    assert.match(archivedItem.text,/초안으로 복원/);
    const restoration = { action:"restore",revision:field(archivedItem.text,"revision"),command:field(archivedItem.text,"command") };
    assert.equal((await post(pathFor(project),restoration,{cookie:"none=1"})).status,404);
    assert.equal((await post(pathFor(project),{...restoration,csrf:"invalid"})).status,403);
    assert.equal((await post(pathFor(project),{...restoration,revision:"1"})).status,409);
    assert.equal((await post(pathFor(project),restoration)).status,303);
    assert.equal((await post(pathFor(project),restoration)).status,303);
    assert.equal(await scalar(`SELECT count(*) FROM content.catalog_commands WHERE project_id=${uuid(project)} AND action='restore';`),"1");
    assert.ok(!(await editor(archivePath)).text.includes(pathFor(project)));
    assert.ok((await editor(editPath)).text.includes(pathFor(project)));
    assert.equal((await read(detailPath)).status,404,"restoration leaves the project private");
    const restored = await editor(pathFor(project));
    assert.ok(restored.text.includes(`class="button primary" href="${pathFor(project)}?view=preview">발행 미리보기`));
    const restoredPreview = await editor(pathFor(project)+"?view=preview");
    assert.ok(restoredPreview.text.includes(privateUrl(gallery1)));
    assert.match(restoredPreview.text,/href="#catalog-publish"/);
    assert.equal((await publish(project)).status,303);
    assert.equal((await read(detailPath)).status,200);
    assert.equal((await read(publicUrl(gallery1))).status,200);
    assert.equal((await mutate(project,"archive",{confirm:"1"})).status,303);
    assert.equal((await mutate(otherProject,"archive",{confirm:"1"})).status,303);
    return { permissions:"owner only",crossProject:"blocked",webp:"validated",cover:true,galleryOrder:true,
      publication:"snapshot",withdrawal:"404",gateway:true,persistsAfterRecreate:true,archiveRestore:"private draft then republish" };
  });

  await check("N1", () => checkContent({ editor, read, post, editPath, healthUrl: "http://127.0.0.1:3000/health/live",
    gateway: path => request(stack.gatewayOrigin, path, { cookie: editorCookie }) }));
  await check("N2", () => checkInsight({ editor, read, post, editPath, healthUrl: "http://127.0.0.1:3000/health/live",
    gateway: (path, options) => request(stack.gatewayOrigin, path, { cookie: editorCookie, ...options }) }));

  if (fixturePassword) {
    await observe(other.web,"pass");
    assert.equal((await hosting(first,"local",other,true,[other.web])).status,303);
    assert.equal(await badge(first),"healthy");
    await writeReport();
    console.log(JSON.stringify({ editor:stack.editorOrigin, web:stack.webOrigin, username:stack.ownerUsername,
      lab:stack.lab, candidate:pathFor(first), expiresAt:new Date(Date.now()+45*60_000).toISOString() }));
    await delay(45*60_000);
  }
} catch (error) {
  console.error(String(error.message));
  process.exitCode = 1;
} finally {
  if (!fixturePassword || process.exitCode) await writeReport();
  if (stack) await stack.cleanup();
  assert.deepEqual(await productionFingerprint(),productionBefore);
  console.log("Acceptance:",Object.values(results).filter(result=>result.status==="pass").length+"/13; production fingerprint unchanged");
}
