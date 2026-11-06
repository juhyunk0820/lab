import assert from "node:assert/strict";
import test from "node:test";

// Restricted to a local test app. Never send forged credentials to a real service.
const base = new URL(process.env.LAB_ACCESS_TEST_URL ?? "http://127.0.0.1:13180");
assert.equal(base.protocol, "http:");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

test("login states that authentication is not configured and offers no simulated login", async () => {
  const response = await fetch(new URL("/login", base), { signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /오너 로그인 미설정/);
  assert.match(html, /공개된 프로젝트와 작업 기록/);
  assert.doesNotMatch(html, /<form\b|type="password"|href="\/admin(?:\/|"|\?)/);
  assert.ok(html.includes('id="theme-toggle"') && html.includes('class="site-header"') && html.includes("silver-a-theme"));
  const scripts = [...html.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 2);
  assert.ok(scripts.every((match) => response.headers.get("Content-Security-Policy").includes(`script-src 'nonce-${match[1]}'`)));
  assert.ok(!scripts.some((match) => /cookie|csrf|password|session|fetch\(/i.test(match[2])));
});

for (const [identity, headers] of [
  ["anonymous", {}],
  ["forged owner headers", { "X-Role": "owner", "X-User-Id": "owner", Authorization: "Bearer forged" }],
  ["forged owner cookie", { Cookie: 'session={"role":"owner"}; role=owner' }],
  ["claimed non-owner session", { Cookie: "session=unverified-viewer", "X-Role": "viewer" }],
]) {
  test(`${identity}: Next routes reject every private method without returning private fields`, async () => {
    for (const path of ["/admin", "/admin/logs", "/admin/posts/private-draft/preview", "/admin/projects/other-project/prod/db/logs"]) {
      for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
        const response = await fetch(new URL(`${path}?role=owner`, base), {
          method,
          headers,
          redirect: "error",
          signal: AbortSignal.timeout(30_000),
        });
        assert.equal(response.status, 503, `${method} ${path}`);
        assert.match(response.headers.get("Cache-Control"), /no-store/);
        assert.match(response.headers.get("X-Robots-Tag"), /noindex/);
        if (method === "HEAD") {
          assert.equal(await response.text(), "");
        } else {
          const body = await response.json();
          assert.deepEqual(Object.keys(body).sort(), ["code", "login", "message"]);
          assert.equal(body.code, "OWNER_AUTH_NOT_CONFIGURED");
        }
      }
    }
  });
}
