import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../", import.meta.url));
const folder = dirname(fileURLToPath(import.meta.url));
const dockerContext = "desktop-linux";
const roleNames = ["reader", "registrar", "receiver", "retention"];
const prefix = "lab-ops-v1-";
const marker = "isolated-lab-ops-v1";

export function docker(args, { env, input, timeout = 90_000, allowFailure = false, sensitive = false } = {}) {
  return new Promise((accept, reject) => {
    const child = spawn("docker", ["--context", dockerContext, ...args], {
      cwd: root, env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
    });
    let output = "";
    let errors = "";
    const timer = setTimeout(() => child.kill(), timeout);
    child.stdout.setEncoding("utf8").on("data", chunk => { output = (output + chunk).slice(-120_000); });
    child.stderr.setEncoding("utf8").on("data", chunk => { errors = (errors + chunk).slice(-12_000); });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
    child.once("error", error => { clearTimeout(timer); reject(error); });
    child.once("close", code => {
      clearTimeout(timer);
      if (code !== 0 && !allowFailure) {
        reject(new Error(`Docker ${args[0]} failed (${code ?? "timeout"}).${sensitive ? "" : "\n" + errors}`));
      } else {
        accept({ code, output: output.trim(), errors: sensitive ? "" : errors.trim() });
      }
    });
  });
}

async function reservePort(requested = 0) {
  const server = createServer();
  await new Promise((ok, fail) => server.once("error", fail).listen(requested, "127.0.0.1", ok));
  const { port } = server.address();
  return { port, close: () => new Promise(ok => server.close(ok)) };
}

async function writePrivate(path, data) {
  await writeFile(path, data, { mode: 0o600, flag: "wx" });
}

export function sqlText(value) {
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Invalid SQL fixture text");
  return "'" + value.replaceAll("'", "''") + "'";
}

export async function waitHttp(url, expected, attempts = 60) {
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      await response.arrayBuffer();
      if (expected.includes(response.status)) return response.status;
    } catch {}
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${new URL(url).pathname}`);
}

export async function productionFingerprint() {
  const ids = await docker(["ps", "-aq", "--filter", "label=com.docker.compose.project=lab-prod"]);
  if (!ids.output) return [];
  const { output } = await docker(["inspect", "--format", "{{.Id}}|{{.Image}}|{{.State.Status}}|{{.State.StartedAt}}", ...ids.output.split(/\r?\n/)]);
  return output.split(/\r?\n/).sort();
}

export async function createStack(makeReceiverConfig, { reviewPassword, catalog = false, reviewPorts = false } = {}) {
  const suffix = randomBytes(5).toString("hex");
  const lab = prefix + "dev-" + suffix;
  const sandbox = prefix + "sandbox-" + suffix;
  const image = `lab-ops-v1-dev:${suffix}`;
  const fixtureRevision = randomBytes(20).toString("hex");
  const parent = await realpath(tmpdir());
  const directory = await mkdtemp(join(parent, prefix));
  const privateDir = join(directory, "secrets");
  const receiverDir = join(directory, "receiver-secrets");
  const toolsDir = join(directory, "db-tools");
  const legacyEvents = join(directory, "legacy-events");
  const tradingSnapshotsDir = catalog ? join(directory, "trading-snapshots") : null;
  const createdContainers = [];
  const reservations = [];
  const ownerPassword = reviewPassword ?? randomBytes(18).toString("base64url");
  const ownerUsername = "ops-fixture-owner";
  const passwords = Object.fromEntries([...roleNames, "admin", "public", "editor"].map(role => [role, randomBytes(24).toString("hex")]));
  let env;
  let webOrigin;
  let receiverOrigin;
  let sandboxOrigin;
  let editorOrigin;
  let gatewayOrigin;
  let receiverConfig;
  let dbId;
  const labFiles = ["compose.dev.yaml", "compose.db.yaml", "compose.db-web.yaml", "compose.owner.yaml", "compose.logs.yaml", "ops/ops-v1-dev/compose.lab.yaml"];
  if (catalog) labFiles.push("ops/ops-v1-dev/compose.catalog.yaml");
  const catalogPassword = catalog ? randomBytes(24).toString("hex") : null;
  const compose = (args, opts = {}) => docker(["compose", "-p", lab, ...labFiles.flatMap(file => ["-f", file]), ...args], { env, ...opts });
  const sandboxCompose = (args, opts = {}) => docker(["compose", "-p", sandbox, "-f", join(folder, "compose.sandbox.yaml"), ...args], { env, ...opts });

  async function psql(script, { allowFailure, sensitive, timeout } = {}) {
    if (!dbId) throw new Error("Fixture DB has not been identified");
    return docker(["exec", "-i", "-u", "postgres", dbId, "psql", "-XAtq", "-U", "postgres", "-d", "lab", "-v", "ON_ERROR_STOP=1"], {
      input: script, allowFailure, sensitive, timeout,
    });
  }

  async function removeProject(projectName, composeCall, withVolumes) {
    const result = await docker(["ps", "-aq", "--filter", `label=com.docker.compose.project=${projectName}`]);
    for (const id of result.output.split(/\r?\n/).filter(Boolean)) {
      const { output } = await docker(["inspect", "--format", '{{index .Config.Labels "com.docker.compose.project"}}', id]);
      if (output !== projectName) throw new Error("Refused cleanup of a different Compose project");
    }
    await composeCall(["down", ...(withVolumes ? ["--volumes"] : [])], { timeout: 60_000 });
  }

  async function cleanup() {
    for (const reservation of reservations) await reservation.close();
    if (createdContainers.includes(lab)) await removeProject(lab, compose, true);
    if (createdContainers.includes(sandbox)) await removeProject(sandbox, sandboxCompose, false);
    await docker(["image", "rm", image], { allowFailure: true });
    const checked = await realpath(directory);
    const segment = relative(parent, checked);
    if (!segment.startsWith(prefix) || segment.includes(sep) || (await readFile(join(checked, "fixture"), "utf8")) !== marker) {
      throw new Error("Refused cleanup of an unmarked fixture directory");
    }
    await rm(checked, { recursive: true, force: false });
  }

  try {
    await writePrivate(join(directory, "fixture"), marker);
    await mkdir(privateDir);
    await mkdir(receiverDir);
    await mkdir(legacyEvents);
    await mkdir(join(toolsDir, "migrations"), { recursive: true });
    for (const name of ["apply.sh", "roles.sql", "metadata.sql", "migration-start.sql", "migration-end.sql"]) {
      await writePrivate(join(toolsDir, name), (await readFile(join(root, "ops/db", name), "utf8")).replaceAll("\r\n", "\n"));
    }
    for (const name of ["001_content.sql"]) {
      await writePrivate(join(toolsDir, "migrations", name), (await readFile(join(root, "ops/db/migrations", name), "utf8")).replaceAll("\r\n", "\n"));
    }
    for (const name of ["admin", "public", "editor"]) {
      await writePrivate(join(privateDir, name + "-password"), passwords[name]);
    }
    for (const name of roleNames.filter(role => role !== "retention")) {
      await writePrivate(join(privateDir, name + "-url"), `postgresql://lab_ops_${name}_dev:${passwords[name]}@db:5432/lab`);
    }
    await writePrivate(join(privateDir, "cursor-key"), randomBytes(32).toString("hex"));
    const salt = randomBytes(32);
    const hash = scryptSync(ownerPassword, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
    await writePrivate(join(privateDir, "owner.json"), JSON.stringify({
      version: 1, username: ownerUsername,
      password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") },
    }));
    hash.fill(0);
    if (!reviewPassword) {
      const snapshotTime = new Date().toISOString();
      await writePrivate(join(legacyEvents, "events.json"), JSON.stringify({
        version: 1, project: "lab-prod", service: "web", collectedAt: snapshotTime,
        events: [{ at: snapshotTime, level: "INFO", event: "web.ready" }],
      }));
    }

    for (const port of catalog ? [reviewPorts ? 62215 : 0, 0, 0, reviewPorts ? 62218 : 0, 0] : [0, 0, 0]) {
      reservations.push(await reservePort(port));
    }
    const [web, receiver, sandboxPort, editorPort, gatewayPort] = reservations.map(item => item.port);
    webOrigin = `http://127.0.0.1:${web}`;
    receiverOrigin = `http://127.0.0.1:${receiver}`;
    sandboxOrigin = `http://127.0.0.1:${sandboxPort}`;
    receiverConfig = await makeReceiverConfig({ lab, sandbox, webOrigin, receiverOrigin, sandboxOrigin, directory, receiverDir });
    await writePrivate(join(receiverDir, "receiver-config.json"), JSON.stringify(receiverConfig.config));
    env = {
      ...process.env,
      LAB_DEV_PORT: String(web), LAB_OPS_RECEIVER_TEST_PORT: String(receiver), LAB_OPS_SANDBOX_PORT: String(sandboxPort),
      LAB_DB_TOOLS_DIR: toolsDir, LAB_DB_SECRET_DIR: privateDir,
      LAB_OWNER_FILE: join(privateDir, "owner.json"), LAB_OWNER_ORIGIN: webOrigin, LAB_EVENTS_DIR: legacyEvents,
      LAB_OPS_TEST_SECRET_DIR: privateDir, LAB_OPS_RECEIVER_SECRET_DIR: receiverDir, LAB_OPS_TEST_IMAGE: image,
      LAB_OPS_FIXTURE_REVISION: fixtureRevision, LAB_OPS_TEST_ENABLED: "1",
    };
    if (catalog) {
      editorOrigin = `http://127.0.0.1:${editorPort}`;
      gatewayOrigin = `http://127.0.0.1:${gatewayPort}`;
      await mkdir(tradingSnapshotsDir);
      await writePrivate(join(privateDir, "catalog-url"), `postgresql://lab_catalog_dev:${catalogPassword}@db:5432/lab`);
      Object.assign(env, { LAB_CATALOG_TEST_ORIGIN: editorOrigin, LAB_CATALOG_TEST_PORT: String(editorPort),
        LAB_CATALOG_GATEWAY_PORT: String(gatewayPort), LAB_CATALOG_TEST_ACTOR: randomUUID(), LAB_CATALOG_TEST_READ: "0",
        LAB_CATALOG_TEST_TRADING_DIR: tradingSnapshotsDir });
    }
    await compose(["build", "web"], { timeout: 300_000 });
    for (const reservation of reservations.splice(0)) await reservation.close();
    createdContainers.push(lab);
    await compose(["up", "-d", "--no-build", "--wait", "db"], { timeout: 90_000 });
    dbId = (await compose(["ps", "-q", "db"])).output;
    if (!/^[0-9a-f]{12,64}$/.test(dbId)) throw new Error("No isolated DB");
    await docker(["exec", "-u", "postgres", dbId, "sh", "/opt/lab-db/apply.sh"]);
    createdContainers.push(sandbox);
    await sandboxCompose(["up", "-d"]);
    await waitHttp(sandboxOrigin + "/health/live", [200]);
  } catch (error) {
    await cleanup();
    throw error;
  }

  async function migrate(folder, version) {
    const migrationFile = join(root, "ops/db", folder, version + ".sql");
    const migration = (await readFile(migrationFile, "utf8")).replaceAll("\r\n", "\n");
    const checksum = createHash("sha256").update(migration).digest("hex");
    const start = await readFile(join(toolsDir, "migration-start.sql"), "utf8");
    const end = await readFile(join(toolsDir, "migration-end.sql"), "utf8");
    await psql(`\\set migration_version '${version}'\n\\set migration_sha '${checksum}'\n${start}\n${migration}\n${end}\n`);
  }

  async function migrateOperations() {
    await migrate("operations", "002_operations");
    await psql(roleNames.map(role => {
      const username = `lab_ops_${role}_dev`;
      return `CREATE ROLE ${username} LOGIN PASSWORD ${sqlText(passwords[role])};
GRANT lab_ops_${role} TO ${username};
GRANT CONNECT ON DATABASE lab TO ${username};
ALTER ROLE ${username} SET statement_timeout='5s';`;
    }).join("\n"), { sensitive: true });
  }

  return {
    lab, sandbox, image, fixtureRevision, webOrigin, receiverOrigin, sandboxOrigin, editorOrigin, gatewayOrigin,
    ownerUsername, ownerPassword, receiverConfig, receiverDir,
    directory, privateDir, tradingSnapshotsDir, compose, sandboxCompose, psql, migrateOperations, cleanup,
    async startWeb() {
      await compose(["up", "-d", "--no-build", "--wait", "web"], { timeout: 120_000 });
      await waitHttp(webOrigin + "/health/live", [200]);
    },
    async startReceiver() { await compose(["up", "-d", "--no-build", "ops-receiver"]); },
    async migrateCatalog() {
      if (!catalog) throw new Error("Catalog migration requires its isolated development overlay");
      await migrate("catalog", "003_catalog");
      await migrate("catalog", "004_catalog_operations");
      await migrate("catalog", "005_catalog_runtime");
      await migrate("catalog", "006_catalog_runtime_scope");
      await migrate("catalog", "007_catalog_media");
      await migrate("catalog", "008_catalog_restore");
      await migrate("catalog", "009_catalog_content");
      await migrate("catalog", "010_catalog_insight");
      await migrate("catalog", "011_ai_usage");
      await psql(`CREATE ROLE lab_catalog_dev LOGIN PASSWORD ${sqlText(catalogPassword)};
        GRANT lab_catalog_editor TO lab_catalog_dev; GRANT CONNECT ON DATABASE lab TO lab_catalog_dev;`, { sensitive: true });
    },
    async startCatalog() {
      if (!catalog) throw new Error("Catalog development overlay required");
      env.LAB_CATALOG_TEST_READ = "1";
      env.LAB_CATALOG_TEST_REQUIRED = "1";
      await compose(["run", "--rm", "--no-deps", "catalog-media-init"]);
      await compose(["up", "-d", "--no-build", "web", "catalog-editor", "catalog-gateway"], { timeout: 120_000 });
      await Promise.all([waitHttp(webOrigin + "/health/ready", [200]), waitHttp(editorOrigin + "/login", [200]), waitHttp(gatewayOrigin + "/", [200])]);
    },
    async exerciseCatalogReadToggle() {
      if (!catalog || env.LAB_CATALOG_TEST_REQUIRED !== "1") throw new Error("Expected a cut-over development catalog");
      env.LAB_CATALOG_TEST_READ = "0";
      await compose(["up", "-d", "--no-build", "--no-deps", "web"], { timeout: 120_000 });
      await waitHttp(webOrigin + "/health/ready", [200]);
    },
    async refreshCatalog() {
      if (!catalog) throw new Error("Catalog development overlay required");
      await migrate("catalog", "005_catalog_runtime");
      await migrate("catalog", "006_catalog_runtime_scope");
      await migrate("catalog", "007_catalog_media");
      await migrate("catalog", "008_catalog_restore");
      await migrate("catalog", "009_catalog_content");
      await migrate("catalog", "010_catalog_insight");
      await migrate("catalog", "011_ai_usage");
      await compose(["build", "web"], { timeout: 300_000 });
      await compose(["run", "--rm", "--no-deps", "catalog-media-init"]);
      await compose(["up", "-d", "--no-build", "--no-deps", "--force-recreate", "web", "catalog-editor", "ops-receiver"], { timeout: 120_000 });
      await Promise.all([waitHttp(webOrigin + "/health/ready", [200]), waitHttp(editorOrigin + "/login", [200]), waitHttp(receiverOrigin + "/health/live", [200])]);
    },
    async disableOps() {
      env.LAB_OPS_TEST_ENABLED = "0";
      await compose(["up", "-d", "--no-build", "--wait", "web"], { timeout: 120_000 });
    },
  };
}
