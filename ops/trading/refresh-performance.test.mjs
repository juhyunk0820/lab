import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseTradingSnapshot, isTradingSnapshotStale } from "../../web/lib/trading-snapshot.ts";
import { refreshPerformance } from "./refresh-performance.mjs";

const valid = {
  schemaVersion: 1, projectSlug: "personal-trading", environment: "paper", execution: "automatic",
  fromDate: "2026-10-19", throughDate: "2026-11-13", calculatedAt: "2026-11-14T01:00:00.123456Z",
  metrics: { returnPercent: 5.8, maxDrawdownPercent: 3.4, fillCount: 24 },
};

test("only a finished and verified paper-automatic aggregate fits the wire contract", () => {
  const now = Date.parse("2026-11-15T00:00:00Z");
  assert.deepEqual(parseTradingSnapshot(JSON.stringify(valid), now), valid);
  for (const value of [
    { ...valid, environment: "live" }, { ...valid, execution: "manual" }, { ...valid, accountId: "private" },
    { ...valid, metrics: { ...valid.metrics, netPnl: 100 } },
    { ...valid, fromDate: "2026-10-01" }, { ...valid, throughDate: "2026-11-31" },
    { ...valid, calculatedAt: "2026-11-13T14:59:59Z" },
    { ...valid, calculatedAt: "2026-11-15T01:00:00Z" },
  ]) assert.throws(() => parseTradingSnapshot(JSON.stringify(value), now));
  assert.equal(isTradingSnapshotStale(valid, now), false);
  assert.equal(isTradingSnapshotStale(valid, now + 2 * 86400000), true);
  const first = { date: "2026-10-19", returnPercent: -3.4, drawdownPercent: 3.4 };
  const second = { date: "2026-11-13", returnPercent: 5.8, drawdownPercent: 0 };
  const series = { ...valid, series: [first, second] };
  assert.deepEqual(parseTradingSnapshot(JSON.stringify(series), now), series);
  for (const invalid of [[second, first], [first, { ...second, returnPercent: 6 }], [{ ...first, symbol: "private" }, second]]) {
    assert.throws(() => parseTradingSnapshot(JSON.stringify({ ...valid, series: invalid }), now));
  }
});

test("refresh replaces a new revision and preserves the last result on invalid or old input", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lab-trading-test-"));
  const source = join(dir, "export.json");
  const destination = join(dir, "current.json");
  const write = value => writeFile(source, JSON.stringify(value));
  const read = async () => JSON.parse(await readFile(destination, "utf8"));
  const reportDate = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  const calculationDate = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  const initial = {
    ...valid, fromDate: reportDate, throughDate: reportDate, calculatedAt: `${calculationDate}T01:00:00.123456Z`,
  };
  try {
    assert.equal(await refreshPerformance(source, destination), "awaiting-source");
    await write(initial);
    assert.equal(await refreshPerformance(source, destination), "updated");
    assert.equal(await refreshPerformance(source, destination), "current");
    assert.deepEqual(await read(), initial);
    const newer = {
      ...initial, calculatedAt: `${calculationDate}T02:00:00Z`, metrics: { ...initial.metrics, fillCount: 25 },
    };
    await write(newer);
    assert.equal(await refreshPerformance(source, destination), "updated");
    await write(initial);
    assert.equal(await refreshPerformance(source, destination), "older-source");
    await write({ ...newer, profileRef: "private" });
    await assert.rejects(refreshPerformance(source, destination));
    await write({ ...newer, metrics: { ...newer.metrics, fillCount: 26 } });
    await assert.rejects(refreshPerformance(source, destination), /Conflicting/);
    assert.deepEqual(await read(), newer);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
