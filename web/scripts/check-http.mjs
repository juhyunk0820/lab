import assert from "node:assert/strict";

const base = process.argv[2] ?? "http://127.0.0.1:3000";
const cases = [
  ["/", 200, "최근 작업 기록"],
  ["/projects", 200, "개인 홈랩"],
  ["/projects/home-lab", 200, "지금까지 확인한 결과"],
  ["/blog", 200, "Docker에서 HTTP 응답 확인"],
  ["/blog/docker-http-check", 200, "검증 결과"],
  ["/blog/two-computer-handoff", 200, "소스 공유와 서버 배포"],
  ["/projects/not-published", 404, "페이지를 찾을 수 없습니다"],
  ["/blog/not-published", 404, "페이지를 찾을 수 없습니다"],
  ["/missing-page", 404, "페이지를 찾을 수 없습니다"],
];

for (const [path, status, expected] of cases) {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(15_000), redirect: "manual" });
  assert.equal(response.status, status, path);
  const body = await response.text();
  assert(body.includes(expected), `${path}: expected public content missing`);
  assert(!body.includes("AI 펫닥터") && !body.includes("온디바이스 AI"), `${path}: mock project leaked`);
  assert(!body.includes("비공개 초안"), `${path}: draft leaked`);
  if (path === "/") {
    assert(!body.includes('data-owner-home="true"') && !body.includes('href="/admin"'), "anonymous home exposes no admin navigation");
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
  console.log(`${status} ${path}`);
}
const response = await fetch(new URL("/health/live", base), { signal: AbortSignal.timeout(5_000) });
assert.equal(response.status, 200);
assert.match(response.headers.get("cache-control"), /no-store/);
assert.deepEqual(await response.json(), { status: "ok", service: "lab-web" });
console.log("200 /health/live (exact JSON, no-store)");

const expectedReadiness = process.argv[3] ?? "not-ready";
assert(["ready", "not-ready"].includes(expectedReadiness), "Readiness expectation must be ready or not-ready");
const readiness = await fetch(new URL("/health/ready", base), { signal: AbortSignal.timeout(5_000) });
assert.equal(readiness.status, expectedReadiness === "ready" ? 200 : 503);
assert.match(readiness.headers.get("cache-control"), /no-store/);
assert.deepEqual(await readiness.json(), { status: expectedReadiness, service: "lab-web" });
console.log(`${readiness.status} /health/ready (${expectedReadiness}, exact JSON, no-store)`);
