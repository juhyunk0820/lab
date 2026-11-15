import { open, rename, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_TRADING_SNAPSHOT_BYTES, parseTradingSnapshot } from "../../web/lib/trading-snapshot.ts";

async function readSnapshot(path) {
  const file = await open(path, "r");
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_TRADING_SNAPSHOT_BYTES) throw new Error("Snapshot file");
    const buffer = Buffer.alloc(MAX_TRADING_SNAPSHOT_BYTES + 1);
    const { bytesRead } = await file.read(buffer);
    return parseTradingSnapshot(buffer.subarray(0, bytesRead).toString("utf8"));
  } finally {
    await file.close();
  }
}

export async function refreshPerformance(source, destination) {
  if (!isAbsolute(source) || !isAbsolute(destination) || resolve(source) === resolve(destination)) throw new Error("Snapshot paths");
  let next;
  try { next = await readSnapshot(source); }
  catch (error) { if (error.code === "ENOENT") return "awaiting-source"; throw error; }
  const prior = await readSnapshot(destination).catch(() => null);
  if (prior) {
    if (next.throughDate < prior.throughDate || Date.parse(next.calculatedAt) < Date.parse(prior.calculatedAt)) return "older-source";
    if (Date.parse(next.calculatedAt) === Date.parse(prior.calculatedAt)) {
      if (JSON.stringify(next) === JSON.stringify(prior)) return "current";
      throw new Error("Conflicting snapshot revision");
    }
  }
  // The scheduled task is the single writer. A completed rename keeps readers
  // on either the previous file or the next one if the host stops mid-refresh.
  const temp = destination + "." + randomUUID() + ".tmp";
  let file;
  try {
    file = await open(temp, "wx", 0o644);
    await file.writeFile(JSON.stringify(next) + "\n", "utf8");
    await file.sync();
    await file.close();
    file = null;
    await rename(temp, destination);
  } finally {
    if (file) await file.close();
    await unlink(temp).catch(() => {});
  }
  return "updated";
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [source, destination, ...extra] = process.argv.slice(2);
  try {
    if (!source || !destination || extra.length) throw new Error("Snapshot arguments");
    console.log(await refreshPerformance(source, destination));
  } catch {
    console.error("Trading performance refresh failed; previous snapshot retained.");
    process.exitCode = 1;
  }
}
