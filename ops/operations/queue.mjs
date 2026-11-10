import { randomUUID } from "node:crypto";
import { open, rename, rm } from "node:fs/promises";
import { hostname } from "node:os";
import { dirname } from "node:path";
import { readText } from "./private-files.mjs";
import { DAY, MAX_BYTES, validateBatch } from "./protocol.mjs";

export const QUEUE_LIMIT = 32;
const GAP_LIMIT = 32;
const DISABLED = new Set(["BINDING_SCOPE_MISMATCH", "BINDING_NOT_FOUND", "BINDING_INACTIVE", "PROJECT_ARCHIVED"]);
const REJECTED = new Set(["INVALID_JSON", "INVALID_INPUT", "INVALID_BATCH", "INVALID_EVENT",
  "BATCH_CONFLICT", "OCCURRENCE_CONFLICT", "UNSUPPORTED_SCHEMA", "BATCH_TOO_LARGE"]);

async function save(path, state) {
  const temporary = path + "." + randomUUID() + ".tmp";
  try {
    const file = await open(temporary, "wx", 0o600);
    try {
      await file.writeFile(JSON.stringify(state));
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temporary, path);
    if (process.platform !== "win32") {
      const directory = await open(dirname(path), "r");
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
    }
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function withQueue(path, source, work) {
  const lockPath = path + ".lock";
  let lock;
  try {
    lock = await open(lockPath, "wx", 0o600);
  } catch (error) {
    // An existing marker requires an operator to quiesce all writers before removal.
    if (error.code === "EEXIST") throw new Error("QUEUE_LOCKED");
    throw error;
  }
  try {
    await lock.writeFile(JSON.stringify({ host: hostname(), pid: process.pid, acquiredAt: new Date().toISOString() }) + "\n");
    let state;
    try {
      state = JSON.parse(await readText(path, (QUEUE_LIMIT + 1) * MAX_BYTES * 2, { exactPath: true }));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      state = { version: 1, digest: source.descriptor.configDigest, generation: source.bindingGeneration,
        cursor: null, instance: null, entries: [], gaps: [], report: null };
    }
    if (state.version !== 1 || state.digest !== source.descriptor.configDigest || state.generation !== source.bindingGeneration
      || !Array.isArray(state.entries) || !Array.isArray(state.gaps)) {
      throw new Error("QUEUE_CONFIG_MISMATCH");
    }
    return await work(state, () => save(path, state));
  } finally {
    await lock.close();
    await rm(lockPath, { force: true });
  }
}

export function addGap(state, from, to, reason) {
  if (from >= to) return;
  const sameReason = state.gaps.findLast((gap) => gap.reason === reason && from <= gap.to && to >= gap.from);
  if (sameReason) {
    sameReason.from = [sameReason.from, from].sort()[0];
    sameReason.to = [sameReason.to, to].sort()[1];
  } else {
    state.gaps.push({ from, to, reason });
  }
  if (state.gaps.length > GAP_LIMIT) {
    // A conservative envelope preserves the affected span when individual gaps no longer fit.
    state.gaps = [{
      from: state.gaps.map((gap) => gap.from).sort()[0],
      to: state.gaps.map((gap) => gap.to).sort().at(-1),
      reason: "SOURCE_TRUNCATED",
    }];
  }
}

export function buildEntry(source, from, to, collected, { events = [], coverage, gapReason, failed = false }) {
  const batch = {
    schemaVersion: 1, batchKey: randomUUID(), bindingGeneration: source.bindingGeneration,
    collectedAt: new Date(collected).toISOString(), windowFrom: from, windowTo: to,
    attemptResult: failed ? "failed" : gapReason ? "partial" : "ok",
    coverage: failed ? "unknown" : gapReason ? "partial" : coverage ?? "best_effort",
    ...(gapReason && { gapReason }), events,
  };
  validateBatch(batch, { ...source.descriptor, bindingGeneration: source.bindingGeneration }, collected);
  const body = JSON.stringify(batch);
  if (Buffer.byteLength(body) > MAX_BYTES) throw new Error("BATCH_TOO_LARGE");
  return { from, to, collected, batchKey: batch.batchKey, body };
}

function expire(state, now) {
  const expired = state.entries.filter((entry) => now - entry.collected >= DAY);
  state.entries = state.entries.filter((entry) => now - entry.collected < DAY);
  for (const entry of expired) addGap(state, entry.from, entry.to, "QUEUE_EXPIRED");
  if (state.report && now - state.report.collected >= DAY) {
    const { from, to, reason } = state.report;
    addGap(state, from, to, reason);
    state.report = null;
  }
  return expired.length > 0;
}

export async function flushQueue(state, persist, source, send, clock) {
  if (state.disabled) return { acknowledged: 0, blocked: state.disabled };
  const now = clock();
  const reportBefore = state.report;
  if (expire(state, now) || reportBefore !== state.report) await persist();
  let acknowledged = 0;
  let retry = false;
  while (state.gaps.length || state.report || state.entries.length) {
    if (!state.report && state.gaps.length) {
      const gap = state.gaps.shift();
      state.report = {
        ...buildEntry(source, gap.from, gap.to, Math.max(clock(), Date.parse(gap.to)), { gapReason: gap.reason, failed: true }),
        reason: gap.reason,
      };
      await persist();
    }
    const entry = state.report ?? state.entries[0];
    const result = await send(entry);
    if (result.ok) {
      if (state.report) state.report = null;
      else state.entries.shift();
      await persist();
      acknowledged++;
      continue;
    }
    if (DISABLED.has(result.code) || (state.report && REJECTED.has(result.code))) {
      state.disabled = result.code;
      await persist();
      return { acknowledged, blocked: state.disabled };
    }
    if (state.report && result.code === "BATCH_EXPIRED") {
      const { from, to, reason } = state.report;
      addGap(state, from, to, reason);
      state.report = null;
      await persist();
      return { acknowledged, retry: true };
    }
    const reason = result.code === "BATCH_EXPIRED" || result.code === "EVENT_EXPIRED" ? "QUEUE_EXPIRED"
      : result.code === "STORAGE_LIMIT" ? "STORAGE_LIMIT" : REJECTED.has(result.code) ? "BATCH_REJECTED" : null;
    if (!state.report && reason) {
      state.entries.shift();
      addGap(state, entry.from, entry.to, reason);
      await persist();
      continue;
    }
    retry = true;
    break;
  }
  return { acknowledged, retry };
}
