import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { KIS_SHOWCASE_EXAMPLE } from "./kis-showcase-example.ts";

registerHooks({ resolve: (name, context, next) => next(/^\.\/kis-[a-z]+$/.test(name) ? name + ".ts" : name, context) });

test("visitors share one read, and a failed read is retried soon", async t => {
  const folder = await mkdtemp(join(tmpdir(), "lab-kis-"));
  t.after(() => rm(folder, { recursive: true }));
  process.env.LAB_KIS_REPORT_TOKEN_FILE = join(folder, "token");
  await writeFile(process.env.LAB_KIS_REPORT_TOKEN_FILE, "a".repeat(64));
  let now = 1_800_000_000_000;
  t.mock.method(Date, "now", () => now);
  const warnings = [];
  t.mock.method(console, "warn", line => warnings.push(line));
  let answer = () => { throw new TypeError("secret detail", { cause: { code: "ECONNREFUSED" } }); };
  let reads = 0;
  t.mock.method(globalThis, "fetch", async () => { reads++; await new Promise(resolve => setTimeout(resolve, 20)); return answer(); });
  const { readKisShowcase } = await import("./kis-desk-node.ts");

  assert.equal(await readKisShowcase(), null);
  assert.equal(await readKisShowcase(), null);
  assert.equal(reads, 1, "a failing server is not asked again at once");
  now += 21_000;
  answer = () => Response.json({ showcase: KIS_SHOWCASE_EXAMPLE });
  const seen = await Promise.all([readKisShowcase(), readKisShowcase(), readKisShowcase()]);
  assert.equal(reads, 2);
  assert.ok(seen.every(item => item?.live), "everyone who arrives during the read gets real values");
  assert.deepEqual(warnings, ["KIS summary unavailable: ECONNREFUSED"]);
  now += 6 * 60_000;
  answer = () => new Response(null, { status: 503 });
  assert.equal((await readKisShowcase())?.live, true, "the last real values stay");
});
