import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { field } from "./fixtures.mjs";

/**
 * Notes, services and home content through the owner editor, then the public pages.
 * `editor`, `read` and `post` are the acceptance helpers; `gateway` is optional; `healthUrl` answers 200 from the web process.
 * It leaves one published note, two services and a saved home layout behind, so run it last.
 */
export async function checkContent({ editor, read, post, gateway, editPath, healthUrl }) {
  const notesPath = editPath + "/notes";
  const servicesPath = editPath + "/services";
  const sitePath = editPath + "/site";
  const mark = randomUUID().slice(0, 8);
  const slug = "content-check-" + mark;
  const title = "글 편집 검증 " + mark;
  const note = { title, summary: title + "의 요약", category: "development", publishedAt: "2026-12-27", projectId: "",
    body: `## 마크다운 본문 ${mark}\n\n| 단계 | 결과 |\n| --- | --- |\n| 발행 | 공개 |\n\n<script>window.leak${mark}=1</script>\n\n- 목록 항목` };

  for (const path of [notesPath, servicesPath, sitePath]) {
    assert.equal((await editor(path)).status, 200, path);
    assert.equal((await editor(path, { cookie: null })).status, 404, path + " needs the owner session");
    assert.equal((await read(path)).status, 404, path + " is absent from the public web");
    if (gateway) assert.equal((await gateway(path)).status, 404, path + " is absent from the gateway");
  }

  // Note: private draft, sanitized preview, publication, withdrawal.
  assert.equal((await post(notesPath, { action: "create", slug, ...note, csrf: "wrong" })).status, 403);
  assert.equal((await post(notesPath, { action: "create", slug, ...note, extra: "1" })).status, 400, "unknown form field");
  const created = await post(notesPath, { action: "create", slug, ...note });
  assert.equal(created.status, 303, "create note: " + created.text.slice(0, 300));
  const notePath = notesPath + "/" + created.headers.get("location").split("/").at(-1).split("?")[0];
  assert.match(notePath, /\/[a-f0-9-]{36}$/);
  assert.equal((await post(notesPath, { action: "create", slug, ...note })).status, 409, "the address is taken");
  assert.equal((await read("/blog/" + slug)).status, 404, "a draft note is private");
  const preview = await editor(notePath + "?view=preview");
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get("cache-control"), /private.*no-store/);
  assert.match(preview.text, /<table>/);
  assert.ok(!preview.text.includes("leak" + mark), "raw HTML is dropped from the preview");
  const revision = field(preview.text, "revision");
  assert.equal((await post(notePath, { action: "publish", confirm: "1", revision: String(Number(revision) + 1) })).status, 409, "stale revision");
  assert.equal((await post(notePath, { action: "publish", revision })).status, 400, "publication needs confirmation");
  assert.equal((await post(notePath, { action: "publish", confirm: "1", revision })).status, 303);
  const published = await read("/blog/" + slug);
  assert.equal(published.status, 200);
  assert.ok(published.text.includes(title));
  assert.match(published.text, /<table>/);
  assert.ok(!published.text.includes("leak" + mark), "raw HTML never reaches the public page");
  assert.ok((await read("/blog")).text.includes(title));
  // The sitemap exists only where a public https origin is registered; the isolated stack has none.
  const sitemap = await read("/sitemap.xml");
  if (sitemap.status === 200) assert.ok(sitemap.text.includes("/blog/" + slug));
  else assert.equal(sitemap.status, 404);
  const edit = await editor(notePath);
  assert.equal((await post(notePath, { action: "withdraw", confirm: "1", revision: field(edit.text, "revision") })).status, 303);
  assert.equal((await read("/blog/" + slug)).status, 404, "a withdrawn note is private");
  const again = await editor(notePath + "?view=preview");
  assert.equal((await post(notePath, { action: "publish", confirm: "1", revision: field(again.text, "revision") })).status, 303);
  assert.equal((await read("/blog/" + slug)).status, 200);

  // Services: the public table shows what the web process measured, never the health address.
  const service = (name, values) => ({ action: "create", name, description: name + " 설명", publicUrl: "", projectId: "", position: "1", visible: "1", ...values });
  const up = "응답 서비스 " + mark;
  const down = "무응답 서비스 " + mark;
  const hidden = "숨긴 서비스 " + mark;
  assert.equal((await post(servicesPath, service(up, { publicUrl: "http://service.example.test/" }))).status, 400, "the public address must be https");
  assert.equal((await post(servicesPath, service(up, { healthUrl: "http://user:secret@127.0.0.1:9/" }))).status, 400, "no credentials in a health address");
  assert.equal((await post(servicesPath, service(up, { healthUrl, publicUrl: "https://service.example.test/" + mark }))).status, 303);
  assert.equal((await post(servicesPath, service(down, { healthUrl: "http://127.0.0.1:9/" + mark }))).status, 303);
  assert.equal((await post(servicesPath, service(hidden, { healthUrl, visible: "" }))).status, 303);
  let home;
  for (let attempt = 0; attempt < 10; attempt++) {
    home = (await read("/")).text;
    if (!rowOf(home, up).includes("확인 전") && !rowOf(home, down).includes("확인 전")) break;
    await delay(1000);
  }
  assert.match(rowOf(home, up), /data-state="healthy"/);
  assert.ok(rowOf(home, up).includes("https://service.example.test/" + mark), "the public address is offered");
  assert.match(rowOf(home, down), /data-state="stopped"/);
  assert.ok(!home.includes(hidden), "a hidden service is not listed");
  assert.ok(!home.includes(healthUrl) && !home.includes("127.0.0.1:9/" + mark), "health addresses stay private");

  // Home layout: saved content replaces the built-in defaults.
  const site = await editor(sitePath);
  const career = "2026 | 홈 구성 검증 " + mark + " | 편집 화면에서 저장";
  const layout = { action: "save", revision: field(site.text, "revision"), featured1: "", featured2: "", featured3: "",
    stack: "검증 | 홈 구성을 DB에서 읽습니다 " + mark, career };
  assert.equal((await post(sitePath, { ...layout, stack: "구분선 없는 줄" })).status, 400);
  assert.equal((await post(sitePath, layout)).status, 303);
  assert.equal((await post(sitePath, { ...layout, career: career + " 다시" })).status, 409, "stale revision");
  home = (await read("/")).text;
  assert.ok(home.includes("홈 구성 검증 " + mark) && home.includes("홈 구성을 DB에서 읽습니다 " + mark));
  return { note: "draft 404, publish 200, withdraw 404, republish 200", rawHtml: "dropped", services: ["healthy", "stopped", "hidden"], homeLayout: "saved" };
}

function rowOf(html, name) {
  const at = html.indexOf(">" + name + "</th>");
  assert.ok(at >= 0, "service row: " + name);
  const start = html.lastIndexOf("<tr", at);
  return html.slice(start, html.indexOf("</tr>", at));
}
