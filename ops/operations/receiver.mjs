import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readText } from "./private-files.mjs";
import {
  ContractError, MAX_BYTES, digest, hash, integer, isKey, isReceiverDatabaseError, matches, pick, probeCodes, reference,
  scopeFields, shape, timeNano, tokenFormat, uuid, validScope, validateBatch,
} from "./protocol.mjs";

const paths = { "/v1/attest": "attest", "/v1/ingest": "ingest", "/v1/runtime": "runtime" };
const identityFields = [...scopeFields, "targetKey", "configDigest"];

export async function loadReceiverConfig(path) {
  const config = JSON.parse(await readText(path, MAX_BYTES, { privatePath: true }));
  if (!shape(config, ["sources"]) || !Array.isArray(config.sources) || !integer(config.sources.length, 1, 64)) {
    throw new Error("INVALID_RECEIVER_CONFIG");
  }
  const credentials = [];
  const used = new Set();
  for (const source of config.sources) {
    if (!shape(source, identityFields, ["attestTokenFile", "ingestTokenFile", "bindingId", "bindingGeneration",
      "checkKey", "probeCode", "componentKey"])
      || !validScope(source) || !matches(reference, source.targetKey) || !matches(digest, source.configDigest)
      || (!source.attestTokenFile && !source.ingestTokenFile)
      || (source.ingestTokenFile ? !matches(uuid, source.bindingId) || !integer(source.bindingGeneration, 1, 2_147_483_647)
        : Object.hasOwn(source, "bindingId") || Object.hasOwn(source, "bindingGeneration"))
      || (source.sourceKind === "probe" ? !isKey(source.checkKey) || !probeCodes.includes(source.probeCode)
        : Object.hasOwn(source, "checkKey") || Object.hasOwn(source, "probeCode"))
      || (source.sourceKind === "app" ? !isKey(source.componentKey) : Object.hasOwn(source, "componentKey"))) {
      throw new Error("INVALID_RECEIVER_CONFIG");
    }
    for (const action of ["attest", "ingest"]) {
      const tokenFile = source[action + "TokenFile"];
      if (tokenFile === undefined) continue;
      if (typeof tokenFile !== "string" || tokenFile.length === 0) throw new Error("INVALID_RECEIVER_CONFIG");
      const token = (await readText(resolve(dirname(path), tokenFile), 256, { privatePath: true })).trim();
      if (!matches(tokenFormat, token) || used.has(hash(token))) throw new Error("INVALID_RECEIVER_CREDENTIAL");
      const tokenHash = hash(token);
      used.add(tokenHash);
      credentials.push({ action, source, hash: Buffer.from(tokenHash, "hex") });
    }
  }
  return credentials;
}

function authenticate(request, credentials, action) {
  const authorization = request.headersDistinct.authorization ?? [];
  const token = authorization.length === 1 && /^Bearer ([A-Za-z0-9_-]{43,128})$/.exec(authorization[0])?.[1];
  if (!token) throw new ContractError(401, "UNAUTHORIZED");
  const presented = Buffer.from(hash(token), "hex");
  let source;
  for (const credential of credentials) {
    if (timingSafeEqual(credential.hash, presented) && credential.action === action) source = credential.source;
  }
  if (!source) throw new ContractError(401, "UNAUTHORIZED");
  return source;
}

async function readBody(request, limit) {
  const { "content-type": type, "content-encoding": encoding, "content-length": length } = request.headers;
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type ?? "") || encoding !== undefined) {
    throw new ContractError(415, "UNSUPPORTED_MEDIA_TYPE");
  }
  if (length !== undefined && Number(length) > limit) throw new ContractError(413, "BATCH_TOO_LARGE");
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new ContractError(413, "BATCH_TOO_LARGE");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, size);
  try {
    return { bytes, body: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) };
  } catch {
    throw new ContractError(400, "INVALID_JSON");
  }
}

function reply(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    Connection: "close",
  });
  response.end(JSON.stringify(body));
}

function safeReceipt(action, result, body) {
  if (result?.ok === false && isReceiverDatabaseError(result.status, result.code)) {
    throw new ContractError(result.status, result.code);
  }
  if (result?.ok !== true) throw new ContractError(503, "RECEIVER_UNAVAILABLE");
  if (action === "runtime" && shape(result, ["ok"])) return { ok: true };
  const validDate = (value) => typeof value === "string" && /^[0-9TZ+:.\-]{20,35}$/.test(value) && Number.isFinite(Date.parse(value));
  if (action === "attest" && matches(uuid, result.sourceId) && matches(uuid, result.bindingId)
    && integer(result.generation, 1, 2_147_483_647) && ["candidate", "active"].includes(result.state)
    && validDate(result.verifiedAt)) {
    return pick(result, ["ok", "sourceId", "bindingId", "generation", "state", "verifiedAt"]);
  }
  if (action === "ingest" && matches(uuid, result.batchId) && result.batchKey === body.batchKey
    && validDate(result.receivedAt) && integer(result.insertedCount, 0, body.events.length)
    && integer(result.dedupedCount, 0, body.events.length) && result.insertedCount + result.dedupedCount === body.events.length) {
    return pick(result, ["ok", "batchId", "batchKey", "receivedAt", "insertedCount", "dedupedCount"]);
  }
  throw new ContractError(503, "RECEIVER_UNAVAILABLE");
}

export function createReceiver({ credentials, command, clock = Date.now, catalogRuntime = false }) {
  let pending = 0;
  const server = createServer({ maxHeaderSize: 4096, headersTimeout: 5000, requestTimeout: 10_000 }, async (request, response) => {
    if (request.method === "GET" && request.url === "/health/live") {
      reply(response, 200, { ok: true });
      return;
    }
    const action = Object.hasOwn(paths, request.url) && paths[request.url];
    if (!action || request.method !== "POST" || (action === "runtime" && !catalogRuntime)) {
      reply(response, 404, { ok: false, code: "NOT_FOUND" });
      return;
    }
    if (pending >= 8) {
      reply(response, 503, { ok: false, code: "RECEIVER_UNAVAILABLE" });
      return;
    }
    pending++;
    try {
      if (request.headers.origin !== undefined) throw new ContractError(403, "ORIGIN_NOT_ALLOWED");
      const source = authenticate(request, credentials, action === "runtime" ? "ingest" : action);
      const declaredDigest = request.headersDistinct["x-lab-ops-config-digest"];
      if ((declaredDigest || action === "runtime") && (declaredDigest?.length !== 1 || declaredDigest[0] !== source.configDigest)) {
        throw new ContractError(403, "CONFIG_DIGEST_MISMATCH");
      }
      const { bytes, body } = await readBody(request, action === "ingest" ? MAX_BYTES : 1024);
      let input;
      if (action === "attest") {
        if (!shape(body, [])) throw new ContractError(400, "INVALID_INPUT");
        input = { action, ...pick(source, identityFields) };
      } else if (action === "runtime") {
        if (source.sourceKind !== "docker") throw new ContractError(403, "BINDING_SCOPE_MISMATCH");
        const fields = ["bindingGeneration", "containerId", "state", "observedAt"];
        const observed = timeNano(body?.observedAt);
        const now = BigInt(clock()) * 1_000_000n;
        if (!shape(body, fields) || !matches(digest, body.containerId) || !["running","stopped","unhealthy"].includes(body.state)
          || observed === null || observed > now || observed <= now - 120_000_000_000n) {
          throw new ContractError(400, "INVALID_INPUT");
        }
        if (body.bindingGeneration !== source.bindingGeneration) throw new ContractError(409, "BINDING_INACTIVE");
        input = { action, ...pick(source, ["bindingId", "hostKey", "configDigest"]), ...pick(body, fields) };
      } else {
        validateBatch(body, source, clock());
        input = { action, ...pick(source, ["bindingId", "hostKey", "configDigest"]), requestDigest: hash(bytes), batch: body };
      }
      const result = await command(input);
      reply(response, 200, safeReceipt(action, result, body));
    } catch (error) {
      const failure = error instanceof ContractError ? error : new ContractError(503, "RECEIVER_UNAVAILABLE");
      if (!response.destroyed) reply(response, failure.status, { ok: false, code: failure.code });
    } finally {
      pending--;
    }
  });
  server.maxConnections = 32;
  server.setTimeout(10_000, (socket) => socket.destroy());
  server.on("checkContinue", (_request, response) => reply(response, 417, { ok: false, code: "EXPECTATION_FAILED" }));
  return server;
}

async function main() {
  const port = Number(process.env.LAB_OPS_RECEIVER_PORT);
  const bind = process.env.LAB_OPS_RECEIVER_BIND ?? "127.0.0.1";
  if (!integer(port, 1, 65535) || !["127.0.0.1", "0.0.0.0"].includes(bind)) throw new Error("INVALID_LISTENER");
  const credentials = await loadReceiverConfig(process.env.LAB_OPS_RECEIVER_CONFIG_FILE);
  const connectionString = (await readText(process.env.LAB_OPS_RECEIVER_DB_URL_FILE, 4096, { privatePath: true })).trim();
  if (!/^postgres(?:ql)?:\/\//.test(connectionString)) throw new Error("INVALID_DATABASE_CONFIG");
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString, max: 4, connectionTimeoutMillis: 2500, statement_timeout: 5000, query_timeout: 6000 });
  pool.on("error", () => console.error("LAB_OPS_RECEIVER_DB_UNAVAILABLE"));
  const server = createReceiver({ credentials, catalogRuntime: process.env.LAB_OPS_RECEIVER_CATALOG_RUNTIME === "1", command: async (input) => {
    const sql = input.action === "runtime" ? "SELECT ops.catalog_runtime_command($1::jsonb) AS result"
      : "SELECT ops.receiver_command($1::jsonb) AS result";
    const result = await pool.query(sql, [JSON.stringify(input)]);
    return result.rows[0]?.result;
  } });
  server.on("error", () => {
    console.error("LAB_OPS_RECEIVER_LISTEN_FAILED");
    process.exitCode = 1;
    void pool.end();
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => server.close(() => void pool.end()));
  }
  server.listen(port, bind, () => console.log("LAB_OPS_RECEIVER_LISTENING"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => {
    console.error("LAB_OPS_RECEIVER_STARTUP_FAILED");
    process.exitCode = 1;
  });
}
