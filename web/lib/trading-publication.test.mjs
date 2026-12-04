import assert from "node:assert/strict";
import { mkdtemp, mkdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { MAX_TRADING_PUBLICATION_BYTES, parseTradingPublication, TRADING_PUBLICATION_PATH } from "./trading-publication.ts";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/public-catalog") return {
      url: "data:text/javascript,export const getPublicCatalog = async () => globalThis.tradingPublicCatalogFixture;",
      shortCircuit: true,
    };
    if (specifier.startsWith("@/lib/")) return next(new URL(`${specifier.slice(6)}.ts`, import.meta.url).href, context);
    try { return next(specifier, context); } catch (error) {
      if (specifier.startsWith(".") && error.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});
const { readTradingPublication, readTradingSnapshot, tradingPublicationConfigured } = await import("./trading-snapshot-node.ts");
const { GET, HEAD } = await import("../app/projects/personal-trading/performance/route.ts");
hook.deregister();

const publishedAt = "2026-11-13T09:00:01.000000Z";
const slot = "2026-11-13T09:00:00.000000Z";
const stamp = Date.parse(publishedAt);
const through = "2026-11-12";
const publication = {
  schemaVersion: 2, projectSlug: "personal-trading", environment: "paper", status: "verified", revision: 7,
  portfolioId: `paper-${"a".repeat(32)}`, scheduledFor: slot, calculatedAt: "2026-11-13T02:00:00.000000Z", publishedAt,
  report: {
    method: "account_no_external_flows_v1", fromDate: through, throughDate: through, activityStatus: "fills",
    metrics: { openingCash: "1000", openingEquity: "1000", cash: "898", equity: "1000", netPnl: "0",
      returnPercent: "0", maxDrawdownPercent: "0", excessReturnPercent: "-1", fillCount: 1, filledOrderCount: 1 },
    benchmark: { id: "KOSPI", kind: "price_index", fromDate: "2026-11-11", throughDate: through, returnPercent: "1" },
    series: [{ date: through, equity: "1000", returnPercent: "0", drawdownPercent: "0", benchmarkReturnPercent: "1" }],
    holdings: [{ symbol: "005930", quantity: "1", closePrice: "102", marketValue: "102", valuationDate: through,
      acquisitionCost: "102", weightPercent: "10.2", horizon: "short-term" }],
    fills: [{ id: `fill_${"1".repeat(32)}`, date: through, executedAt: "2026-11-12T03:00:00.000000Z", side: "buy",
      symbol: "005930", quantity: "1", price: "100", amount: "100", fee: "1", tax: "1", costs: "2", netCashFlow: "-102",
      origin: "automatic", strategyId: "kr_market_ai_v1", horizon: "short-term", reasonCode: "PAPER_AUTO_AI_BUY" }],
    groups: [{ origin: "automatic", strategyId: "kr_market_ai_v1", horizon: "short-term", fillCount: 1, netTradedCashFlow: "-102" }],
    detailCoverage: { fillsFromDate: through, fillsThroughDate: through, fillCount: 1, totalFillCount: 1 },
    names: { "005930": "삼성전자" },
  },
};
const revoked = { ...publication, status: "revoked", revision: 8, scheduledFor: null, calculatedAt: null, report: null };
const previous = { schemaVersion: 1, projectSlug: "personal-trading", environment: "paper", execution: "automatic",
  fromDate: through, throughDate: through, calculatedAt: "2026-11-13T02:00:00.000000Z",
  metrics: { returnPercent: 0, maxDrawdownPercent: 0, fillCount: 1 } };

test("v2 accepts reconciled holdings, controlled decision code, zero fills and a reportless revocation", () => {
  assert.deepEqual(parseTradingPublication(JSON.stringify(publication), stamp), publication);
  assert.deepEqual(parseTradingPublication(JSON.stringify(revoked), stamp), revoked);
  const empty = structuredClone(publication);
  empty.report.fills = [];
  empty.report.groups = [];
  empty.report.holdings = [];
  empty.report.names = {};
  Object.assign(empty.report.metrics, { fillCount: 0, filledOrderCount: 0, cash: "1000" });
  empty.report.detailCoverage = { fillsFromDate: null, fillsThroughDate: null, fillCount: 0, totalFillCount: 0 };
  empty.report.activityStatus = "complete_zero_fills";
  assert.deepEqual(parseTradingPublication(JSON.stringify(empty), stamp), empty);
});

test("strict v2 rejects unauthorized fields, misdated evidence, inconsistent amounts and oversized content", () => {
  for (const spoil of [
    data => { data.secret = "private"; },
    data => { data.status = "revoked"; },
    data => { data.revision = Number.MAX_SAFE_INTEGER + 1; },
    data => { data.scheduledFor = "2026-11-13T08:00:00.000000Z"; },
    data => { data.calculatedAt = "2026-11-13T09:00:00.000001Z"; },
    data => { data.calculatedAt = "2026-11-12T04:00:00.000000Z"; },
    data => { data.report.series[0].benchmarkReturnPercent = "12"; },
    data => { data.report.holdings[0].weightPercent = "10.20000001"; },
    data => { data.report.holdings[0].symbol += "\n"; },
    data => { data.report.fills[0].executedAt = "2026-11-12T16:00:00.000000Z"; },
    data => { data.report.fills[0].fee = "1.00"; },
    data => { data.report.fills[0].reasonCode = "<script>alert(0)</script>"; },
    data => { data.report.fills[0].reasonCode = "PAPER_AUTO_AI_SELL"; },
    data => { data.report.fills[0].brokerOrderId = "123"; },
    data => { data.report.groups[0].netTradedCashFlow = "-103"; },
    data => { data.report.detailCoverage.totalFillCount = 2; },
    data => { data.report.names["123456"] = "프로젝트"; },
    data => { data.report.names["005930"] = "<b>프로젝트</b>"; },
    data => { data.report.names["005930"] = "삼성전자\u202e"; },
  ]) {
    const data = structuredClone(publication);
    spoil(data);
    assert.throws(() => parseTradingPublication(JSON.stringify(data), stamp));
  }
  assert.throws(() => parseTradingPublication(JSON.stringify(publication), stamp - 5 * 60_000 - 1));
  assert.throws(() => parseTradingPublication(" ".repeat(MAX_TRADING_PUBLICATION_BYTES) + JSON.stringify(publication), stamp));
});

test("mount is authoritative, public reads freshly recheck both gates and revocation hides every payload", async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), "lab-publication-source-test-"));
  const v1 = join(temporary, "comparison");
  const v2 = join(temporary, "lab-export", "public");
  await mkdir(v1);
  await mkdir(v2, { recursive: true });
  const current = join(v2, "current.json");
  const keys = ["LAB_TRADING_SNAPSHOT_DIR", "LAB_TRADING_PUBLICATION_DIR", "LAB_TRADING_PUBLIC_METRICS"];
  const env = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const originalClock = Date.now;
  Date.now = () => stamp;
  t.after(async () => {
    Date.now = originalClock;
    delete globalThis.tradingPublicCatalogFixture;
    for (const key of keys) if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key];
    // This is only the temporary directory allocated to this test.
    await rm(temporary, { recursive: true, force: true });
  });
  const serve = (query = "") => GET(new Request(`https://lab.example${TRADING_PUBLICATION_PATH}${query}`));
  const checkPrivate = response => assert.match(response.headers.get("Cache-Control"), /^private, no-store/);
  const install = async value => {
    const temp = join(v2, "next-fixture.json");
    await writeFile(temp, JSON.stringify(value));
    await rename(temp, current);
  };
  globalThis.tradingPublicCatalogFixture = { available: true, projects: [{ slug: "personal-trading" }] };
  await writeFile(join(v1, "current.json"), JSON.stringify(previous));
  process.env.LAB_TRADING_SNAPSHOT_DIR = v1;
  process.env.LAB_TRADING_PUBLIC_METRICS = "1";
  delete process.env.LAB_TRADING_PUBLICATION_DIR;
  assert.deepEqual(await readTradingSnapshot(false), previous);
  assert.equal((await serve()).status, 404);

  process.env.LAB_TRADING_PUBLICATION_DIR = v2;
  assert.equal(tradingPublicationConfigured(), true);
  assert.equal(await readTradingSnapshot(false), null);
  assert.equal(await (await serve()).json(), null);
  await install(publication);
  process.env.LAB_TRADING_PUBLIC_METRICS = "0";
  assert.equal((await serve()).status, 404);
  assert.equal(await readTradingPublication(false), null);
  assert.deepEqual(await readTradingPublication(true), publication);
  process.env.LAB_TRADING_PUBLIC_METRICS = "1";
  const response = await serve();
  checkPrivate(response);
  assert.deepEqual(await response.json(), publication);
  const same = `?revision=${publication.revision}&portfolio=${publication.portfolioId}`;
  const unchanged = await serve(same);
  checkPrivate(unchanged);
  assert.equal(unchanged.status, 204);
  assert.equal((await serve(same + "&filename=current.json")).status, 400);
  assert.equal(await (await HEAD(new Request(`https://lab.example${TRADING_PUBLICATION_PATH}`, { method: "HEAD" }))).text(), "");
  globalThis.tradingPublicCatalogFixture.projects = [];
  const hidden = await serve(same);
  checkPrivate(hidden);
  assert.equal(hidden.status, 404);
  assert.equal(await hidden.text(), "");
  globalThis.tradingPublicCatalogFixture.projects = [{ slug: "personal-trading" }];
  await install(revoked);
  assert.deepEqual(await (await serve(same)).json(), revoked);
  await writeFile(current, Buffer.alloc(MAX_TRADING_PUBLICATION_BYTES + 1));
  assert.equal(await (await serve()).json(), null);
  await writeFile(current, "invalid json");
  assert.equal(await (await serve()).json(), null);
  assert.equal(await readTradingSnapshot(true), null);

  // Windows accounts without symlink privilege still exercise the byte and malformed-file guards above.
  await rm(current);
  try { await symlink(join(v1, "current.json"), current, "file"); } catch (error) {
    if (error.code === "EPERM" && process.platform === "win32") return;
    throw error;
  }
  assert.equal(await readTradingPublication(true), null);
});
