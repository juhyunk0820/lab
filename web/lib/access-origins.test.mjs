import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    try { return next(specifier, context); }
    catch (error) { if (specifier.startsWith(".") && error.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context); throw error; }
  },
});
const access = await import("./access.ts");
const login = await import("../app/login/route.ts");
const admin = await import("../app/admin/route.ts");
hook.deregister();

test("exact public plus explicit loopback origins keep form and session boundaries", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "lab-owner-origins-"));
  const file = join(directory, "owner.json");
  const previous = { LAB_OWNER_CREDENTIALS_FILE: process.env.LAB_OWNER_CREDENTIALS_FILE, LAB_OWNER_ORIGIN: process.env.LAB_OWNER_ORIGIN };
  const publicOrigin = "https://owner.qa.test";
  const localOrigin = "http://127.0.0.1:13298";
  const origins = `${publicOrigin},${localOrigin}`;
  const password = randomBytes(24).toString("base64url");
  const salt = randomBytes(32);
  const hash = scryptSync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
  await writeFile(file, JSON.stringify({ version: 1, username: "qa-owner", passwordPolicy: { version: 1, minCodePoints: 10, maxCodePoints: 32 }, password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") } }), { mode: 0o600 });
  process.env.LAB_OWNER_CREDENTIALS_FILE = file;
  process.env.LAB_OWNER_ORIGIN = origins;
  const state = globalThis[Symbol.for("lab.owner.auth.v1")];
  async function signIn(origin, extra = {}, bodyExtra = {}) {
    return access.loginOwner(new Request(`${localOrigin}/login/submit`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded", ...extra }, body: new URLSearchParams({ username: "qa-owner", password, csrf: await access.createLoginFormToken(), ...bodyExtra }) }));
  }
  try {
    await t.test("only one exact primary and an optional loopback origin are configured", async () => {
      assert.equal(await access.getOwnerAuthState(), "configured");
      for (const value of ["https://*.trycloudflare.com", "http://owner.qa.test", `${publicOrigin},https://other.qa.test`, `${publicOrigin},${localOrigin},http://localhost:1`, `${publicOrigin},${publicOrigin}`, `${publicOrigin}/path`, `${publicOrigin}?q=1`, `${publicOrigin}#x`, `${publicOrigin}/`, `${publicOrigin},`, ` ${publicOrigin}`]) {
        process.env.LAB_OWNER_ORIGIN = value;
        assert.equal(await access.getOwnerAuthState(), "not-configured", value);
      }
      process.env.LAB_OWNER_ORIGIN = origins;
    });
    await t.test("cookie Secure derives from the accepted exact Origin, never forwarded Host or scheme", async () => {
      const remote = await signIn(publicOrigin, { Host: "evil.qa.test", "X-Forwarded-Proto": "http", "X-Forwarded-Host": "evil.qa.test" });
      assert.equal(remote.status, 303);
      assert.match(remote.headers.get("Set-Cookie"), /; Secure$/);
      const local = await signIn(localOrigin, { "X-Forwarded-Proto": "https", "X-Forwarded-Host": "owner.qa.test" });
      assert.equal(local.status, 303);
      assert.doesNotMatch(local.headers.get("Set-Cookie"), /; Secure/);
      for (const origin of ["https://other.trycloudflare.com", "null", "", `${publicOrigin}/`, `${publicOrigin},${localOrigin}`]) {
        assert.equal((await signIn(origin, { "X-Forwarded-Host": "owner.qa.test", "X-Role": "owner" })).status, 403);
      }
      const cookie = remote.headers.get("Set-Cookie").split(";")[0];
      assert.equal(await access.getOwnerSession(`${cookie}; ${cookie}`), null);
      assert.equal(await access.getOwnerSession(`${cookie}; huge=${"x".repeat(4096)}`), null);
      const session = await access.getOwnerSession(cookie);
      const logout = await access.logoutOwner(new Request(`${localOrigin}/logout`, { method: "POST", headers: { Origin: publicOrigin, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrf: session.csrf }) }));
      assert.match(logout.headers.get("Set-Cookie"), /Max-Age=0; Secure/);
      assert.equal(await access.getOwnerSession(cookie), null);
    });
    await t.test("oversized query, headers, body, duplicate/extra fields and Next Actions fail closed", async () => {
      assert.equal((await login.GET(new Request(`${localOrigin}/login?q=${"a".repeat(2048)}`))).status, 414);
      assert.equal((await login.GET(new Request(`${localOrigin}/login`, { headers: { "X-Large": "a".repeat(8192) } }))).status, 431);
      assert.equal((await signIn(publicOrigin, { "Next-Action": "forged" })).status, 405);
      for (const [url, headers, status] of [
        [`${localOrigin}/admin?q=${"a".repeat(2048)}`, {}, 414],
        [`${localOrigin}/admin`, { "Next-Action": "forged" }, 405],
        [`${localOrigin}/admin`, { "X-Large": "a".repeat(8192) }, 431],
      ]) {
        const response = await admin.GET(new Request(url, { headers: { Accept: "text/html", ...headers } }));
        assert.equal(response.status, status);
        assert.doesNotMatch(await response.text(), /href="\/admin(?:\/|"|\?)/, "unverified boundary errors never expose owner navigation");
      }
      assert.equal((await signIn(publicOrigin, {}, { role: "owner" })).status, 400);
      assert.equal((await signIn(publicOrigin, { "Content-Type": "application/x-www-form-urlencoded-evil" })).status, 400);
      for (const value of ["-1", "invalid", "4097", "999999999999"]) {
        assert.equal((await signIn(publicOrigin, { "Content-Length": value })).status, 400);
      }
      assert.equal((await signIn(publicOrigin, {}, { password: "a".repeat(4097) })).status, 400);
      const duplicate = new URLSearchParams({ username: "qa-owner", password, csrf: await access.createLoginFormToken() });
      duplicate.append("password", password);
      assert.equal((await access.loginOwner(new Request(`${localOrigin}/login/submit`, { method: "POST", headers: { Origin: publicOrigin, "Content-Type": "application/x-www-form-urlencoded" }, body: duplicate }))).status, 400);
    });
    await t.test("an origin's attempt budget ignores forged client IP headers, and the public one cannot lock the desktop out", async () => {
      for (let i = 0; i < 5; i++) await signIn(publicOrigin, { "CF-Connecting-IP": `192.0.2.${i}`, "X-Forwarded-For": `198.51.100.${i}` }, { password: "wrong-password" });
      assert.equal((await signIn(publicOrigin, { "CF-Connecting-IP": "203.0.113.1" })).status, 429);
      assert.equal((await signIn(localOrigin)).status, 303);
      assert.equal((await signIn(publicOrigin)).status, 429, "a sign-in at the desktop does not reset the public budget");
    });
  } finally {
    state.sessions.clear(); state.forms.clear(); state.attempts = [];
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    const cleanup = resolve(directory);
    assert.ok(dirname(cleanup) === resolve(tmpdir()) && basename(cleanup).startsWith("lab-owner-origins-"));
    await rm(cleanup, { recursive: true, force: true });
  }
});
