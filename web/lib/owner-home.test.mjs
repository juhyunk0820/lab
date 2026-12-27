import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Only the Next build marker and extensionless imports are adapted for native Node tests.
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    try { return next(specifier, context); }
    catch (error) { if (specifier.startsWith(".") && error.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context); throw error; }
  },
});
const { renderOwnerHome } = await import("./owner-home-view.ts");
const { axisTop, renderUsage, renderUsageUnavailable, share } = await import("./owner-usage-view.ts");
const { OWNER_HOME_CSS } = await import("./owner-home-ui.ts");
const { renderOwnerConsole } = await import("./owner-console-view.ts");
const { buildOwnerConsoleData, parseOwnerConsoleFilters } = await import("./owner-console-core.ts");
const { summarize } = await import("./lab-usage.ts");
hook.deregister();

const now = Date.parse("2026-12-28T03:00:00.000Z");
const consoleData = buildOwnerConsoleData({ state: "fresh", collectedAt: new Date(now).toISOString(), events: [{ at: new Date(now - 1000).toISOString(), event: "web.ready", level: "INFO" }] },
  parseOwnerConsoleFilters(new URL("http://localhost/admin"), now), now, { state: "ready", reason: "query-succeeded", observedAt: new Date(now).toISOString() });
const rows = [
  { day: "2026-12-28", item: "ask.answered", amount: 3 }, { day: "2026-12-28", item: "ask.repeated", amount: 1 }, { day: "2026-12-28", item: "ask.ms", amount: 7200 }, { day: "2026-12-28", item: "ask.timed", amount: 3 },
  { day: "2026-12-28", item: "call.answer.n", amount: 3 }, { day: "2026-12-28", item: "call.answer.in", amount: 18_600 }, { day: "2026-12-28", item: "call.answer.out", amount: 930 }, { day: "2026-12-28", item: "call.answer.cost", amount: 2_325_000 },
  { day: "2026-12-28", item: "call.pick.n", amount: 3 }, { day: "2026-12-28", item: "call.pick.cost", amount: 375_000 },
  { day: "2026-12-20", item: "ask.answered", amount: 12 }, { day: "2026-12-20", item: "call.answer.cost", amount: 9_300_000 },
];
const usage = (source = "database", reason = null) => ({ summary: summarize(rows, "2026-12-28"), source, reason, since: "2026-12-27T21:05:00.000Z" });
const ask = { enabled: true, model: "gpt-6-luna", minute: 1, day: 16, together: 0, limits: { perMinute: 10, perDay: 200, together: 3 } };
const site = { available: true, projects: 11, notes: 5, services: { total: 3, healthy: 2, stopped: 1 }, release: { version: "v0.9.0", releasedAt: "2026-12-27T21:05:00Z" } };
const home = (changes = {}) => renderOwnerHome({ owner: "home-test-owner", local: true, editor: false, editorUrl: "http://127.0.0.1:13181/admin/catalog", showOps: false,
  console: consoleData, extras: { ask, usage: usage(), site }, ...changes }, renderOwnerConsole(consoleData, "/admin"));
/** The page policy allows no style attribute and no inline handler, so a view must not write one. */
const strict = html => assert.doesNotMatch(html, /\sstyle=|\son[a-z]+=|<script|javascript:/i);

test("an axis ends on a round number that halves evenly, and a bar length is a whole percentage", () => {
  assert.deepEqual([0, 1, 2, 3, 7, 10, 13, 45, 100, 101].map(axisTop), [2, 2, 2, 4, 8, 10, 20, 60, 100, 200]);
  assert.equal(axisTop(6_100_000), 8_000_000);
  assert.deepEqual([share(0, 10), share(1, 1000), share(5, 10), share(12, 10), share(3, 0)], [0, 2, 50, 100, 0]);
  for (const value of [0, 2, 50, 100]) assert.ok(OWNER_HOME_CSS.includes(`.p${value}{--p:${value}%}`));
});

test("the owner home names the account, the state at a glance and each owner page", () => {
  const html = home();
  strict(html);
  assert.match(html, /<h1 id="owner-home-title">오너 홈<\/h1>/);
  assert.match(html, /<strong>home-test-owner<\/strong> 계정으로 로그인했습니다/);
  assert.match(html, /오너 전용<\/span><span class="oh-chip">이 컴퓨터에서 접속/);
  assert.match(html, /<dt>웹<\/dt><dd><span class="oh-dot" data-state="ok"><\/span>최근 정상 확인/);
  assert.match(html, /<dt>DB<\/dt><dd><span class="oh-dot" data-state="ok"><\/span>정상/);
  assert.match(html, /<dt>GPT 답변<\/dt><dd><span class="oh-dot" data-state="ok"><\/span>켜짐 · gpt-6-luna/);
  assert.match(html, /<dt>등록한 서비스<\/dt><dd><span class="oh-dot" data-state="bad"><\/span>3개 중 2개 정상/);
  for (const href of ["/projects/lab-graph", "/admin/ai", "/admin/logs", "http://127.0.0.1:13181/admin/catalog", "/admin/kis-reports"]) assert.ok(html.includes(`<a class="oh-card" href="${href}">`), href);
  assert.ok(!html.includes('href="/admin/projects"'));
  assert.ok(home({ showOps: true }).includes('<a class="oh-card" href="/admin/projects">'));
  assert.match(html, /오늘 질문 4개 · 추정 \$0\.0027/);
  // A link to the same address with only a fragment would not ask the server again, so the address changes with each view.
  assert.ok(html.includes(`href="/admin?at=${now.toString(36)}#server-status">다시 조회</a>`));
  assert.doesNotThrow(() => parseOwnerConsoleFilters(new URL(`http://localhost/admin?at=${now.toString(36)}`), now));
  assert.match(html, /<span>하루 한도<\/span><strong>16<small>\/ 200개<\/small><\/strong><span class="oh-meter" role="meter"[^>]*aria-valuenow="16"><span class="p8">/);
  assert.match(html, /<span>프로젝트<\/span><strong>11<small>개/);
  assert.match(html, /<span>운영 중인 버전<\/span><strong>v0\.9\.0/);
  // The server status follows, unchanged in what it claims.
  assert.match(html, /<div class="oh-status"><div class="owner-stack">/);
  assert.match(html, /웹 생존 상태<\/span><strong>최근 정상 확인/);
});

test("through the public address the home links nothing that answers only on the server's computer", () => {
  const html = home({ local: false, editorUrl: null });
  strict(html);
  assert.match(html, /<span class="oh-chip">공개 주소로 접속/);
  assert.ok(!html.includes("13181") && !html.includes('href="/admin/kis-reports"') && !html.includes('href="/admin/catalog"'));
  assert.equal([...html.matchAll(/<div class="oh-card" data-locked>/g)].length, 2);
  assert.equal([...html.matchAll(/이 컴퓨터\(데스크탑\)에서만 열림/g)].length, 2);
  const editor = home({ editor: true, editorUrl: null });
  assert.ok(editor.includes('<a class="oh-card" href="/admin/catalog">') && editor.includes('<span class="oh-chip">편집 서버'));
  assert.match(home({ editor: true, extras: { ask: { ...ask, enabled: false }, usage: usage(), site } }), /편집 서버에서는 쓰지 않음/);
});

test("the home still opens and says so when the summaries cannot be read", () => {
  const html = home({ extras: null });
  strict(html);
  assert.match(html, /AI 사용량과 공개 내용 요약을 지금 불러오지 못했습니다/);
  assert.match(html, /<dt>GPT 답변<\/dt><dd><span class="oh-dot" data-state="unknown"><\/span>읽지 못함/);
  assert.ok(!html.includes('id="owner-ai"') && !html.includes('id="owner-site"'));
  assert.match(html, /웹 생존 상태<\/span><strong>최근 정상 확인/);
  // Counts that are only this process's own come with a notice, and are not offered as today's total on the card.
  assert.match(home(), /오늘 질문 4개 · 추정 \$0\.0027/);
  const counted = home({ extras: { ask, usage: usage("memory", "unavailable"), site } });
  assert.match(counted, /<h2 id="owner-ai">AI 사용량<\/h2>.*?<div class="oh-notice" role="status"><strong>지금은 DB에서 기록을 읽지 못했습니다\.<\/strong>이 서버가 켜진 뒤\(12월 28일 06:05 KST\) 직접 센 것만/s);
  assert.ok(!counted.includes("오늘 질문 4개") && counted.includes("사용량 보기"));
  assert.ok(!home().includes("직접 센 것만"));
  const offline = home({ extras: { ask, usage: usage(), site: { ...site, available: false } } });
  assert.match(offline, /<dt>등록한 서비스<\/dt><dd><span class="oh-dot" data-state="unknown"><\/span>읽지 못함/);
  assert.match(offline, /DB에서 공개 내용을 읽지 못했습니다/);
});

test("markup characters in an account or model name are shown as text", () => {
  const html = home({ owner: '<img src=x onerror="1">', extras: { ask: { ...ask, model: "<b>model</b>" }, usage: usage(), site } });
  assert.ok(!html.includes("<img") && !html.includes("<b>model"));
  assert.ok(html.includes("&lt;img src=x onerror=&quot;1&quot;&gt;") && html.includes("&lt;b&gt;model&lt;/b&gt;"));
  assert.ok(renderUsage(usage(), { ...ask, model: "<b>model</b>" }, "month").includes("&lt;b&gt;model&lt;/b&gt;"));
});

test("the usage page shows each period, thirty columns for each measure and the same numbers as a table", () => {
  const html = renderUsage(usage(), ask, "month");
  strict(html);
  assert.match(html, /<span>오늘<\/span><strong>4<small>개 질문<\/small><\/strong><p>추정 비용 <b>\$0\.0027<\/b><\/p><p>GPT 호출 6번/);
  assert.match(html, /<span>이번 달<\/span><strong>16<small>개 질문<\/small><\/strong><p>추정 비용 <b>\$0\.0120<\/b>/);
  assert.match(html, /GPT 답변 켜짐<\/span><span class="oh-chip">gpt-6-luna<\/span><span class="oh-chip">12월 20일부터 기록/);
  const plots = [...html.matchAll(/<div class="oh-plot" aria-hidden="true">([\s\S]*?)<\/div>/g)].map(match => match[1]);
  assert.equal(plots.length, 2);
  for (const plot of plots) assert.equal([...plot.matchAll(/<span class="oh-col"><i class="p(\d+)">/g)].length, 30);
  // 12 questions on the busiest day set the axis to 20; today's 4 are a fifth of it.
  assert.match(plots[0], /data-at="top"><span>20개<\/span>/);
  assert.match(plots[0], /<i class="p20"><\/i><span class="oh-tip"><b>12월 28일<\/b>4개<\/span><\/span>$/);
  assert.match(plots[0], /<i class="p60"><\/i><span class="oh-tip"><b>12월 20일<\/b>12개/);
  assert.match(plots[1], /data-at="top"><span>\$0\.0100<\/span>[\s\S]*data-at="base"><span>\$0<\/span>/);
  assert.match(html, /<tr><th scope="row">12월 28일<\/th><td>4<\/td><td>3<\/td><td>6<\/td><td>18,600<\/td><td>930<\/td><td>\$0\.0027<\/td><\/tr><tr><th scope="row">12월 20일<\/th><td>12<\/td>/);
  assert.match(html, /<a href="\/admin\/ai\?period=month#detail" aria-current="true">이번 달<\/a>/);
  assert.equal([...html.matchAll(/aria-current="true"/g)].length, 1);
  assert.match(html, /질문 16개 가운데 GPT가 받은 질문은 15개입니다\. GPT까지 간 질문은 평균 2\.4초 걸렸습니다\./);
  assert.match(html, /<th scope="row">답 쓰기<\/th><td>3<\/td><td>0<\/td><td>18,600<\/td><td>0<\/td><td>930<\/td><td>\$0\.0116<\/td>/);
  assert.match(html, /aria-label="최근 24시간" aria-valuemin="0" aria-valuemax="200" aria-valuenow="16"/);
  assert.match(html, /청구서가 아닙니다/);
  assert.match(html, /질문과 답의 내용, 누가 물었는지는 저장하지 않습니다/);
  const today = renderUsage(usage(), ask, "today");
  assert.match(today, /질문 4개 가운데 GPT가 받은 질문은 3개입니다/);
  assert.match(today, /<a href="\/admin\/ai\?period=today#detail" aria-current="true">오늘<\/a>/);
});

test("the usage page says when it shows only what this server counted, or nothing", () => {
  assert.doesNotMatch(renderUsage(usage(), ask, "month"), /class="oh-notice"/);
  assert.match(renderUsage(usage("memory", "not-configured"), ask, "month"), /DB가 연결되지 않아 저장된 기록을 읽지 못했습니다\.<\/strong>이 서버가 켜진 뒤\(12월 28일 06:05 KST\) 직접 센 것만/);
  assert.match(renderUsage(usage("memory", "unavailable"), ask, "month"), /지금은 DB에서 기록을 읽지 못했습니다/);
  assert.match(renderUsage(usage(), { ...ask, enabled: false }, "month"), /data-tone="warn">GPT 답변 꺼짐/);
  assert.match(renderUsage(usage(), { ...ask, enabled: false }, "month", true), /이 편집 서버에는 OpenAI 키가 없음/);
  const empty = renderUsage({ summary: summarize([], "2026-12-28"), source: "database", reason: null, since: "2026-12-27T21:05:00.000Z" }, ask, "all");
  assert.equal([...empty.matchAll(/아직 기록이 없습니다/g)].length, 2);
  assert.match(empty, /아직 기록 없음<\/span>/);
  assert.match(empty, /<th scope="row">기록 없음<\/th>/);
  strict(renderUsageUnavailable());
  assert.match(renderUsageUnavailable(), /role="alert">AI 사용량을 지금 불러오지 못했습니다/);
});
