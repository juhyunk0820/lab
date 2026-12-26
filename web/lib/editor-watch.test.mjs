import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// The database is a fixture; only the order of check, record and alert is under test.
const key = "lab.test.editor-watch";
const db = globalThis[Symbol.for(key)] = { services: [], projects: [], events: {}, observed: [], sent: [], settings: undefined };
const fixture = `const db=globalThis[Symbol.for(${JSON.stringify(key)})];
  export const listServiceChecks=async()=>db.services;
  export const listCatalog=async()=>db.projects;
  export const observeService=async(id,url,ok)=>{db.observed.push([id,ok]);return db.events[id]??{}};
  export const readAlertSettings=async()=>db.settings;
  export const recordAlert=async ok=>{db.sent.push(ok)};`;
registerHooks({ resolve: (name, context, next) => name === "./catalog-editor-db" ? { url: "data:text/javascript," + encodeURIComponent(fixture), shortCircuit: true }
  : next(/^\.\/[a-z-]+$/.test(name) ? name + ".ts" : name, context) });
const { checkReadmes, checkServices, readmeChanged } = await import("./editor-watch.ts");

test("an alert is sent only for a change and only when an address is saved", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => { calls.push([String(url), init.method ?? "GET", init.body]); return new Response(null, { status: String(url).includes("down") ? 503 : 200 }); });
  db.services = [{ id: "a", url: "http://up.test/" }, { id: "b", url: "http://down.test/" }];
  await checkServices();
  assert.deepEqual(db.observed, [["a", true], ["b", false]]);
  db.events.b = { event: "down", name: "API", since: "2026-12-26T19:00:00Z", at: "2026-12-26T19:01:00Z" };
  await checkServices("b");
  assert.equal(db.sent.length, 0, "no address, no message");
  db.settings = { webhook: "https://ntfy.sh/lab-test" };
  await checkServices("b");
  assert.deepEqual(db.sent, [true]);
  const posts = calls.filter(([, method]) => method === "POST");
  assert.equal(posts.length, 1);
  assert.match(posts[0][2], /API: 응답이 없습니다/);
});

test("a changed README is noticed until the draft holds the new version", async t => {
  const [before, after] = ["a".repeat(40), "b".repeat(40)];
  const links = [{ kind: "github", url: "https://github.com/someone/thing" }];
  const source = { name: "someone/thing", path: "docs/lab.md", sha: before };
  db.projects = [{ id: "p", draft: { links, repository: source } }, { id: "q", draft: { links, repository: { ...source, name: "someone/else" } } }, { id: "r", draft: { links } }];
  const asked = [];
  t.mock.method(globalThis, "fetch", async url => { asked.push(String(url)); return Response.json({ sha: after }); });
  assert.equal(readmeChanged("p", source), false);
  await checkReadmes();
  assert.deepEqual(asked, ["https://api.github.com/repos/someone/thing/contents/docs/lab.md"]);
  assert.equal(readmeChanged("p", source), true);
  assert.equal(readmeChanged("p", { ...source, sha: after }), false);
  assert.equal(readmeChanged("q", source), false);
});
