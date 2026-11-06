// Host-side: export only classified Docker lifecycle events for the Lab web.
import { execFileSync } from "node:child_process";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [directory, mode] = process.argv.slice(2);
if (!directory || (mode && mode !== "--watch")) {
  throw new Error("Usage: node ops/collect-events.mjs OUTPUT_DIRECTORY [--watch]");
}
const destination = resolve(directory);
const project = "lab-prod";
const service = "web";
const actions = new Map([
  ["start", ["INFO", "web.started"]],
  ["die", ["WARN", "web.died"]],
  ["stop", ["INFO", "web.stopped"]],
  ["restart", ["WARN", "web.restarted"]],
  ["health_status: healthy", ["INFO", "web.healthy"]],
  ["health_status: unhealthy", ["ERROR", "web.unhealthy"]],
]);

function docker(args) {
  const context = process.platform === "win32" ? "desktop-linux" : "default";
  return execFileSync("docker", ["--context", context, ...args], {
    encoding: "utf8", timeout: 15_000, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

async function collect() {
  const filters = ["--filter", "label=com.docker.compose.project=" + project,
    "--filter", "label=com.docker.compose.service=" + service];
  const id = docker(["ps", "-aq", "--no-trunc", ...filters]);
  if (!/^[0-9a-f]{64}$/.test(id)) throw new Error("Expected one Lab web container");
  const now = Math.floor(Date.now() / 1000);
  const cutoff = (now - 3600) * 1000;
  const byEvent = new Map();
  const allowed = new Map([...actions.values(), ["INFO", "web.ready"]].map(([level, event]) => [event, level]));
  function add(at, event) {
    const ms = Date.parse(at);
    if (!Number.isFinite(ms) || ms < cutoff || !allowed.has(event)) return;
    const time = new Date(Math.floor(ms / 1000) * 1000).toISOString();
    byEvent.set(time + event, { at: time, level: allowed.get(event), event });
  }
  const file = join(destination, "events.json");
  try {
    const previous = JSON.parse(await readFile(file, "utf8"));
    if (previous.project === project && previous.service === service && Array.isArray(previous.events)) {
      for (const row of previous.events.slice(-100)) add(row.at, row.event);
    }
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  const lines = docker(["events", "--since", String(now - 3600), "--until", String(now),
    "--filter", "type=container", ...filters, ...["start","die","stop","restart","health_status"].flatMap(
      (event) => ["--filter", "event=" + event]), "--format", "{{.Time}} {{.Action}}"]);
  for (const line of lines.split(/\r?\n/)) {
    const match = /^(\d+) (.+)$/.exec(line);
    const classification = match && actions.get(match[2]);
    if (classification) {
      add(new Date(Number(match[1]) * 1000).toISOString(), classification[1]);
    }
  }
  // The engine has a bounded event buffer. Its inspected start and last successful
  // liveness check also carry authoritative timestamps, even on a busy shared host.
  const observed = docker(["inspect", "--format", "{{.State.StartedAt}}{{range .State.Health.Log}}{{if eq .ExitCode 0}} {{json .End}}{{end}}{{end}}", id]).replaceAll('"', "").split(/\s+/);
  add(observed[0], "web.started");
  if (observed.length > 1) add(observed.at(-1), "web.ready");
  const events = [...byEvent.values()].sort((a, b) => a.at.localeCompare(b.at));
  const snapshot = { version: 1, project, service, collectedAt: new Date().toISOString(), events: events.slice(-100) };
  await mkdir(destination, { recursive: true });
  const temporary = join(destination, "." + randomUUID() + ".tmp");
  try {
    // The read-only bind mount must also be readable by the unprivileged web UID.
    // Restrict the parent on the host; this dedicated directory holds only the classified snapshot.
    await writeFile(temporary, JSON.stringify(snapshot), { mode: 0o644, flag: "wx" });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(snapshot.collectedAt, project, service, snapshot.events.length);
}

do {
  try {
    await collect();
  } catch {
    console.error("Lab event snapshot unavailable. Check the target, Docker access and output directory.");
    if (!mode) process.exitCode = 1;
  }
  if (mode) await sleep(60_000);
} while (mode);
