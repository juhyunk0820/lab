import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { field } from "./fixtures.mjs";
import { PUBLIC_ORIGIN } from "../../web/lib/site-origin.ts";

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
  // Search engines and share cards get the public address, whichever address the page was opened with.
  const address = `${PUBLIC_ORIGIN}/blog/${slug}`;
  assert.ok(published.text.includes(`rel="canonical" href="${address}"`) && published.text.includes(`property="og:url" content="${address}"`));
  assert.ok((await read("/sitemap.xml")).text.includes(`<loc>${address}</loc>`));
  assert.ok((await read("/robots.txt")).text.includes(`Sitemap: ${PUBLIC_ORIGIN}/sitemap.xml`));
  const edit = await editor(notePath);
  assert.equal((await post(notePath, { action: "withdraw", confirm: "1", revision: field(edit.text, "revision") })).status, 303);
  assert.equal((await read("/blog/" + slug)).status, 404, "a withdrawn note is private");
  const again = await editor(notePath + "?view=preview");
  assert.equal((await post(notePath, { action: "publish", confirm: "1", revision: field(again.text, "revision") })).status, 303);
  assert.equal((await read("/blog/" + slug)).status, 200);

  // Services: the public table shows what the editor process measured, never the health address.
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

/**
 * What was added after N1: a project's own service status, unpublished changes, earlier publications, note removal,
 * alert settings and view counts. It leaves one published project behind. `gateway` takes the same options as `read`.
 */
export async function checkInsight({ editor, read, post, gateway, editPath, healthUrl }) {
  const mark = randomUUID().slice(0, 8);
  const slug = "insight-check-" + mark;
  const title = "부가 기능 검증 " + mark;
  const listed = async () => {
    const { text } = await editor(editPath);
    const at = text.indexOf(slug);
    return text.slice(text.lastIndexOf("<li>", at), text.indexOf("</li>", at));
  };
  const draft = { title, summary: title + "의 요약", kind: "personal", progress: "in-progress", art: "host", updatedAt: "2026-12-27", tags: "검증", body: "## 첫 본문 " + mark };
  const created = await post(editPath, { action: "create", slug, ...draft });
  assert.equal(created.status, 303, "create project: " + created.text.slice(0, 300));
  const path = `${editPath}/${created.headers.get("location").split("/").at(-1).split("?")[0]}`;
  const revision = async () => field((await editor(path)).text, "revision");
  const act = async (action, values = {}) => (await post(path, { action, revision: await revision(), ...values })).status;
  assert.equal(await act("publish", { confirm: "1" }), 303);
  assert.ok(!(await listed()).includes("발행 안 한 변경"));

  // Unpublished changes are marked, and an earlier publication returns to the draft without touching the public page.
  assert.equal(await act("save", { ...draft, body: "## 고친 본문 " + mark }), 303);
  assert.ok((await listed()).includes("발행 안 한 변경"));
  assert.equal(await act("publish", { confirm: "1" }), 303);
  assert.ok(!(await listed()).includes("발행 안 한 변경"));
  const publication = /<select name="publication">[\s\S]*?<option value="(\d+)"(?=[^>]*selected)/.exec((await editor(path)).text)?.[1];
  assert.ok(publication, "the earlier publication is offered");
  assert.equal(await act("revert", { publication }), 400, "going back needs confirmation");
  assert.equal(await act("revert", { publication: "999999", confirm: "1" }), 400);
  assert.equal(await act("revert", { publication, confirm: "1" }), 303);
  assert.ok((await editor(path + "?view=preview")).text.includes("첫 본문 " + mark));
  assert.ok((await read("/projects/" + slug)).text.includes("고친 본문 " + mark), "the public page waits for publication");
  assert.equal(await act("publish", { confirm: "1" }), 303);
  assert.ok((await read("/projects/" + slug)).text.includes("첫 본문 " + mark));

  // A service connected to the project appears on its page at once, with the first answer already stored.
  const servicesPath = editPath + "/services";
  const key = [...(await editor(servicesPath)).text.matchAll(/<option value="([^"]+)"[^>]*>([^<]*)</g)].find(option => option[2] === title)?.[1];
  assert.ok(key, "the project can be connected");
  const name = "연결 서비스 " + mark;
  const url = "https://service.example.test/" + mark;
  assert.equal((await post(servicesPath, { action: "create", name, description: "", publicUrl: url, healthUrl, projectId: key, position: "2", visible: "1" })).status, 303);
  const page = (await read("/projects/" + slug)).text;
  assert.ok(page.includes(name) && page.includes(url) && /data-state="healthy"/.test(page));
  assert.ok(!page.includes(healthUrl), "the health address stays private");

  // Alerts: only known services, and the stored address is never shown again.
  const webhook = "https://ntfy.sh/lab-check-" + mark;
  assert.equal((await post(servicesPath, { action: "alert", webhook: "https://service.example.test/hook" })).status, 400);
  assert.equal((await post(servicesPath, { action: "alert", webhook })).status, 303);
  const settings = (await editor(servicesPath)).text;
  assert.ok(settings.includes("ntfy로 보냅니다") && !settings.includes(webhook));
  assert.equal((await post(servicesPath, { action: "alertOff", confirm: "1" })).status, 303);
  assert.ok(!(await editor(servicesPath)).text.includes("ntfy로 보냅니다"));

  // A public note cannot be deleted; a withdrawn one can.
  const notesPath = editPath + "/notes";
  const note = await post(notesPath, { action: "create", slug, title, summary: title, category: "development", publishedAt: "2026-12-27", projectId: "", body: "본문" });
  const notePath = notesPath + "/" + note.headers.get("location").split("/").at(-1).split("?")[0];
  const noteAct = async (action, values = { confirm: "1" }) => (await post(notePath, { action, revision: field((await editor(notePath)).text, "revision"), ...values })).status;
  assert.equal(await noteAct("publish"), 303);
  assert.equal(await noteAct("remove"), 409);
  assert.equal(await noteAct("withdraw"), 303);
  assert.equal(await noteAct("remove", {}), 400, "deletion needs confirmation");
  assert.equal(await noteAct("remove"), 303);
  assert.equal((await editor(notePath)).status, 404);

  // Views: only a page a person opened through the gateway counts, and nothing a visitor sends can add to it.
  const statsPath = editPath + "/stats";
  assert.equal((await read(statsPath)).status, 404);
  const person = { "user-agent": "Mozilla/5.0 (Windows NT 10.0) LabCheck/1.0" };
  const views = "/projects/" + slug;
  if (gateway) {
    for (const headers of [person, person]) assert.equal((await gateway(views, { headers })).status, 200);
    for (const headers of [{ "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)", "x-lab-visit": "1" }, { ...person, "sec-purpose": "prefetch" }, { "user-agent": "curl/8" }]) await gateway(views, { headers });
    await gateway(views, { method: "HEAD", headers: person });
    assert.equal((await gateway(statsPath)).status, 404);
    assert.equal((await gateway("/")).headers.get("x-robots-tag"), null, "public pages may be indexed");
  } else {
    for (let i = 0; i < 2; i++) await read(views, { headers: { "x-lab-visit": "1" } });
    await read(views);
  }
  let counted;
  for (let attempt = 0; attempt < 15 && counted !== "2"; attempt++) {
    await delay(1000);
    counted = new RegExp(`<th scope="row">${views}</th><td>(\\d+)</td>`).exec((await editor(statsPath)).text)?.[1];
  }
  assert.equal(counted, "2");
  return { revert: "draft only until published", projectService: "healthy", alert: "stored, hidden, removed", noteRemoval: "private notes only", views: 2 };
}

function rowOf(html, name) {
  const at = html.indexOf(">" + name + "</th>");
  assert.ok(at >= 0, "service row: " + name);
  const start = html.lastIndexOf("<tr", at);
  return html.slice(start, html.indexOf("</tr>", at));
}
