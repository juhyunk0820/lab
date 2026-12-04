import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { MAX_TRADING_PUBLICATION_BYTES, parseTradingPublication } from "./trading-publication";
import { MAX_TRADING_SNAPSHOT_BYTES, parseTradingSnapshot } from "./trading-snapshot";

export function tradingPublicationConfigured(): boolean {
  return process.env.LAB_TRADING_PUBLICATION_DIR !== undefined;
}

export function publicTradingMetricsEnabled(): boolean {
  return process.env.LAB_TRADING_PUBLIC_METRICS === "1";
}

async function readCurrent<T>(directory: string | undefined, limit: number, parse: (text: string) => T): Promise<T | null> {
  if (!directory || !isAbsolute(directory)) return null;
  try {
    const path = join(directory, "current.json");
    if (!(await lstat(path)).isFile()) return null;
    const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const info = await file.stat();
      if (!info.isFile() || info.size > limit) return null;
      const buffer = Buffer.alloc(info.size + 1);
      let size = 0;
      while (size < buffer.length) {
        const { bytesRead } = await file.read(buffer, size, buffer.length - size, size);
        if (!bytesRead) break;
        size += bytesRead;
      }
      if (size !== info.size) return null;
      return parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size)));
    } finally {
      await file.close();
    }
  } catch {
    return null;
  }
}

export function readTradingSnapshot(preview: boolean) {
  if (tradingPublicationConfigured() || (!preview && !publicTradingMetricsEnabled())) return Promise.resolve(null);
  return readCurrent(process.env.LAB_TRADING_SNAPSHOT_DIR, MAX_TRADING_SNAPSHOT_BYTES, parseTradingSnapshot);
}

export function readTradingPublication(preview: boolean) {
  if (!preview && !publicTradingMetricsEnabled()) return Promise.resolve(null);
  return readCurrent(process.env.LAB_TRADING_PUBLICATION_DIR, MAX_TRADING_PUBLICATION_BYTES, parseTradingPublication);
}
