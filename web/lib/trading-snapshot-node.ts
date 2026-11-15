import { open } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { MAX_TRADING_SNAPSHOT_BYTES, parseTradingSnapshot } from "./trading-snapshot";

export async function readTradingSnapshot(preview: boolean) {
  const directory = process.env.LAB_TRADING_SNAPSHOT_DIR;
  if (!directory || !isAbsolute(directory) || (!preview && process.env.LAB_TRADING_PUBLIC_METRICS !== "1")) return null;
  try {
    const file = await open(join(directory, "current.json"), "r");
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > MAX_TRADING_SNAPSHOT_BYTES) return null;
      const buffer = Buffer.alloc(MAX_TRADING_SNAPSHOT_BYTES + 1);
      const { bytesRead } = await file.read(buffer);
      return parseTradingSnapshot(buffer.subarray(0, bytesRead).toString("utf8"));
    } finally {
      await file.close();
    }
  } catch {
    return null;
  }
}
