import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("public preview continues stripping credentials and denying private routes", async () => {
  const config = await readFile(new URL("../../ops/public-preview.conf", import.meta.url), "utf8");
  assert.ok(config.includes("proxy_pass_request_headers off;") && config.includes("proxy_pass_request_body off;"));
  assert.ok(!/proxy_set_header\s+(?:Cookie|Authorization|X-Role|X-User-Id)\b/i.test(config));
  assert.ok(config.includes("location / { return 404; }") && config.includes("return 405;"));
  assert.ok(!/location[^\n]+(?:admin|login|logout)/i.test(config));
  assert.ok(config.includes('Cache-Control "private, no-store"'));
});
