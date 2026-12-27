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
hook.deregister();

test("new 10–32 Unicode policy and legacy v1 33–128 login compatibility agree with HTML", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lab-owner-policy-test-"));
  const file = join(directory, "owner.json");
  const previous = { file: process.env.LAB_OWNER_CREDENTIALS_FILE, origin: process.env.LAB_OWNER_ORIGIN };
  const origin = "http://127.0.0.1:13180";
  process.env.LAB_OWNER_CREDENTIALS_FILE = file;
  process.env.LAB_OWNER_ORIGIN = origin;
  try {
    for (const legacy of [false, true]) {
      const maximum = legacy ? 128 : 32;
      for (const length of legacy ? [9, 10, 32, 33, 128, 129] : [9, 10, 32, 33]) {
        const password = "😀".repeat(length);
        const salt = randomBytes(32);
        const hash = scryptSync(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
        const credential = { version: 1, username: "qa-owner", password: { algorithm: "scrypt", salt: salt.toString("hex"), hash: hash.toString("hex") }, ...(!legacy ? { passwordPolicy: { version: 1, minCodePoints: 10, maxCodePoints: 32 } } : {}) };
        await writeFile(file, JSON.stringify(credential), { mode: 0o600 });
        const policy = await access.getOwnerPasswordPolicy();
        assert.equal(policy.maxCodePoints, maximum);
        const html = await (await login.GET(new Request(`${origin}/login`))).text();
        const passwordInputs = [...html.matchAll(/<input\b[^>]*>/g)].map(match => match[0]).filter(input => /\bname="password"/.test(input));
        assert.equal(passwordInputs.length, 1, "login exposes exactly one password input regardless of attribute order");
        const input = passwordInputs[0];
        assert.ok(/\btype="password"/.test(input) && /\bautocomplete="current-password"/.test(input), "native input preserves password semantics");
        const id = input.match(/\bid="([^"]+)"/)?.[1];
        assert.ok(id && html.includes(`for="${id}"`), "password input retains an explicit label");
        const pattern = input?.match(/pattern="([^"]+)"/)?.[1];
        assert.ok(pattern, "login has native Unicode-aware validation");
        assert.ok(input.includes(`maxlength="${maximum * 2}"`), "UTF-16 input ceiling permits the full code-point policy");
        const permitted = length >= 10 && length <= maximum;
        assert.equal(new RegExp(`^(?:${pattern})$`, "v").test(password), permitted);
        const response = await access.loginOwner(new Request(`${origin}/login/submit`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ username: "qa-owner", password, csrf: await access.createLoginFormToken() }) }));
        assert.equal(response.status, permitted ? 303 : 400, `${legacy ? "legacy" : "new"} boundary ${length}`);
        assert.ok(response.headers.has("Set-Cookie") === permitted);
        if (permitted) assert.equal(response.headers.get("Location"), "/admin");
      }
    }
  } finally {
    for (const [key, value] of Object.entries({ LAB_OWNER_CREDENTIALS_FILE: previous.file, LAB_OWNER_ORIGIN: previous.origin })) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    const cleanup = resolve(directory);
    assert.ok(dirname(cleanup) === resolve(tmpdir()) && basename(cleanup).startsWith("lab-owner-policy-test-"));
    await rm(cleanup, { recursive: true, force: true });
  }
});
