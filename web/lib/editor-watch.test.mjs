import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// The database is a fixture; only the order of check, record and alert is under test.
const key = "lab.test.editor-watch";
const db = globalThis[Symbol.for(key)] = { services: [], projects: [], pending: [], observed: [], results: [], settings: undefined };
const fixture = `const db=globalThis[Symbol.for(${JSON.stringify(key)})];
  export const listServiceChecks=async()=>db.services;
  export const listCatalog=async()=>db.projects;
  export const observeService=async(id,url,ok)=>{db.observed.push([id,ok])};
  export const readAlertSettings=async()=>db.settings;
  export const listPendingAlerts=async()=>[...db.pending];
  export const recordAlert=async(webhook,ok,alert)=>{db.results.push([webhook,ok,alert.id]);if(ok)db.pending=db.pending.filter(item=>item.id!==alert.id)};`;
registerHooks({ resolve: (name, context, next) => name === "./catalog-editor-db" ? { url: "data:text/javascript," + encodeURIComponent(fixture), shortCircuit: true }
  : next(/^\.\/[a-z-]+$/.test(name) ? name + ".ts" : name, context) });
const { checkReadmes, checkServices, deliverAlerts, readmeChanged } = await import("./editor-watch.ts");

test("every service is asked and its answer stored", async t => {
  t.mock.method(globalThis, "fetch", async url => new Response(null, { status: String(url).includes("down") ? 503 : 200 }));
  db.services = [{ id: "a", url: "http://up.test/" }, { id: "b", url: "http://down.test/" }];
  await checkServices();
  assert.deepEqual(db.observed, [["a", true], ["b", false]]);
  await checkServices("b");
  assert.deepEqual(db.observed.slice(2), [["b", false]]);
});

test("a message that could not be sent is sent once the webhook is back", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.parse("2026-12-26T19:02:00Z") });
  let status = 404;
  const posts = [];
  t.mock.method(globalThis, "fetch", async (url, init) => { posts.push(init.body); return new Response(null, { status }); });
  const alert = (id, name) => ({ id, event: "down", name, since: new Date("2026-12-26T19:00:00Z"), at: new Date("2026-12-26T19:01:00Z") });
  db.pending = [alert("1", "API"), alert("2", "웹")];
  await deliverAlerts();
  assert.equal(posts.length, 0, "no address, no message");
  db.settings = { webhook: "https://ntfy.sh/lab-test" };
  await deliverAlerts();
  assert.deepEqual(db.results, [["https://ntfy.sh/lab-test", false, "1"]], "the rest wait after a failure");
  status = 200;
  await deliverAlerts();
  assert.equal(posts.length, 1, "not before the pause is over");
  t.mock.timers.setTime(Date.parse("2026-12-26T19:08:00Z"));
  await deliverAlerts();
  assert.deepEqual(db.results.slice(1).map(([, ok, id]) => [ok, id]), [[true, "1"], [true, "2"]]);
  assert.match(posts[1], /API: 응답이 없습니다/);
  await deliverAlerts();
  assert.equal(posts.length, 3, "each message goes out once");
});

const links = [{ kind: "github", url: "https://github.com/someone/thing" }];
const [before, after, latest] = ["a", "b", "c"].map(letter => letter.repeat(40));
const source = { name: "someone/thing", path: "docs/lab.md", sha: before, importedAt: "2026-12-26T00:00:00.000Z" };

test("a changed README is noticed until the draft holds a newer import", async t => {
  db.projects = [{ id: "p", draft: { links, repository: source } }, { id: "q", draft: { links, repository: { ...source, name: "someone/else" } } }, { id: "r", draft: { links } }];
  const asked = [];
  t.mock.method(globalThis, "fetch", async url => { asked.push(String(url)); return Response.json({ sha: after }); });
  assert.equal(readmeChanged("p", source), false);
  assert.equal(await checkReadmes(), 0);
  assert.deepEqual(asked, ["https://api.github.com/repos/someone/thing/contents/docs/lab.md"]);
  assert.equal(readmeChanged("p", source), true);
  assert.equal(readmeChanged("p", { ...source, sha: latest, importedAt: "2026-12-26T01:00:00.000Z" }), false, "imported after the check");
  assert.equal(readmeChanged("q", source), false);
  await checkReadmes(false);
  assert.equal(asked.length, 1, "a recent answer is not asked for again");
});

test("one unanswered README neither hides the others nor counts as checked", async t => {
  const other = { ...source, path: "README.md" };
  db.projects = [{ id: "s", draft: { links, repository: source } }, { id: "t", draft: { links, repository: other } }];
  let broken = true;
  const asked = [];
  t.mock.method(globalThis, "fetch", async url => {
    asked.push(String(url).split("/").at(-1));
    return broken && String(url).endsWith("lab.md") ? new Response(null, { status: 502 }) : Response.json({ sha: after });
  });
  assert.equal(await checkReadmes(false), 1);
  assert.deepEqual([readmeChanged("s", source), readmeChanged("t", other)], [false, true]);
  broken = false;
  assert.equal(await checkReadmes(false), 0);
  assert.deepEqual(asked, ["lab.md", "README.md", "lab.md"]);
  assert.equal(readmeChanged("s", source), true);
});
