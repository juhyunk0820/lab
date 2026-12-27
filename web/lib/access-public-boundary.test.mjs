import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("public proxy exposes bounded owner reads and two explicit form writes", async () => {
  const config = await readFile(new URL("../../ops/public-preview.conf", import.meta.url), "utf8");
  assert.ok(config.includes("proxy_pass_request_headers off;") && config.includes("proxy_pass_request_body off;"));
  assert.ok(config.includes('"owner.example.invalid" "https://owner.example.invalid";'));
  assert.ok(config.includes("if ($owner_origin = \"\") { return 404; }"));
  assert.ok(!/proxy_set_header\s+(?:Authorization|X-Role|X-User-Id|X-Forwarded-For|X-Forwarded-Host|X-Forwarded-Proto|CF-Connecting-IP)\b/i.test(config));
  assert.ok(config.includes("proxy_set_header Cookie $page_cookie;") && config.includes("proxy_set_header Cookie $trusted_owner_cookie;"));
  assert.ok(config.includes("location ~ ^/(?:login|admin(?:/(?:logs|ai))?)$") && config.includes("location ~ ^/(?:login/submit|logout)$"));
  assert.ok(config.includes("if ($http_origin != $owner_origin) { return 403; }") && config.includes("if ($http_next_action != \"\") { return 405; }"));
  assert.ok(config.includes("location / { return 404; }") && config.includes("return 405;"));
  assert.ok(config.includes('Cache-Control "private, no-store, max-age=0" always;') && config.includes("proxy_cache off;"));
  assert.ok(config.includes("client_max_body_size 4k;") && config.includes("large_client_header_buffers 2 4k;") && config.includes("limit_req_status 429;"));
});

test("the Funnel ingress passes the Host and the cookie on for one exact host only", async () => {
  const config = await readFile(new URL("../../ops/funnel/nginx.conf", import.meta.url), "utf8");
  assert.equal(config.match(/owner\.example\.invalid/g)?.length, 3);
  assert.ok(config.includes('default "lab-funnel.invalid";') && /map \$http_host \$lab_cookie \{\s+default "";/.test(config));
  assert.ok(config.includes("proxy_set_header Host $lab_host;") && config.includes("proxy_set_header Cookie $lab_cookie;") && config.includes('proxy_set_header Authorization "";'));
  assert.ok(!/[*~]/.test(config.match(/map \$http_host[\s\S]*?server \{/)[0]), "no wildcard or pattern hosts");
});

test("the graph question passes on the owner session and nothing else about the visitor", async () => {
  const config = await readFile(new URL("../../ops/public-preview.conf", import.meta.url), "utf8");
  const block = config.match(/location = \/projects\/lab-graph\/ask \{[\s\S]*?\n        \}/)?.[0] ?? "";
  for (const line of ["if ($request_method != POST) { return 405; }", 'if ($args != "") { return 400; }', "limit_req zone=lab_ask", "proxy_pass_request_headers off;", "proxy_set_header Cookie $trusted_owner_cookie;", "proxy_hide_header Set-Cookie;"]) assert.ok(block.includes(line), line);
  assert.ok(!/proxy_set_header\s+(?!Host |Cookie |Content-Type )/.test(block));
  assert.equal(config.match(/proxy_pass_request_body on;/g)?.length, 2);
});

test("only the gateway decides what counts as a visit, and it forwards no browser detail", async () => {
  const config = await readFile(new URL("../../ops/public-preview.conf", import.meta.url), "utf8");
  assert.equal(config.match(/proxy_set_header X-Lab-Visit \$visit;/g)?.length, 1);
  assert.ok(config.includes('$visit { default ""; "GET::::1" 1; }'));
  assert.ok(!/proxy_set_header\s+(?:User-Agent|Referer|Sec-Purpose|Purpose)\b/i.test(config));
  assert.ok(config.includes("access_log off;"));
});
