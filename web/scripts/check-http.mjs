import assert from "node:assert/strict";

const base = process.argv[2] ?? "http://127.0.0.1:3000";
// CI mounts this file alone; keep it independent of catalog/fixture file paths.
const canaries = ["PRIVATE_PROJECT_CANARY_7E64", "PRIVATE_NOTE_CANARY_7E64", "PRIVATE_RELATION_CANARY_7E64"];
const detailPaths = (html, collection) => [...new Set([...html.matchAll(new RegExp(`<a\\b[^>]*\\bhref="(/${collection}/[a-z0-9-]+)"`, "g"))].map((match) => match[1]))];

async function publicPage(path, status = 200) {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(15_000), redirect: "manual" });
  assert.equal(response.status, status, path);
  const body = await response.text();
  assert.match(response.headers.get("content-type") ?? "", /text\/html/, path);
  // Next.js can deliver its 404 boundary as a streamed Flight response in HTML.
  if (status === 200) {
    assert(/<h1\b/.test(body) && /<main\b/.test(body), `${path}: expected public page missing`);
    const header = body.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i)?.[1] ?? "";
    const links = [...header.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
    assert(links.some(([, attrs, label]) => /\bhref="\/"/.test(attrs) && label.replace(/<[^>]*>/g, "").includes("Juhkang Lab")), `${path}: shared brand must link to home`);
    assert(/<summary\b|<button\b[^>]*(?:aria-controls|popovertarget)=/.test(header), `${path}: shared navigation must be operable`);
  }
  for (const marker of canaries) assert(!body.includes(marker), `${path}: unpublished fixture leaked`);
  if (path === "/") {
    assert(body.includes("사용자 중심의 프로덕트를 만들고 배포하는 개발자"), "home introduces the Lab owner");
    assert(!body.includes('data-owner-home="true"') && !body.includes('href="/admin"'), "anonymous home exposes no admin navigation");
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert(body.includes('href="/projects"') && body.includes('href="/blog"'), "home exposes public navigation");
    // Isolated CI deliberately has no GitHub connectivity: the destination
    // must still be present, whether it contains commits or an offline notice.
    assert(body.includes('id="github-activity"') && /href="(?:\/)?#github-activity"/.test(body), "studio navigation reaches the GitHub activity section");
  }
  console.log(`${status} ${path}`);
  return body;
}
await publicPage("/");
await publicPage("/blog/lab-updates");
const releaseCard = await fetch(new URL("/blog/lab-release-card", base), { signal: AbortSignal.timeout(5_000) });
assert.equal(releaseCard.status, 200);
assert.match(releaseCard.headers.get("content-type") ?? "", /^image\/svg\+xml/);
assert.match(await releaseCard.text(), /<svg[^>]+xmlns=/);
console.log("200 /blog/lab-release-card (public, bounded SVG)");
const trading = await publicPage("/projects/kis-signals");
assert(trading.includes("오늘의 시그널") && trading.includes("신호 성적표") && trading.includes("추천 전략"), "trading showcase sections exist");
const graph = await publicPage("/projects/lab-graph");
assert(graph.includes("Lab의 지식 그래프") && graph.includes("이 그래프의 온톨로지"), "knowledge graph sections exist");
assert(!graph.includes("lab-question"), "visitors see no question form");
// Only the owner may ask: a visitor is refused before anything is searched or sent to OpenAI.
for (const headers of [{}, { Cookie: `lab_owner_session=${"x".repeat(43)}` }, { "X-Role": "owner", Authorization: "Bearer forged" }]) {
  const refused = await fetch(new URL("/projects/lab-graph/ask", base), { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ question: "Docker로 만든 프로젝트는?" }), signal: AbortSignal.timeout(30_000) });
  assert([401, 503].includes(refused.status), `anonymous question answered ${refused.status}`);
  assert.deepEqual(Object.keys(await refused.json()).sort(), ["code", "login", "message"]);
}
console.log("401/503 /projects/lab-graph/ask (owner only)");
const projects = await publicPage("/projects");
const blog = await publicPage("/blog");
assert(blog.includes('id="development"') && blog.includes('id="stories"'), "story category anchors exist");
const projectDetails = detailPaths(projects, "projects");
if (projectDetails.includes("/projects/kis-ai-trading")) {
  const kis = await publicPage("/projects/kis-ai-trading");
  assert(kis.includes('href="/projects/kis-portfolio"'), "KIS project links to the deck");
  const deck = await fetch(new URL("/projects/kis-portfolio", base), { signal: AbortSignal.timeout(15_000), redirect: "manual" });
  assert.equal(deck.status, 200);
  assert.match(deck.headers.get("content-security-policy") ?? "", /script-src 'sha256-/);
  const html = await deck.text();
  assert.equal((html.match(/<section\b/g) ?? []).length, 17);
  assert(kis.includes("슬라이드 17장") && html.includes("order_lineage") && html.includes("decision_replay"), "order history and decision replay");
  assert(html.includes("검색 증강 생성 · RAG") && html.includes("2/6 → 6/6"), "expected public portfolio");
}
const noteDetails = detailPaths(blog, "blog");
assert(projectDetails.length > 0 && noteDetails.length > 0, "published project and story navigation must be present");
for (const path of projectDetails.slice(0, 8)) await publicPage(path);
for (const path of noteDetails.slice(0, 8)) await publicPage(path);
for (const path of ["/projects/not-published", "/blog/not-published", "/projects/private-fixture-project", "/blog/private-fixture-note", "/blog/private-project-note", "/missing-page"]) await publicPage(path, 404);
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
