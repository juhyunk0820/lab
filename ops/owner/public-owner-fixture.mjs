// ONLY staged by qa-public-owner.mjs into a temporary, isolated Docker network.
// This is a source-route HTTP fixture, not a Next.js server or production entry.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { Readable } from "node:stream";

if (process.cwd() !== "/qa" || process.env.LAB_OWNER_CREDENTIALS_FILE !== "/qa/owner.json" || await readFile("/qa/fixture-marker", "utf8") !== "synthetic-public-owner-only") throw new Error("Synthetic fixture scope required");
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    // This fixture intentionally has no database configuration or pg install.
    // Any accidental pool construction must fail instead of reaching a real DB.
    if (specifier === "pg") return { url: "data:text/javascript,export class Pool { constructor(){throw new Error('Synthetic DB must remain unconfigured')} }", shortCircuit: true };
    try { return next(specifier, context); }
    catch (error) { if (specifier.startsWith(".") && error.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context); throw error; }
  },
});
const access = await import("./web/lib/access.ts");
const login = await import("./web/app/login/route.ts");
const submit = await import("./web/app/login/submit/route.ts");
const logout = await import("./web/app/logout/route.ts");
const admin = await import("./web/app/admin/route.ts");
const nested = await import("./web/app/admin/[...path]/route.ts");
hook.deregister();

createServer({ maxHeaderSize: 16_384, requestTimeout: 10_000 }, async (incoming, outgoing) => {
  try {
    const method = incoming.method;
    const url = new URL(incoming.url, "http://localhost:3000");
    const request = new Request(url, { method, headers: incoming.headers, ...(!["GET", "HEAD"].includes(method) ? { body: Readable.toWeb(incoming), duplex: "half" } : {}) });
    let route;
    if (url.pathname === "/login") route = login;
    else if (url.pathname === "/login/submit") route = submit;
    else if (url.pathname === "/logout") route = logout;
    else if (url.pathname === "/admin") route = admin;
    else if (url.pathname.startsWith("/admin/")) route = nested;
    let response;
    if (route) response = await (route[method] ?? (method === "HEAD" ? route.GET : undefined))?.(request) ?? new Response(null, { status: 405 });
    else {
      // Models only RootLayout's verified cookie lookup. Full Next/Flight and
      // browser menu rendering must be checked after the integration build.
      const isOwner = Boolean(await access.getOwnerSession(request.headers.get("cookie")));
      const html = `<main>합성 공개 홈${isOwner ? '<a href="/admin" data-owner-home="true">관리</a>' : '<a href="/login">로그인</a>'}</main>`;
      const body = request.headers.get("rsc") === "1" ? JSON.stringify({ isOwner }) : html;
      response = new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Set-Cookie": "qa-must-strip=1", "X-QA-Received": JSON.stringify({ headers: Object.fromEntries(request.headers), query: url.search, body: method === "POST" ? await request.text() : "" }) } });
    }
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(method === "HEAD" ? undefined : Buffer.from(await response.arrayBuffer()));
  } catch { outgoing.writeHead(500); outgoing.end("QA fixture failure"); }
}).listen(3000, "0.0.0.0");
