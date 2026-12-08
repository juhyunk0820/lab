// Run after promotion against the visitor URL. No account, cookies or credentials.
import assert from "node:assert/strict";

const origin = new URL(process.argv[2] ?? "");
assert(origin.protocol === "https:" && !origin.username && !origin.password && origin.href === origin.origin + "/", "Pass the public HTTPS site origin");
const get = (path, method = "GET") => fetch(new URL(path, origin), {
  method, redirect: "manual", signal: AbortSignal.timeout(20_000),
});
const roots = ["/", "/projects", "/blog"];
let html;
for (const path of roots) {
  const response = await get(path);
  assert.equal(response.status, 200, path);
  const text = await response.text();
  const header = text.match(/<header\b[^>]*>[\s\S]*?<\/header>/i)?.[0] ?? "";
  assert(header.includes("Juhkang Lab") && header.includes('href="/"'), `${path}: incorrect shared header`);
  assert(/href="\/login"/.test(header), `${path}: public login navigation missing`);
  assert(!/href="\/admin(?:["/?#])/.test(text) && !text.includes('data-owner-home="true"'), `${path}: owner navigation visible to an anonymous visitor`);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/, `${path}: anonymous and owner pages must not share a cache`);
  if (path === "/") html = text;
}
assert(html.includes("사용자 중심의 프로덕트를 만들고 배포하는 개발자"), "expected Lab introduction missing; confirm the deployed release");
assert(html.includes('id="github-activity"'), "public commit section missing");
const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+?\.(?:js|css))"/g)].map(match => match[1]))];
assert(assets.length > 1, "no application assets found");
for (const path of assets) assert.equal((await get(path, "HEAD")).status, 200, path);
const login = await get("/login");
assert.equal(login.status, 200, "/login");
assert.match(login.headers.get("cache-control") ?? "", /no-store/, "/login");
const loginHtml = await login.text();
assert(/<form\b[^>]*\bmethod="post"[^>]*\baction="\/login\/submit"/.test(loginHtml), "public login must expose the real owner login form");
assert(!/href="\/admin(?:["/?#])/.test(loginHtml), "/login: anonymous visitor sees owner navigation");
for (const path of ["/admin", "/admin/logs"]) {
  const response = await get(path);
  assert.equal(response.status, 401, path);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/, path);
  assert(!/href="\/admin(?:["/?#])/.test(await response.text()), `${path}: anonymous boundary exposes owner navigation`);
}
const denied = ["/health/ready", "/health/live", "/api", "/admin/restart"];
for (const path of denied) assert.equal((await get(path)).status, 404, path);
const commits = [...new Set([...html.matchAll(/href="(https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/commit\/[0-9a-f]{40})"/g)].map(match => match[1]))];
assert(commits.length <= 5, "unexpected public commit count");
assert(commits.every(url => !/^https:\/\/github\.com\/juhyunk0820\/lab\//i.test(url)), "private Lab repository visible");
// Public GitHub may be unavailable; the rest of the site must still work.
console.log(JSON.stringify({ result: "passed", origin: origin.origin, publicPages: roots.length, assets: assets.length, login: 1, ownerProtected: 2, denied: denied.length, visibleCommits: commits.length }));
