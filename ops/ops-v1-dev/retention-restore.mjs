import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { createInterface } from "node:readline";
import { batch, expectError, expectOk, hash, ingestCommand, iso, mutation, probeEvent, profile, sourceIdentity } from "./fixtures.mjs";
import { docker, root, sqlText } from "./stack.mjs";

const runId = `lab-ops-v1-restore-${randomBytes(6).toString("hex")}`;
const roles = ["reader", "registrar", "receiver", "retention"];
const login = role => `lab_ops_${role}_dev`;
const day = 86_400_000;
const dumpPath = "/tmp/ops-v1-fixture.dump";
const legacyMarker = "OPS_V1_LEGACY_SNAPSHOT_ONLY";
const psqlArgs = ["psql", "-XAtq", "-w", "-d", "lab", "-v", "ON_ERROR_STOP=1"];
const report = { runId, startedAt: new Date().toISOString(), durationMs: {}, checks: {} };
const stacks = [];

function isWithin(parent, child) {
  const path = relative(parent, child);
  return path.split(sep)[0] !== ".." && !isAbsolute(path);
}

async function timed(name, work) {
  const start = performance.now();
  const result = await work();
  report.durationMs[name] = Math.round(performance.now() - start);
  return result;
}

const read = file => readFile(join(root, file), "utf8").then(sql => sql.replaceAll("\r\n", "\n"));
const secretFile = (directory, name, value) => writeFile(join(directory, name), value, { mode: 0o600, flag: "wx" });

async function prepare(directory) {
  const tools = join(directory, "db-tools");
  await mkdir(join(tools, "migrations"), { recursive: true });
  for (const file of ["apply.sh", "roles.sql", "metadata.sql", "migration-start.sql", "migration-end.sql", "migrations/001_content.sql"]) {
    await writeFile(join(tools, file), await read("ops/db/" + file));
  }
  const override = join(directory, "db.override.yaml");
  await writeFile(override, `services:
  db:
    restart: "no"
    pull_policy: never
    volumes:
      - type: bind
        source: \${OPS_RESTORE_SECRETS:?Fixture directory required}
        target: /run/retention-secrets
        read_only: true
        bind:
          create_host_path: false
networks:
  default:
    internal: true
`);
  const envFile = join(directory, "empty.env");
  await writeFile(envFile, "");
  return { tools, override, envFile };
}

async function provision(directory, files, side) {
  const project = runId + "-" + side;
  const secrets = join(directory, side);
  await mkdir(secrets);
  const passwords = Object.fromEntries(
    ["admin-password", "public-password", "editor-password", ...roles.map(login)].map(name => [name, randomBytes(24).toString("hex")]),
  );
  for (const [name, password] of Object.entries(passwords)) await secretFile(secrets, name, password);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(COMPOSE_|LAB_DB_)/i.test(key)));
  Object.assign(env, { LAB_DB_TOOLS_DIR: files.tools, LAB_DB_SECRET_DIR: secrets, OPS_RESTORE_SECRETS: secrets });
  const compose = args => docker([
    "compose", "--env-file", files.envFile, "-p", project, "-f", "compose.db.yaml", "-f", files.override, ...args,
  ], { env });
  assert.deepEqual(await projectResources(project), ["", "", ""], "fixture Compose name must be unused");
  stacks.push({ project, compose });
  await compose(["up", "-d", "--no-build", "--pull", "never", "--wait", "db"]);
  const id = (await compose(["ps", "-q", "db"])).output;
  assert.match(id, /^[a-f0-9]{12,64}$/);
  const inspect = async (kind, format, name) => (await docker([kind, "inspect", "--format", format, name])).output;
  const [volume, network, ports, image, label] = (await inspect("container",
    '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql"}}{{.Name}}{{end}}{{end}}|{{range $name, $_ := .NetworkSettings.Networks}}{{$name}}{{end}}|{{json .HostConfig.PortBindings}}|{{.Image}}|{{index .Config.Labels "com.docker.compose.project"}}', id)).split("|");
  assert.equal(label, project);
  assert.equal(volume, project + "_pgdata");
  assert.equal(network, project + "_default");
  assert.ok(["{}", "null"].includes(ports), "fixture DB exposes no host port");
  assert.equal(await inspect("volume", '{{index .Labels "com.docker.compose.project"}}', volume), project);
  assert.equal(await inspect("network", '{{.Internal}}|{{index .Labels "com.docker.compose.project"}}', network), `true|${project}`);
  const exec = (args, opts = {}) => docker(["exec", "-i", "-u", "postgres", id, ...args], opts);
  const psql = (input, opts = {}) => exec([...psqlArgs, "-U", "postgres"], { input, ...opts });
  const auth = (role, input) => {
    const username = role === "public" || role === "editor" ? "lab_" + role : login(role);
    const filename = role === "public" || role === "editor" ? role + "-password" : username;
    return exec(["sh", "-ec", 'export PGPASSWORD="$(cat "/run/retention-secrets/$1")"; shift; exec "$@"',
      "sh", filename, ...psqlArgs, "-h", "127.0.0.1", "-U", username], { input });
  };
  return { id, image, volume, network, exec, psql, auth, passwords };
}

async function projectResources(project) {
  const filter = ["--filter", `label=com.docker.compose.project=${project}`];
  return Promise.all([
    docker(["ps", "-aq", ...filter]), docker(["volume", "ls", "-q", ...filter]), docker(["network", "ls", "-q", ...filter]),
  ]).then(values => values.map(value => value.output));
}

async function existingLabState() {
  const rows = await Promise.all(["lab-prod", "lab-dev"].map(async project => {
    const resources = await projectResources(project);
    const ids = resources[0].split(/\r?\n/).filter(Boolean);
    const state = ids.length ? (await docker(["inspect", "--format",
      "{{.Id}}|{{.Image}}|{{.State.Status}}|{{.State.StartedAt}}", ...ids])).output.split(/\r?\n/).sort() : [];
    return { project, state, volumes: resources[1], networks: resources[2] };
  }));
  return rows;
}

async function migrateSource(db) {
  await db.exec(["sh", "/opt/lab-db/apply.sh"], { sensitive: true });
  const migration = await read("ops/db/operations/002_operations.sql");
  await db.psql(`\\set migration_version '002_operations'
\\set migration_sha '${hash(migration)}'
${await read("ops/db/migration-start.sql")}
${migration}
${await read("ops/db/migration-end.sql")}
`);
  await createLogins(db);
}

async function assertEmptyTarget(db) {
  const { output } = await db.psql("SELECT count(*) FROM pg_namespace WHERE nspname IN ('content','published','ops','lab_meta');");
  assert.equal(output, "0", "restore target must be empty");
}

async function createLogins(db) {
  await db.psql(roles.map(role => `CREATE ROLE ${login(role)} LOGIN PASSWORD ${sqlText(db.passwords[login(role)])};
GRANT lab_ops_${role} TO ${login(role)};
GRANT CONNECT ON DATABASE lab TO ${login(role)};
ALTER ROLE ${login(role)} SET statement_timeout='5s';`).join("\n"), { sensitive: true });
}

async function command(db, role, fn, input, type = "jsonb") {
  const value = type === "jsonb" ? JSON.stringify(input) : input;
  const { output } = await db.auth(role, `SELECT ops.${fn}(${sqlText(value)}::${type});`);
  return JSON.parse(output);
}

const register = (db, value) => command(db, "registrar", "registration_command", value);
const receive = (db, value) => command(db, "receiver", "receiver_command", value);
const expire = (db, project) => command(db, "retention", "expire_project", project.projectId, "uuid");
const send = (db, scope, events = [], options) => receive(db, ingestCommand(scope.identity, scope.binding,
  batch(scope.binding.generation, events, options)));
const dockerCoverage = { fields: { coverage: "best_effort" } };

async function activeScope(db, key, sourceKind = "probe") {
  const project = expectOk(await register(db, profile(key)), "register");
  const identity = sourceIdentity(key, sourceKind, { sourceKind });
  const binding = expectOk(await receive(db, identity), "attest");
  const active = expectOk(await register(db, mutation("activate", project, { bindingId: binding.bindingId })), "activate");
  return { project: active, identity, binding };
}

async function retentionFixture(db) {
  const lab = await activeScope(db, "lab");
  const sandbox = await activeScope(db, "sandbox", "docker");
  const dockerEvent = {
    occurrenceKey: "docker:archived", eventKind: "docker.lifecycle", eventCode: "container.exited",
    occurredAt: iso(-3000), observedAt: iso(-2000),
    payload: { instanceRef: "fixture-desktop:docker:" + "1".repeat(64), exitCode: 255 },
  };
  expectOk(await send(db, sandbox, [dockerEvent], dockerCoverage), "sandbox event");
  expectOk(await register(db, mutation("archive", sandbox.project)), "sandbox archive");
  expectError(await send(db, sandbox, [], dockerCoverage), "BINDING_INACTIVE");

  const expired = probeEvent({ key: "expired", offset: -14 * day - 3_600_000 });
  const kept = probeEvent({ key: "kept", offset: -14 * day + 3_600_000 });
  const bounds = {
    windowFrom: iso(-15 * day), windowTo: iso(-13 * day),
  };
  const body = batch(lab.binding.generation, [probeEvent({ key: "expired" }), kept], {
    fields: { windowFrom: bounds.windowFrom },
  });
  const replay = ingestCommand(lab.identity, lab.binding, body);
  const mixed = expectOk(await receive(db, replay), "retention seeds");
  const stale = expectOk(await send(db, lab), "old empty receipt");
  const fresh = expectOk(await send(db, lab), "young empty receipt");
  await db.psql(`
    UPDATE ops.events SET occurred_at=${sqlText(expired.occurredAt)}, event_at=${sqlText(expired.occurredAt)}
      WHERE occurrence_key='probe:expired' AND batch_id=${sqlText(mixed.batchId)};
    UPDATE ops.ingest_batches SET received_at=now()-interval '16 days 1 hour'
      WHERE id IN (${sqlText(mixed.batchId)},${sqlText(stale.batchId)});
    UPDATE ops.ingest_batches SET received_at=now()-interval '15 days 23 hours' WHERE id=${sqlText(fresh.batchId)};
  `);
  const sweep = expectOk(await expire(db, lab.project), "retention");
  assert.deepEqual(sweep, { ok: true, projectId: lab.project.projectId, eventsDeleted: 1, batchesDeleted: 1, retentionEpoch: 1 });
  assert.deepEqual(await expire(db, lab.project), { ...sweep, eventsDeleted: 0, batchesDeleted: 0 });
  expectError(await send(db, lab, [expired], { fields: bounds }), "EVENT_EXPIRED");
  expectError(await send(db, lab, [], { offset: -25 * 3_600_000 }), "BATCH_EXPIRED");
  const { output } = await db.psql(`SELECT
    (SELECT string_agg(occurrence_key,',' ORDER BY occurrence_key) FROM ops.events),
    (SELECT count(*) FROM ops.ingest_batches WHERE id IN (${sqlText(mixed.batchId)},${sqlText(fresh.batchId)})),
    (SELECT retention_epoch FROM ops.projects WHERE key='sandbox');`);
  assert.equal(output, "docker:archived,probe:kept|2|0");
  // Age simulation changes receivedAt, so compare the current stored receipt across restore.
  const historicalReceipt = expectOk(await receive(db, replay), "retained historical receipt");
  assert.deepEqual(historicalReceipt, { ...mixed, receivedAt: historicalReceipt.receivedAt });
  assert.notEqual(historicalReceipt.receivedAt, mixed.receivedAt);
  return { lab, sandbox, sweep, replay, historicalReceipt };
}

const fingerprintTables = {
  ops: ["projects", "environments", "services", "sources", "source_bindings", "instances", "ingest_batches", "events", "registration_changes"],
  content: ["projects", "posts", "drafts", "publications"],
  lab_meta: ["schema_migrations"],
};
const fingerprintSql = "SET LOCAL TIME ZONE 'UTC';\n" + Object.entries(fingerprintTables).flatMap(([schema, tables]) =>
  tables.map(table => `SELECT '${schema}.${table}', count(*),
    encode(sha256(convert_to(coalesce(string_agg(to_jsonb(t)::text, E'\\n' ORDER BY to_jsonb(t)::text COLLATE "C"), ''), 'UTF8')), 'hex')
    FROM ${schema}.${table} t;`)).join("\n");

async function fingerprint(db, snapshot) {
  const { output } = await db.psql(`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
${snapshot ? `SET TRANSACTION SNAPSHOT ${sqlText(snapshot)};` : ""}
${fingerprintSql}
COMMIT;`);
  const rows = output.split(/\r?\n/);
  assert.equal(rows.length, 14);
  return { sha256: hash(rows.join("\n")), counts: Object.fromEntries(rows.map(row => {
    const [table, count, digest] = row.split("|");
    assert.match(digest, /^[a-f0-9]{64}$/);
    return [table, Number(count)];
  })) };
}

async function withSnapshot(db, work) {
  const child = spawn("docker", ["--context", "desktop-linux", "exec", "-i", "-u", "postgres",
    db.id, ...psqlArgs, "-U", "postgres"], { cwd: root, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  const lines = createInterface({ input: child.stdout });
  const closed = new Promise(resolve => {
    child.once("error", () => resolve(null));
    child.once("close", resolve);
  });
  child.stdin.on("error", () => {});
  const timer = setTimeout(() => child.kill(), 90_000);
  try {
    const ready = Promise.race([new Promise(resolve => lines.once("line", resolve)), closed]);
    child.stdin.write("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSELECT pg_export_snapshot();\n");
    const snapshot = await ready;
    assert.match(snapshot ?? "", /^[0-9A-F]+-[0-9A-F]+-[0-9]+$/i, "snapshot exporter started");
    const result = await work(snapshot);
    child.stdin.end("COMMIT;\n");
    assert.equal(await closed, 0, "snapshot exporter exited cleanly");
    return result;
  } finally {
    lines.close();
    child.stdin.destroy();
    if (child.exitCode === null) child.kill();
    await closed;
    clearTimeout(timer);
  }
}

async function backup(source, target, snapshot, hostFile) {
  await source.exec(["sh", "-ec", 'umask 077; exec "$@"', "sh", "pg_dump",
    "-w", "-U", "postgres", "-d", "lab", "-Fc", "--snapshot", snapshot, "-f", dumpPath]);
  await docker(["cp", `${source.id}:${dumpPath}`, hostFile]);
  await docker(["cp", hostFile, `${target.id}:${dumpPath}`]);
  await docker(["exec", "-u", "root", target.id, "sh", "-ec", 'chown postgres:postgres "$1"; chmod 600 "$1"', "sh", dumpPath]);
  const contents = await readFile(hostFile);
  assert.equal(contents.subarray(0, 5).toString(), "PGDMP");
  const sha256 = hash(contents);
  for (const db of [source, target]) {
    assert.equal((await db.exec(["sha256sum", dumpPath])).output.split(" ")[0], sha256, "archive transfer hash");
  }
  return { sha256, bytes: contents.length };
}

async function checkArchive(source) {
  await source.exec(["sh", "-ec", `
    umask 077
    export LC_ALL=C
    pg_restore --file=/tmp/ops-v1-archive-inspection.sql "$1"
    absent() {
      if grep "$@" /tmp/ops-v1-archive-inspection.sql; then exit 12; else test "$?" -eq 1; fi
    }
    for file in /run/retention-secrets/*; do
      absent -qFf "$file"
    done
    absent -qE 'SCRAM-SHA-256[$]|md5[0-9a-f]{32}|^(CREATE|ALTER) ROLE |${legacyMarker}'
    rm /tmp/ops-v1-archive-inspection.sql
  `, "sh", dumpPath], { sensitive: true });
}

function restoreDump(target, options) {
  return target.exec(["pg_restore", "-w", "-U", "postgres", "-d", "lab",
    "--exit-on-error", "--single-transaction", dumpPath], options);
}

async function assertRoleBoundaries(db) {
  for (const [role, fn] of Object.entries({
    reader: null, registrar: "registration_command(jsonb)", receiver: "receiver_command(jsonb)", retention: "expire_project(uuid)",
  })) {
    const allFns = ["registration_command(jsonb)", "receiver_command(jsonb)", "expire_project(uuid)"];
    const flags = allFns.map(item => `has_function_privilege('ops.${item}', 'EXECUTE')`).join(",");
    const { output } = await db.auth(role, `SELECT current_user, has_column_privilege('ops.events','event_at','SELECT'),
      has_column_privilege('ops.events','fact_digest','SELECT'), has_column_privilege('ops.ingest_batches','request_digest','SELECT'),
      has_table_privilege('ops.events','INSERT,UPDATE,DELETE'), has_schema_privilege('content','USAGE'), ${flags};`);
    assert.equal(output, [login(role), role === "reader" ? "t" : "f", "f", "f", "f", "f",
      ...allFns.map(item => item === fn ? "t" : "f")].join("|"), "role boundaries: " + role);
  }
  for (const role of ["public", "editor"]) {
    await db.auth(role, await read(`ops/db/tests/${role}.sql`));
    assert.equal((await db.auth(role, "SELECT has_schema_privilege('ops','USAGE');")).output, "f");
  }
  const { output } = await db.psql(`SELECT
    (SELECT count(*) FROM pg_roles WHERE rolname IN ('lab_owner', ${roles.map(role => sqlText("lab_ops_" + role)).join(",")})
      AND NOT (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)),
    (SELECT count(*) FROM pg_roles WHERE rolname IN ('lab_public','lab_editor',${roles.map(role => sqlText(login(role))).join(",")})
      AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
      AND NOT pg_has_role(oid, 'lab_owner', 'MEMBER')),
    (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname IN ('content','published','lab_meta','ops') AND pg_get_userbyid(c.relowner)<>'lab_owner');`);
  assert.equal(output, "5|6|0");
}

async function writeAfterSnapshot(db, lab, label) {
  const changed = expectOk(await register(db, mutation("edit", lab.project, { name: `Fixture ${label}` })), "register edit");
  assert.equal(changed.revision, Number(lab.project.revision) + 1);
  const key = label + "-" + randomUUID();
  const body = batch(lab.binding.generation, [probeEvent({ key })]);
  const payload = ingestCommand(lab.identity, lab.binding, body);
  const receipt = expectOk(await receive(db, payload), "new event");
  assert.equal(receipt.insertedCount, 1);
  assert.deepEqual(await receive(db, payload), receipt, "same request returns its original receipt");
  return "probe:" + key;
}

async function inspectHistory(db, scope, expected) {
  const { output } = await db.auth("reader", `
    SELECT p.key, p.state, p.retention_epoch, p.last_ingest_seq,
      (SELECT count(id) FROM ops.events WHERE project_id=p.id),
      (SELECT string_agg(action,',' ORDER BY revision) FROM ops.registration_changes
        WHERE project_id=p.id AND actor_id='ops-fixture-owner')
    FROM ops.projects p ORDER BY p.key;
    SELECT count(id) FROM ops.events WHERE occurrence_key=${sqlText(scope)};
  `);
  assert.equal(output, expected);
}

const preWriteHistory = "lab|active|1|2|1|create,activate\nsandbox|archived|0|1|1|create,activate,archive";
const postWriteHistory = "lab|active|1|3|2|create,activate,edit\nsandbox|archived|0|1|1|create,activate,archive";

async function measureLimits(db) {
  const scope = await activeScope(db, "capacity");
  const event = probeEvent({ key: "capacity-seed" });
  const first = expectOk(await send(db, scope, [event]), "capacity seed");
  const project = sqlText(scope.project.projectId);
  const binding = sqlText(scope.binding.bindingId);
  const measured = () => db.psql(`SELECT jsonb_object_agg(relname, pg_total_relation_size(oid)) FROM pg_class
    WHERE relnamespace='ops'::regnamespace AND relkind='r';`).then(result => JSON.parse(result.output));
  const before = await measured();
  await db.psql(`BEGIN;
    INSERT INTO ops.events (project_id,environment_id,service_id,source_id,binding_id,batch_id,schema_version,
      occurrence_key,fact_digest,event_kind,event_code,occurred_at,observed_at,received_at,event_at,ingest_seq,payload)
    SELECT project_id,environment_id,service_id,source_id,binding_id,batch_id,schema_version,
      'probe:capacity-'||i,fact_digest,event_kind,event_code,occurred_at,observed_at,received_at,event_at,i,payload
      FROM ops.events CROSS JOIN generate_series(2,49999) i WHERE batch_id=${sqlText(first.batchId)};
    UPDATE ops.projects SET last_ingest_seq=49999 WHERE id=${project};
    INSERT INTO ops.ingest_batches (source_id,binding_id,batch_key,request_digest,collected_at,received_at,
      window_from,window_to,attempt_result,coverage,gap_reason)
    SELECT source_id,binding_id,gen_random_uuid(),request_digest,collected_at,received_at,window_from,window_to,
      CASE WHEN i<=19997 THEN 'ok' ELSE 'partial' END,
      CASE WHEN i<=19997 THEN 'verified' ELSE 'partial' END,
      CASE WHEN i>19997 THEN 'STORAGE_LIMIT' END
    FROM ops.ingest_batches CROSS JOIN generate_series(1,21996) i WHERE id=${sqlText(first.batchId)};
    COMMIT;`);
  expectOk(await send(db, scope, [probeEvent()]), "50,000th event");
  expectError(await send(db, scope, [probeEvent()]), "STORAGE_LIMIT");
  expectOk(await send(db, scope), "20,000th normal receipt; rejected event left its receipt slot free");
  expectError(await send(db, scope), "STORAGE_LIMIT");
  const gap = { fields: { attemptResult: "partial", coverage: "partial", gapReason: "STORAGE_LIMIT" } };
  expectOk(await send(db, scope, [], gap), "2,000th gap");
  expectError(await send(db, scope, [], gap), "STORAGE_LIMIT");
  const { output } = await db.psql(`SELECT
    (SELECT count(*) FROM ops.events WHERE project_id=${project}),
    (SELECT last_ingest_seq FROM ops.projects WHERE id=${project}),
    (SELECT count(*) FROM ops.ingest_batches WHERE binding_id=${binding} AND gap_reason IS NULL),
    (SELECT count(*) FROM ops.ingest_batches WHERE binding_id=${binding} AND gap_reason='STORAGE_LIMIT');`);
  assert.equal(output, "50000|50000|20000|2000");
  const after = await measured();
  return { events: 50_000, normalReceipts: 20_000, gapReceipts: 2_000,
    eventsBytesGrowth: after.events - before.events, receiptsBytesGrowth: after.ingest_batches - before.ingest_batches };
}

let directory;
let existing;
let failure;
try {
  assert.equal(process.argv.length, 2, "this development fixture accepts no target arguments");
  existing = await existingLabState();
  const temp = await realpath(tmpdir());
  const repo = await realpath(root);
  const syncRoots = Object.entries(process.env).filter(([key, value]) => /^OneDrive/i.test(key) && value).map(([, value]) => value);
  assert.ok(!isWithin(repo, temp) && !temp.split(/[\\/]/).some(part => /^OneDrive(?:$|\s)/i.test(part)) &&
    syncRoots.every(path => !isWithin(path, temp)), "fixture requires a temporary directory outside OneDrive and the repository");
  directory = await mkdtemp(join(temp, runId + "-"));
  const files = await prepare(directory);
  const [source, target] = await timed("composeReady", async () => {
    const results = await Promise.allSettled(["source", "target"].map(side => provision(directory, files, side)));
    for (const result of results) if (result.status === "rejected") throw result.reason;
    return results.map(result => result.value);
  });
  assert.notEqual(source.id, target.id);
  assert.notEqual(source.volume, target.volume);
  assert.notEqual(source.network, target.network);
  assert.equal(source.image, target.image);
  report.postgres = (await source.psql("SHOW server_version;")).output;
  report.checks.isolatedStacks = true;
  await timed("rolesAndMigrations", async () => {
    await migrateSource(source);
    await target.exec(["sh", "/opt/lab-db/apply.sh", "--roles-only"], { sensitive: true });
    await assertEmptyTarget(target);
    await source.psql(await read("ops/db/tests/seed.sql"));
    await assertRoleBoundaries(source);
  });
  const legacy = join(directory, "legacy-events.json");
  const legacyBody = JSON.stringify({ version: 1, project: "lab-prod", service: "web", collectedAt: iso(0),
    events: [{ at: iso(-1000), level: "INFO", event: legacyMarker }] });
  await secretFile(directory, "legacy-events.json", legacyBody);

  const { lab, sandbox, sweep, replay, historicalReceipt } = await timed("retention", () => retentionFixture(source));
  const { eventsDeleted, batchesDeleted, retentionEpoch } = sweep;
  report.checks.retention = { eventsDeleted, batchesDeleted, retentionEpoch, rerunNoop: true, staleReplayRejected: true };
  const hostFile = join(directory, "fixture.dump");
  const { baseline, sourceWrite } = await withSnapshot(source, async snapshot => {
    const baseline = await fingerprint(source, snapshot);
    const sourceWrite = await writeAfterSnapshot(source, lab, "source");
    await inspectHistory(source, sourceWrite, postWriteHistory + "\n1");
    report.archive = await timed("dumpAndHash", () => backup(source, target, snapshot, hostFile));
    return { baseline, sourceWrite };
  });
  await checkArchive(source);
  await timed("failedRestoreAndRoles", async () => {
    const failed = await restoreDump(target, { allowFailure: true });
    assert.notEqual(failed.code, 0);
    assert.match(failed.errors, /role "lab_ops_(reader|registrar|receiver|retention)" does not exist/);
    await assertEmptyTarget(target);
    await target.psql(roles.map(role => `CREATE ROLE lab_ops_${role} NOLOGIN;`).join("\n"));
    await createLogins(target);
  });
  report.checks.missingRoleRestoreRolledBack = true;
  await timed("pgRestore", () => restoreDump(target));
  await timed("verifyRestored", async () => {
    assert.deepEqual(await fingerprint(target), baseline, "restored rows and counts match the exported snapshot");
    await inspectHistory(target, sourceWrite, preWriteHistory + "\n0");
    await assertRoleBoundaries(target);
    assert.deepEqual(await receive(target, replay), historicalReceipt, "retained receipt acknowledges the original payload");
    expectError(await send(target, sandbox, [], dockerCoverage), "BINDING_INACTIVE");
    await inspectHistory(target, sourceWrite, preWriteHistory + "\n0");
    const stale = await target.exec(["sh", "-ec", 'read -r PGPASSWORD; export PGPASSWORD; exec "$@"', "sh",
      ...psqlArgs, "-h", "127.0.0.1", "-U", login("receiver"), "-c", "SELECT 1"],
    { input: source.passwords[login("receiver")] + "\n", allowFailure: true });
    assert.match(stale.errors, /password authentication failed/);
    assert.notEqual(stale.code, 0);
    const targetWrite = await writeAfterSnapshot(target, lab, "restore");
    await inspectHistory(target, targetWrite, postWriteHistory + "\n1");
    await inspectHistory(target, sourceWrite, postWriteHistory + "\n0");
    await inspectHistory(source, targetWrite, postWriteHistory + "\n0");
    const noOp = expectOk(await expire(target, lab.project), "restored retention role");
    assert.deepEqual(noOp, { ...sweep, eventsDeleted: 0, batchesDeleted: 0 });
    assert.equal(hash(await readFile(legacy)), hash(legacyBody));
  });
  report.snapshot = baseline;
  report.checks.historyAndNewWrites = true;
  report.checks.roleRecoveryWithNewSecrets = true;
  report.checks.archiveWithoutSecretsOrLegacyLog = true;
  report.capacity = await timed("capacity", () => measureLimits(source));
} catch (error) {
  failure = error;
} finally {
  const cleaned = await Promise.allSettled(stacks.map(async ({ project, compose }) => {
    await compose(["down", "--volumes"]);
    assert.deepEqual(await projectResources(project), ["", "", ""], "fixture Docker resources removed");
  }));
  for (const result of cleaned) if (result.status === "rejected") failure = new AggregateError([failure, result.reason].filter(Boolean), "fixture Docker cleanup failed");
  try {
    if (directory) {
      const checked = await realpath(directory);
      assert.equal(checked, directory, "cleanup requires the exact fixture directory");
      assert.ok(relative(await realpath(tmpdir()), checked).startsWith(runId + "-"));
      await rm(checked, { recursive: true });
    }
    report.checks.cleanup = cleaned.every(result => result.status === "fulfilled");
    if (existing) {
      assert.deepEqual(await existingLabState(), existing, "existing lab-prod and lab-dev container and resource metadata");
      report.checks.existingLabUnchanged = Object.fromEntries(existing.map(({ project, state }) => [project, state.length]));
    }
  } catch (error) {
    failure = new AggregateError([failure, error].filter(Boolean), "fixture cleanup or isolation verification failed");
  }
}
report.completedAt = new Date().toISOString();
report.ok = !failure;
console.log(JSON.stringify(report, null, 2));
if (failure) {
  console.error(failure);
  process.exitCode = 1;
}
