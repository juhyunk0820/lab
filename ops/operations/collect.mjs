import { realpath, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { describeSource, dockerCommand, loopbackUrl, readSource, relativeToConfig, runtimeSample, verifySource } from "./adapters.mjs";
import { outsideGit, readText } from "./private-files.mjs";
import { MAX_BYTES, integer, isKey, isReceiverError, matches, scopeFields, shape, tokenFormat, uuid } from "./protocol.mjs";
import { QUEUE_LIMIT, addGap, buildEntry, flushQueue, withQueue } from "./queue.mjs";

const POLL_MS = 60_000;
const MAX_CATCHUP = 5 * POLL_MS;
const SEND_TIMEOUT = 8000;
const iso = (time) => new Date(time).toISOString();
const sourceFailures = ["SOURCE_UNAVAILABLE", "SOURCE_CHANGED", "SOURCE_TRUNCATED", "INVALID_SOURCE_DATA"];

export async function loadCollectorConfig(configFile) {
  const path = await realpath(configFile);
  const config = JSON.parse(await readText(path, MAX_BYTES, { privatePath: true }));
  if (!shape(config, ["receiverUrl", "queueDir", "sources"]) || !Array.isArray(config.sources)
    || !integer(config.sources.length, 1, 64)) throw new Error("INVALID_COLLECTOR_CONFIG");
  const url = loopbackUrl(config.receiverUrl);
  if (url.pathname !== "/") throw new Error("INVALID_RECEIVER_URL");
  const queueDir = await realpath(relativeToConfig(path, config.queueDir));
  await outsideGit(queueDir);
  if (!(await stat(queueDir)).isDirectory()) throw new Error("INVALID_QUEUE_DIRECTORY");
  const refs = new Set();
  const bindings = new Set();
  const sources = config.sources.map((raw) => {
    if (!shape(raw, [...scopeFields, "selector"], ["attestTokenFile", "ingestTokenFile", "bindingId", "bindingGeneration"])
      || (!raw.attestTokenFile && !raw.ingestTokenFile)
      || (raw.ingestTokenFile ? !matches(uuid, raw.bindingId) || !integer(raw.bindingGeneration, 1, 2_147_483_647)
        : Object.hasOwn(raw, "bindingId") || Object.hasOwn(raw, "bindingGeneration"))
      || refs.has(raw.selectorRef) || bindings.has(raw.bindingId)) throw new Error("INVALID_COLLECTOR_SOURCE");
    const source = describeSource(raw, dirname(path));
    refs.add(raw.selectorRef);
    if (raw.bindingId) bindings.add(raw.bindingId);
    return { ...source, bindingId: raw.bindingId, bindingGeneration: raw.bindingGeneration,
      ...(raw.attestTokenFile && { attestTokenFile: relativeToConfig(path, raw.attestTokenFile) }),
      ...(raw.ingestTokenFile && { ingestTokenFile: relativeToConfig(path, raw.ingestTokenFile) }) };
  });
  return { url, queueDir, sources };
}

async function readToken(path) {
  const token = (await readText(path, 256, { privatePath: true })).trim();
  if (!matches(tokenFormat, token)) throw new Error("INVALID_CREDENTIAL_FILE");
  return token;
}

export async function sendCommand(url, action, token, body, configDigest, request = fetch) {
  try {
    const response = await request(new URL("/v1/" + action, url), {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(SEND_TIMEOUT),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "X-Lab-Ops-Config-Digest": configDigest }, body,
    });
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 4096) return { ok: false, code: "RECEIVER_UNAVAILABLE" };
      chunks.push(chunk);
    }
    const result = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    if (response.status === 200 && result.ok === true) return result;
    if (shape(result, ["ok", "code"]) && result.ok === false && isReceiverError(response.status, result.code)) return result;
  } catch {
    // Preserve the queued bytes through connection failures and unreadable responses.
  }
  return { ok: false, code: "RECEIVER_UNAVAILABLE" };
}

function validIngestReceipt(result, entry) {
  return shape(result, ["ok", "batchId", "batchKey", "receivedAt", "insertedCount", "dedupedCount"])
    && result.ok === true && matches(uuid, result.batchId) && result.batchKey === entry.batchKey
    && typeof result.receivedAt === "string" && Number.isFinite(Date.parse(result.receivedAt))
    && integer(result.insertedCount, 0, 100) && integer(result.dedupedCount, 0, 100)
    && result.insertedCount + result.dedupedCount === JSON.parse(entry.body).events.length;
}

export async function collectOnce(config, source, deps) {
  const path = join(config.queueDir, source.bindingId + ".json");
  return withQueue(path, source, async (state, persist) => {
    let token;
    try {
      token = await readToken(source.ingestTokenFile);
    } catch {
      // Acquisition continues into the local queue if the credential is temporarily unreadable.
    }
    const send = async (entry) => {
      if (!token) return { ok: false, code: "UNAUTHORIZED" };
      const result = await sendCommand(config.url, "ingest", token, entry.body, source.descriptor.configDigest, deps.fetch);
      if (result.ok && !validIngestReceipt(result, entry)) return { ok: false, code: "RECEIVER_UNAVAILABLE" };
      return result;
    };
    const first = await flushQueue(state, persist, source, send, deps.clock);
    if (first.blocked) return first;
    const now = deps.clock();
    const to = iso(now - 250);
    let from = state.cursor ?? iso(now - POLL_MS);
    const probe = source.descriptor.sourceKind === "probe";
    if (from >= to) return first;
    if (state.entries.length >= (deps.queueLimit ?? QUEUE_LIMIT)) {
      addGap(state, from, to, "QUEUE_FULL");
      state.cursor = to;
      await persist();
      return { acknowledged: first.acknowledged, retry: true, coverage: "unknown" };
    }
    if (!probe && Date.parse(from) < now - MAX_CATCHUP) {
      const boundary = iso(now - MAX_CATCHUP);
      addGap(state, from, boundary, "MISSED_POLL");
      from = boundary;
    }
    if (["app", "deploy"].includes(source.descriptor.sourceKind) && state.cursor) {
      from = iso(Math.max(now - MAX_CATCHUP, Date.parse(from) - POLL_MS));
    }
    let result;
    let entry;
    try {
      result = await readSource(source, from, to, deps, state.instance);
      if (probe && state.cursor && Date.parse(result.from) - Date.parse(state.cursor) > 2 * POLL_MS) {
        addGap(state, state.cursor, result.from, "MISSED_POLL");
      }
      entry = buildEntry(source, result.from ?? from, result.to ?? to, Math.max(deps.clock(), Date.parse(result.to ?? to)), result);
    } catch (error) {
      const code = error.code;
      const invalidData = error instanceof SyntaxError || code === "ERR_ENCODING_INVALID_ENCODED_DATA"
        || (typeof code === "string" && code.startsWith("INVALID_"));
      const reason = sourceFailures.includes(error.message) ? error.message
        : invalidData ? "INVALID_SOURCE_DATA" : "SOURCE_UNAVAILABLE";
      entry = buildEntry(source, from, to, Math.max(deps.clock(), Date.parse(to)), { gapReason: reason, failed: true });
    }
    state.entries.push(entry);
    state.cursor = entry.to;
    if (result?.instance) state.instance = result.instance;
    await persist();
    const next = first.retry ? { acknowledged: 0, retry: true } : await flushQueue(state, persist, source, send, deps.clock);
    return { ...next, acknowledged: first.acknowledged + next.acknowledged, coverage: JSON.parse(entry.body).coverage };
  });
}

async function main() {
  const [mode, selectorRef, ...extra] = process.argv.slice(2);
  if (extra.length || !["describe", "attest", "once", "watch", "runtime"].includes(mode)
    || (selectorRef !== undefined && !isKey(selectorRef)) || (["attest", "runtime"].includes(mode) && !selectorRef)) {
    throw new Error("USAGE");
  }
  const config = await loadCollectorConfig(process.env.LAB_OPS_COLLECTOR_CONFIG_FILE);
  const selected = config.sources.filter((source) => !selectorRef || source.descriptor.selectorRef === selectorRef);
  if (selected.length === 0) throw new Error("SELECTOR_NOT_FOUND");
  if (mode === "describe") {
    console.log(JSON.stringify(selected.map((source) => source.descriptor)));
    return;
  }
  const deps = { clock: Date.now, fetch, docker: dockerCommand };
  if (mode === "runtime") {
    const source = selected[0];
    if (!source.ingestTokenFile) throw new Error("NO_ACTIVE_CREDENTIAL");
    const token = await readToken(source.ingestTokenFile);
    const sample = await runtimeSample(source, deps);
    const body = JSON.stringify({ ...sample, bindingGeneration: source.bindingGeneration });
    const receipt = await sendCommand(config.url, "runtime", token, body, source.descriptor.configDigest, deps.fetch);
    if (!shape(receipt, ["ok"]) || receipt.ok !== true) throw new Error("RUNTIME_REJECTED");
    console.log(JSON.stringify({ ok: true, state: sample.state }));
    return;
  }
  if (mode === "attest") {
    const source = selected[0];
    const token = await readToken(source.attestTokenFile);
    await verifySource(source, deps);
    const result = await sendCommand(config.url, "attest", token, "{}", source.descriptor.configDigest);
    if (result.ok !== true || !matches(uuid, result.sourceId) || !matches(uuid, result.bindingId)
      || !integer(result.generation, 1, 2_147_483_647) || !["active", "candidate"].includes(result.state)
      || typeof result.verifiedAt !== "string" || !Number.isFinite(Date.parse(result.verifiedAt))) {
      throw new Error("ATTEST_FAILED");
    }
    console.log(JSON.stringify({ ok: true, sourceId: result.sourceId, bindingId: result.bindingId,
      generation: result.generation, state: result.state, verifiedAt: new Date(result.verifiedAt).toISOString() }));
    return;
  }
  const sources = selected.filter((source) => source.ingestTokenFile);
  if (!sources.length) throw new Error("NO_ACTIVE_CREDENTIAL");
  const stop = new AbortController();
  if (mode === "watch") {
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => stop.abort());
  }
  do {
    const started = Date.now();
    let failed = false;
    for (const source of sources) {
      if (stop.signal.aborted) break;
      try {
        const result = await collectOnce(config, source, deps);
        console.log(JSON.stringify({ selectorRef: source.descriptor.selectorRef, ...result }));
        failed ||= Boolean(result.retry || result.blocked || result.coverage === "unknown" || result.coverage === "partial");
      } catch {
        console.error(JSON.stringify({ selectorRef: source.descriptor.selectorRef, code: "COLLECTION_UNAVAILABLE" }));
        failed = true;
      }
    }
    if (mode === "once") {
      if (failed) process.exitCode = 1;
    } else if (!stop.signal.aborted) {
      try {
        await sleep(Math.max(1000, POLL_MS - (Date.now() - started)), undefined, { signal: stop.signal });
      } catch (error) {
        if (error.name !== "AbortError") throw error;
      }
    }
  } while (mode === "watch" && !stop.signal.aborted);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => {
    console.error("LAB_OPS_COLLECTOR_FAILED");
    process.exitCode = 1;
  });
}
