import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadCollectorConfig } from "../operations/collect.mjs";
import { hash } from "../operations/protocol.mjs";
import { createReceiver, loadReceiverConfig } from "../operations/receiver.mjs";

const collector = fileURLToPath(new URL("../operations/collect.mjs", import.meta.url));

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

test("forced collector exit preserves its queue and requires offline lock recovery", { timeout: 40_000 }, async (t) => {
  const tempRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "lab-ops-collector-recovery-"));
  const children = [];
  const servers = [];
  t.after(async () => {
    for (const { child } of children) {
      if (child.pid && child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }
    await Promise.allSettled(children.map(({ done }) => done));
    await Promise.all(servers.map((server) => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    })));
    assert.equal(await realpath(directory), directory);
    await rm(directory, { recursive: true });
  });

  const source = {
    projectKey: "sandbox", environmentKey: "dev", serviceKey: "web", sourceKey: "recovery",
    sourceKind: "app", hostKey: "fixture-host", selectorRef: "recovery-app",
    selector: { file: "signals.json", componentKey: "fixture-db" },
    ingestTokenFile: "ingest", bindingId: randomUUID(), bindingGeneration: 1,
  };
  const queueDir = join(directory, "queue");
  const configFile = join(directory, "collector.json");
  const receiverFile = join(directory, "receiver.json");
  const queueFile = join(queueDir, source.bindingId + ".json");
  const lockFile = queueFile + ".lock";
  const readQueue = async () => JSON.parse(await readFile(queueFile, "utf8"));
  await mkdir(queueDir);
  const observedAt = new Date(Date.now() - 2000).toISOString();
  const signals = ["fixture-first", "fixture-second"].map((id) => ({
    id, observedAt, severity: "warn", componentKey: "fixture-db",
  }));
  await writeFile(join(directory, source.ingestTokenFile), randomBytes(32).toString("base64url"), { mode: 0o600 });
  await writeFile(join(directory, source.selector.file), JSON.stringify(signals), { mode: 0o600 });

  const attempts = [];
  let fault = "withhold";
  let receiverUrl;
  const proxy = createServer(async (request, response) => {
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const received = await fetch(receiverUrl + request.url, {
        method: request.method, body, signal: AbortSignal.timeout(3000),
        headers: {
          "content-type": request.headers["content-type"], authorization: request.headers.authorization,
          "x-lab-ops-config-digest": request.headers["x-lab-ops-config-digest"],
        },
      });
      const receipt = await received.json();
      attempts.push({ body, status: received.status, receipt });
      if (fault === "withhold") {
        proxy.emit("fixture-receipt", attempts.at(-1));
        return;
      }
      const result = fault === "wrong-key" ? { ...receipt, batchKey: randomUUID() }
        : fault === "wrong-count" ? { ...receipt, insertedCount: 0, dedupedCount: 0 } : receipt;
      response.writeHead(received.status, { "Content-Type": "application/json" }).end(JSON.stringify(result));
    } catch {
      response.destroy();
    }
  });
  servers.push(proxy);
  await writeFile(configFile, JSON.stringify({ receiverUrl: await listen(proxy), queueDir, sources: [source] }));
  const { sources: [{ descriptor }] } = await loadCollectorConfig(configFile);
  await writeFile(receiverFile, JSON.stringify({ sources: [{ ...descriptor, bindingId: source.bindingId,
    bindingGeneration: source.bindingGeneration, ingestTokenFile: source.ingestTokenFile }] }));

  // Use the real HTTP receiver with an isolated in-memory stand-in for its SQL command.
  const batches = new Map();
  const occurrences = new Set();
  const receiver = createReceiver({ credentials: await loadReceiverConfig(receiverFile), command(input) {
    const { batchKey, events } = input.batch;
    const existing = batches.get(batchKey);
    if (existing) {
      return input.requestDigest === existing.digest ? existing.receipt : { ok: false, status: 409, code: "BATCH_CONFLICT" };
    }
    let insertedCount = 0;
    for (const event of events) {
      if (occurrences.has(event.occurrenceKey)) continue;
      occurrences.add(event.occurrenceKey);
      insertedCount++;
    }
    const receipt = { ok: true, batchId: randomUUID(), batchKey, receivedAt: new Date().toISOString(),
      insertedCount, dedupedCount: events.length - insertedCount };
    batches.set(batchKey, { digest: input.requestDigest, receipt });
    return receipt;
  } });
  servers.push(receiver);
  receiverUrl = await listen(receiver);

  function start() {
    const child = spawn(process.execPath, [collector, "once", source.selectorRef], {
      env: { ...process.env, LAB_OPS_COLLECTOR_CONFIG_FILE: configFile },
      windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    const done = once(child, "close").then(([code, signal]) => ({ code, signal, stdout, stderr }));
    children.push({ child, done });
    return { child, done };
  }

  const firstReceipt = once(proxy, "fixture-receipt", { signal: AbortSignal.timeout(6500) });
  const first = start();
  const [initial] = await Promise.race([firstReceipt,
    first.done.then(({ stderr }) => assert.fail("collector exited before the withheld receipt: " + stderr))]);
  assert.equal(initial.status, 200);
  assert.equal(initial.receipt.insertedCount, 2);
  assert.equal(batches.size, 1);
  const committed = await readFile(queueFile);
  const saved = JSON.parse(committed);
  assert.equal(saved.entries.length, 1);
  assert.equal(saved.cursor, saved.entries[0].to);
  assert.equal(saved.entries[0].batchKey, initial.receipt.batchKey);
  assert.deepEqual(Buffer.from(saved.entries[0].body), initial.body);
  const lock = await readFile(lockFile);
  const owner = JSON.parse(lock);
  assert.equal(owner.pid, first.child.pid);
  assert.equal(owner.host, hostname());
  assert.ok(Number.isFinite(Date.parse(owner.acquiredAt)));

  async function assertBlocked() {
    const result = await start().done;
    assert.equal(result.code, 1);
    assert.equal(JSON.parse(result.stderr).code, "COLLECTION_UNAVAILABLE");
    assert.equal(attempts.length, 1);
    assert.deepEqual(await readFile(lockFile), lock);
    assert.deepEqual(await readFile(queueFile), committed);
  }
  await assertBlocked();
  assert.equal(first.child.exitCode, null);
  assert.equal(first.child.signalCode, null);
  assert.ok(first.child.kill("SIGKILL"));
  const killed = await first.done;
  assert.equal(killed.signal, "SIGKILL");
  assert.equal(killed.code, null);
  await assertBlocked();

  // The fixture owns every writer. Both invocations have closed and none can auto-restart.
  await unlink(lockFile);
  assert.deepEqual(await readFile(queueFile), committed);
  const orphan = queueFile + "." + randomUUID() + ".tmp";
  await writeFile(orphan, '{"version":', { flag: "wx" });

  for (const invalid of ["wrong-key", "wrong-count"]) {
    fault = invalid;
    const priorAttempts = attempts.length;
    const result = await start().done;
    assert.equal(result.code, 1);
    assert.equal(JSON.parse(result.stdout).acknowledged, 0);
    assert.equal(attempts.length, priorAttempts + 1);
    assert.deepEqual(attempts.at(-1), initial);
    assert.deepEqual((await readQueue()).entries[0], saved.entries[0]);
    assert.equal(batches.size, 1);
    assert.equal(occurrences.size, 2);
  }

  fault = null;
  const pending = (await readQueue()).entries.length;
  const firstResumedAttempt = attempts.length;
  const resumed = await start().done;
  assert.equal(resumed.code, 0, resumed.stderr);
  assert.equal(JSON.parse(resumed.stdout).acknowledged, attempts.length - firstResumedAttempt);
  assert.ok(attempts.length - firstResumedAttempt >= pending);
  assert.deepEqual(attempts[firstResumedAttempt], initial);
  assert.equal(batches.get(initial.receipt.batchKey).digest, hash(initial.body));
  assert.ok(attempts.some(({ receipt }) => receipt.batchKey !== initial.receipt.batchKey && receipt.dedupedCount === 2));
  assert.deepEqual([...occurrences], signals.map(({ id }) => "app:" + hash(id)));
  const drained = await readQueue();
  assert.deepEqual(drained.entries, []);
  assert.deepEqual(drained.gaps, []);
  assert.ok(drained.cursor >= saved.cursor);
  assert.equal(await readFile(orphan, "utf8"), '{"version":');
  assert.equal((await readdir(queueDir)).length, 2);
  await assert.rejects(readFile(lockFile), { code: "ENOENT" });

  const finalAttemptCount = attempts.length;
  const corrupt = '{"version":';
  await writeFile(queueFile, corrupt);
  const unreadable = await start().done;
  assert.equal(unreadable.code, 1);
  assert.equal(JSON.parse(unreadable.stderr).code, "COLLECTION_UNAVAILABLE");
  assert.equal(attempts.length, finalAttemptCount);
  assert.equal(await readFile(queueFile, "utf8"), corrupt);
  await assert.rejects(readFile(lockFile), { code: "ENOENT" });
});
