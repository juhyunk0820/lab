import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// No install/build, live container, real credentials, DB, tunnel or raw logs.
// Only selected source files are copied, never the repository or runtime dirs.
const execute = promisify(execFile);
const repo = fileURLToPath(new URL("../../", import.meta.url));
const directory = await mkdtemp(join(tmpdir(), "lab-public-owner-qa-"));
const prefix = `lab-owner-qa-${randomBytes(6).toString("hex")}`;
const network = `${prefix}-net`;
const edge = `${prefix}-edge`;
const backend = `${prefix}-web`;
const gateway = `${prefix}-gateway`;
// Exercise a long authority as well as exact Host matching. A short fixture
// misses Nginx's map_hash_bucket_size failure with real Quick Tunnel names.
const publicHost = "long-name-for-a-public-owner-fixture.trycloudflare.test";
const publicOrigin = `https://${publicHost}`;
const password = randomBytes(24).toString("base64url");
const username = "qa-owner";
// Linux CI creates a 0700 directory and 0600 synthetic credentials under its
// host UID. Match that UID in the fixture instead of exposing those files.
const fixtureUser = process.platform === "linux" ? `${process.getuid()}:${process.getgid()}` : "node";
let checks = 0;
let createdNetwork = false;
let createdEdge = false;
const containers = [];
function check(value, message) { assert.ok(value, message); checks++; }
async function docker(args) {
  return (await execute("docker", args, { windowsHide: true, timeout: 30_000, maxBuffer: 64 * 1024 })).stdout.trim();
}
const listener = createServer();
await new Promise((accept, reject) => { listener.once("error", reject); listener.listen(0, "127.0.0.1", accept); });
const port = listener.address().port;
await new Promise(accept => listener.close(accept));
const localOrigin = `http://127.0.0.1:${port}`;
// Native HTTP preserves an explicitly supplied Host on every supported Node 24
// patch version; fetch can replace it with the loopback URL's authority.
function request(path, options = {}) {
  return new Promise((accept, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path, method: options.method ?? "GET", headers: { Host: publicHost, ...options.headers }, timeout: 10_000 }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => {
        const headers = new Headers();
        for (const [key, values] of Object.entries(res.headers)) for (const value of Array.isArray(values) ? values : [values]) if (value !== undefined) headers.append(key, value);
        accept(new Response(Buffer.concat(chunks), { status: res.statusCode, headers }));
      });
    });
    req.on("timeout", () => req.destroy(new Error("QA request timeout")));
    req.on("error", reject);
    const body = options.body;
    if (body instanceof ReadableStream) void (async () => { for await (const chunk of body) req.write(chunk); req.end(); })().catch(reject);
    else req.end(body === undefined ? undefined : String(body));
  });
}
function raw(path, headers = {}) {
  return new Promise((accept, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path, headers: { Host: publicHost, ...headers }, timeout: 10_000 }, res => {
      res.resume(); res.on("end", () => accept(res.statusCode));
    });
    req.on("timeout", () => req.destroy(new Error("QA request timeout")));
    req.on("error", reject); req.end();
  });
}
async function csrf() {
  const response = await request("/login");
  assert.equal(response.status, 200, "login form available");
  return (await response.text()).match(/name="csrf" value="([A-Za-z0-9_-]{43})"/)?.[1];
}
function submit(token, headers = {}, options = {}) {
  return request("/login/submit", { method: "POST", headers: { Origin: publicOrigin, "Content-Type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams({ username, password, csrf: token }), ...options });
}
try {
  const files = [
    "web/lib/access.ts", "web/lib/access-node.ts", "web/lib/access-admin.ts", "web/lib/access-html.ts", "web/lib/access-logs.ts",
    "web/lib/access-kis-reports.ts",
    "web/lib/access-projects.ts", "web/lib/ops-project-contract.ts", "web/lib/ops-project-db.ts", "web/lib/ops-project-view.ts",
    "web/lib/owner-console-data.ts", "web/lib/owner-console-core.ts", "web/lib/owner-console-view.ts", "web/lib/owner-console-ui.ts",
    // The owner home and the usage page. Their data module (the graph, the catalog) is left out on purpose: the pages must still open and say so.
    "web/lib/owner-home-view.ts", "web/lib/owner-home-ui.ts", "web/lib/owner-usage-view.ts", "web/lib/lab-usage.ts",
    "web/lib/studio-shell.ts", "web/lib/public-db.ts", "web/lib/public-db-node.ts", "web/lib/catalog-mode.ts", "web/lib/trading-dashboard.ts",
    "web/app/login/route.ts", "web/app/login/submit/route.ts", "web/app/logout/route.ts", "web/app/admin/route.ts", "web/app/admin/[...path]/route.ts",
  ];
  for (const file of files) { const target = join(directory, file); await mkdir(dirname(target), { recursive: true }); await copyFile(join(repo, file), target); }
  await copyFile(join(repo, "ops/owner/public-owner-fixture.mjs"), join(directory, "fixture.mjs"));
  await writeFile(join(directory, "package.json"), '{"type":"module"}');
  await writeFile(join(directory, "fixture-marker"), "synthetic-public-owner-only");
  const config = (await readFile(join(repo, "ops/public-preview.conf"), "utf8")).replaceAll("owner.example.invalid", publicHost);
  await writeFile(join(directory, "nginx.conf"), config);
  const salt = randomBytes(32);
  const hash = scryptSync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
  await writeFile(join(directory, "owner.json"), JSON.stringify({ version: 1, username, passwordPolicy: { version: 1, minCodePoints: 10, maxCodePoints: 32 }, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") } }), { mode: 0o600 });
  await writeFile(join(directory, "events.json"), JSON.stringify({ version: 1, project: "lab-prod", service: "web", collectedAt: new Date().toISOString(), events: [{ at: new Date().toISOString(), level: "ERROR", event: "web.unhealthy", secret: "qa-field-must-not-leak" }] }));
  // Require cached images. Docker never pulls or builds anything for this QA.
  // Only the synthetic Nginx policy file is mounted into the separate UID 101.
  if (process.platform === "linux") await chmod(join(directory, "nginx.conf"), 0o644);
  await docker(["image", "inspect", "node:24-alpine", "--format", "{{.Id}}"]);
  await docker(["image", "inspect", "nginx:stable-alpine", "--format", "{{.Id}}"]);
  await docker(["network", "create", "--internal", "--label", "io.lab.qa=public-owner", network]); createdNetwork = true;
  // Like Compose preview_edge: only the disposable gateway joins this bridge.
  // Docker Desktop cannot publish a host port from an internal-only network.
  await docker(["network", "create", "--label", "io.lab.qa=public-owner", edge]); createdEdge = true;
  await docker(["run", "--detach", "--pull", "never", "--name", backend, "--network", network, "--network-alias", "web", "--read-only", "--tmpfs", "/tmp", "--user", fixtureUser, "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--mount", `type=bind,source=${directory},target=/qa,readonly`, "--workdir", "/qa", "--env", "LAB_OWNER_CREDENTIALS_FILE=/qa/owner.json", "--env", `LAB_OWNER_ORIGIN=${publicOrigin},${localOrigin}`, "--env", "LAB_LOG_SNAPSHOT=/qa/events.json", "node:24-alpine", "node", "fixture.mjs"]); containers.push(backend);
  await docker(["run", "--detach", "--pull", "never", "--name", gateway, "--network", network, "--network", edge, "--publish", `127.0.0.1:${port}:8080`, "--read-only", "--tmpfs", "/tmp", "--user", "101:101", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--mount", `type=bind,source=${join(directory, "nginx.conf")},target=/etc/nginx/nginx.conf,readonly`, "--entrypoint", "nginx", "nginx:stable-alpine", "-g", "daemon off;"]); containers.push(gateway);
  await docker(["exec", gateway, "nginx", "-t"]); check(true, "actual Nginx config validates");
  let ready = false;
  let probe = "unavailable";
  for (let attempt = 0; attempt < 40; attempt++) {
    try { const response = await request("/"); probe = `HTTP ${response.status}`; if (response.status === 200) { ready = true; break; } } catch (error) { probe = error.cause?.code ?? error.name; }
    await delay(150);
  }
  if (!ready) {
    // Only this generated fixture container's startup diagnostics; no live logs.
    const state = await docker(["inspect", "--format", "{{.State.Status}}/{{.State.ExitCode}}", backend]);
    const diagnostic = await execute("docker", ["logs", backend], { windowsHide: true, timeout: 10_000 }).catch(error => error);
    throw new Error(`Synthetic fixture startup: ${probe}, ${state}: ${String(diagnostic.stderr ?? "").replaceAll(password, "<redacted>").replaceAll(directory, "<QA_DIR>").slice(-2000)}`);
  }
  check(ready, "isolated source-route server and actual Nginx start");
  for (const host of ["127.0.0.1:8080", "other.trycloudflare.com", `${publicHost}.evil.test`, `${publicHost}:443`]) {
    const response = await request("/login", { headers: { Host: host, "X-Forwarded-Host": publicHost, "X-Forwarded-Proto": "https" } });
    check(response.status === 404, "only exact public Host opens login");
  }
  const login = await request("/login?reason=expired");
  const loginHtml = await login.text();
  check(login.status === 200 && loginHtml.includes("다시 로그인해 주세요") && loginHtml.includes('action="/login/submit"'), `real login route and bounded query reach public proxy (status=${login.status}, form=${loginHtml.includes('action="/login/submit"')})`);
  check(login.headers.get("Cache-Control")?.includes("no-store") && login.headers.get("Content-Security-Policy")?.includes("nonce-"), "login remains no-store with nonce CSP");
  for (const path of ["/admin", "/admin/logs"]) {
    const response = await request(path, { headers: { Cookie: "lab_owner_session=forged", "X-Role": "owner", Authorization: "Bearer forged" } });
    const text = await response.text();
    check(response.status === 401 && text.includes("다시 로그인해 주세요") && !text.includes("web.unhealthy"), "anonymous or forged owner cannot read private data");
  }
  for (const path of ["/api", "/api/auth", "/health/ready", "/health/live", "/admin/restart", "/admin/kis-reports", "/admin/logs/export", "/admin/posts/private/preview", "/login/extra", "/_next/image"]) check((await request(path)).status === 404, "non-allowlisted route stays closed");
  for (const [path, method, status] of [["/", "POST", 405], ["/admin", "POST", 405], ["/admin/logs", "DELETE", 405], ["/login", "PUT", 405], ["/logout", "GET", 405], ["/login/submit", "GET", 405], ["/api", "POST", 404]]) check((await request(path, { method })).status === status, "only the two explicit form POSTs can pass");
  check((await request("/", { method: "POST", headers: { "Next-Action": "forged" } })).status === 405, "Next Actions rejected");
  const head = await request("/login", { method: "HEAD" });
  check(head.status === 200 && await head.text() === "", "HEAD does not expose a body");
  check((await submit("forged", { Origin: "https://other.trycloudflare.com", "X-Forwarded-Host": publicHost })).status === 403, "other tunnel Origin rejected");
  check((await submit("forged", { Origin: "" })).status === 403, "missing Origin rejected");
  check((await submit("forged", { "Content-Type": "application/json" })).status === 415, "non-form body rejected");
  check((await request("/login/submit?x=1", { method: "POST", headers: { Origin: publicOrigin, "Content-Type": "application/x-www-form-urlencoded" }, body: "csrf=x" })).status === 400, "POST query rejected");
  check((await request("/login/submit", { method: "POST", headers: { Origin: publicOrigin, "Content-Type": "application/x-www-form-urlencoded" }, body: "x".repeat(4097) })).status === 413, "body over 4KiB rejected before app");
  check((await request(`/login?q=${"x".repeat(2048)}`)).status === 414, "query over 2048 characters rejected");
  check((await raw("/login", { "X-Huge": "x".repeat(5000) })) === 400, "oversized single header rejected by Nginx");
  for (const path of ["/%2e%2e/admin", "/x%2f../admin", "//admin", "/admin%5clogs"]) check((await raw(path)) === 400, "ambiguous raw path rejected");
  const token = await csrf();
  const signedIn = await submit(token);
  const rawCookie = signedIn.headers.get("Set-Cookie");
  check(signedIn.status === 303 && signedIn.headers.get("Location") === "/admin", "actual auth route opens the owner home after login through proxy");
  check(rawCookie?.includes("HttpOnly") && rawCookie.includes("SameSite=Strict") && rawCookie.includes("Secure") && !rawCookie.includes("Domain="), "HTTPS login preserves host-only secure session cookie");
  const cookie = rawCookie.split(";")[0];
  check((await submit(token)).status === 403, "one-time login CSRF remains single-use through proxy");
  const ownerHome = await request("/?role=owner&path=ignored", { headers: { Cookie: `tracking=drop; ${cookie}; other=drop`, Authorization: "Bearer forged", "X-Role": "owner", "X-Forwarded-For": "192.0.2.1", "X-Forwarded-Proto": "https", "X-Forwarded-Host": publicHost, "CF-Connecting-IP": "198.51.100.1", "X-Middleware-Subrequest": "middleware" } });
  const received = JSON.parse(ownerHome.headers.get("X-QA-Received"));
  check((await ownerHome.text()).includes('data-owner-home="true"'), "verified owner session reaches the common home cookie lookup");
  check(received.headers.cookie === cookie && received.query === "" && received.headers.host === "localhost", "only owner cookie crosses the public-page trust boundary");
  check(["authorization", "x-role", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "cf-connecting-ip", "x-middleware-subrequest"].every(key => !(key in received.headers)), "identity, forwarding and routing overrides are stripped");
  check(!ownerHome.headers.has("Set-Cookie") && ownerHome.headers.get("Cache-Control")?.includes("no-store") && ownerHome.headers.get("Vary")?.includes("Cookie"), "public pages cannot set cookies or enter shared caches");
  const asset = await request("/icon.svg", { headers: { Cookie: cookie } });
  check(!JSON.parse(asset.headers.get("X-QA-Received")).headers.cookie, "static assets receive no owner cookie");
  const fontCss = await request("/fonts/pretendard/pretendard.css", { headers: { Cookie: cookie } });
  check(fontCss.status === 200 && !JSON.parse(fontCss.headers.get("X-QA-Received")).headers.cookie && (await raw("/fonts/pretendard/other.css")) === 404 && (await raw("/fonts/pretendard.css")) === 404, "only the one font stylesheet the owner pages name passes, without a cookie");
  const otherHostHome = await request("/", { headers: { Host: "other.trycloudflare.com", Cookie: cookie } });
  check(!(await otherHostHome.text()).includes('data-owner-home="true"'), "another Host cannot forward an owner cookie");
  const duplicate = await request("/", { headers: { Cookie: `${cookie}; unrelated=1; ${cookie}` } });
  check(!(await duplicate.text()).includes('data-owner-home="true"'), "duplicate owner cookies fail closed at proxy");
  for (let index = 0; index < 4; index++) {
    const [anon, owner] = await Promise.all([request("/"), request("/", { headers: { Cookie: cookie } })]);
    check(!(await anon.text()).includes('data-owner-home="true"') && (await owner.text()).includes('data-owner-home="true"'), "interleaved anon and owner responses do not mix");
  }
  const [anonFlight, ownerFlight] = await Promise.all([request("/?_rsc=qa", { headers: { RSC: "1" } }), request("/?_rsc=qa", { headers: { RSC: "1", Cookie: cookie } })]);
  check((await anonFlight.text()) === '{"isOwner":false}' && (await ownerFlight.text()) === '{"isOwner":true}', "read-only Flight negotiation preserves source cookie separation");
  const adminResponse = await request("/admin", { headers: { Cookie: cookie } });
  const adminHtml = await adminResponse.text();
  check(adminResponse.status === 200 && adminHtml.includes('<h1 id="owner-home-title">오너 홈</h1>') && adminHtml.includes('action="/logout"'), "real owner home route is reachable");
  check(adminHtml.includes('<span class="oh-chip">공개 주소로 접속</span>') && !adminHtml.includes('href="/admin/kis-reports"') && !adminHtml.includes("13181") && adminHtml.includes('<a class="oh-card" href="/admin/ai">'), "through the gateway the home and the menu link only what the gateway serves");
  check(adminHtml.includes("웹 생존 상태") && adminHtml.includes("요약을 지금 불러오지 못했습니다"), "the home keeps the server status when its summaries cannot be read");
  check((await request("/admin/ai")).status === 401, "the usage page needs an owner session through the gateway");
  const usageResponse = await request("/admin/ai?period=week", { headers: { Cookie: cookie } });
  const usageHtml = await usageResponse.text();
  // This fixture stages no usage data module, so the page answers 503 with its own notice; the gateway must pass either answer on.
  check([200, 503].includes(usageResponse.status) && usageHtml.includes('<h1 id="usage-title">AI 사용량</h1>') && usageHtml.includes(`class="studio-account-id">${username}</span>`), "the gateway serves the usage page to the owner");
  check((await raw("/admin/ai/x")) === 404 && (await raw("/admin/aix")) === 404 && (await request("/admin/ai", { method: "POST", headers: { Cookie: cookie, Origin: publicOrigin } })).status === 405, "nothing beside the usage page itself is opened, and only for reading");
  check(adminHtml.includes('id="studio-management"') && adminHtml.includes(`class="studio-account-id">${username}</span>`) && !adminHtml.includes('class="owner-nav"') && !adminHtml.includes('class="studio-owner-link"'), "real proxy preserves the owner-only management group and account identity without duplicate navigation");
  const logsResponse = await request("/admin/logs?level=ERROR&range=1h&q=%EC%9B%B9", { headers: { Cookie: cookie } });
  check((await request("/admin/kis-reports", { headers: { Cookie: cookie } })).status === 404, "the public gateway denies KIS reports even with a valid owner session");
  const logsHtml = await logsResponse.text();
  check(logsResponse.status === 200 && logsHtml.includes("web.unhealthy") && !logsHtml.includes("qa-field-must-not-leak"), "bounded Korean log query and projected synthetic data work");
  const logoutToken = adminHtml.match(/name="csrf" value="([A-Za-z0-9_-]{43})"/)?.[1];
  check((await request("/logout", { method: "POST", headers: { Cookie: cookie, Origin: publicOrigin, "Content-Type": "application/x-www-form-urlencoded" }, body: "csrf=forged" })).status === 403, "logout still requires session CSRF");
  const loggedOut = await request("/logout", { method: "POST", headers: { Cookie: cookie, Origin: publicOrigin, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: logoutToken }) });
  check(loggedOut.status === 303 && loggedOut.headers.get("Location") === "/" && loggedOut.headers.get("Set-Cookie")?.includes("Max-Age=0; Secure"), "logout revokes server session and clears Secure cookie");
  check((await request("/admin", { headers: { Cookie: cookie } })).status === 401, "old session denied after logout");
  // A chunked body has no incoming Content-Length. Real Nginx must buffer and
  // generate the upstream length instead of silently dropping the form.
  await delay(1500); // replenish one gateway POST token, not an auth reset
  const chunkToken = await csrf();
  const chunkBody = new URLSearchParams({ username, password, csrf: chunkToken }).toString();
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(chunkBody)); controller.close(); } });
  const chunked = await submit(chunkToken, {}, { body: stream, duplex: "half" });
  check(chunked.status === 303 && chunked.headers.has("Set-Cookie"), "chunked form survives buffered Nginx forwarding");
  const statuses = [];
  for (let i = 0; i < 8; i++) statuses.push((await submit("forged", { "CF-Connecting-IP": `192.0.2.${i}` })).status);
  check(statuses.includes(429), "global gateway POST rate cap ignores forged client IPs");
  process.stdout.write(`소스 인증 라우트 + 실제 Nginx 격리 HTTP 검사 ${checks}개 통과. Next 빌드/브라우저·실제 HTTPS 운영 검증은 별도입니다.\n`);
} finally {
  const cleanupFailures = [];
  for (const name of containers.reverse()) {
    assert.ok(name.startsWith(`${prefix}-`));
    try { await docker(["rm", "--force", name]); } catch { cleanupFailures.push(name); }
  }
  if (createdNetwork) { try { await docker(["network", "rm", network]); } catch { cleanupFailures.push(network); } }
  if (createdEdge) { try { await docker(["network", "rm", edge]); } catch { cleanupFailures.push(edge); } }
  const cleanup = resolve(directory);
  assert.ok(dirname(cleanup) === resolve(tmpdir()) && basename(cleanup).startsWith("lab-public-owner-qa-"), "cleanup stays inside generated QA directory");
  if (!cleanupFailures.length) await rm(cleanup, { recursive: true, force: true });
  assert.equal(cleanupFailures.length, 0, `QA cleanup requires attention: ${cleanupFailures.join(", ")}`);
}
