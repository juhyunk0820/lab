import assert from "node:assert/strict";
import test from "node:test";
import { renderMarkdown, sectionsToMarkdown } from "./markdown.ts";

const photo = "/project-media/11111111-2222-3333-4444-555555555555";

test("renders the parts a README uses", () => {
  const html = renderMarkdown("# 제목\n\n## 기능\n\n- 하나\n- [x] 둘\n\n| 층 | 값 |\n|---|--:|\n| A | `1` |\n\n```ts\nconst a = \"<b>\";\n```\n\n**굵게** ~~취소~~[^1]\n\n[^1]: 각주입니다.\n");
  assert.match(html, /<h2 id="md-제목">제목<\/h2><h2 id="md-기능">기능<\/h2>/);
  assert.match(html, /<ul><li>하나<\/li><li><input type="checkbox" disabled checked aria-label="완료"> 둘<\/li><\/ul>/);
  assert.match(html, /<th scope="col" class="md-right">값<\/th>.*<td class="md-right"><code>1<\/code><\/td>/);
  assert.match(html, /<code>const a = &quot;&lt;b&gt;&quot;;<\/code>/);
  assert.match(html, /<sup><a href="#md-note-1"/);
  assert.match(html, /<li id="md-note-1"><p>각주입니다\.<\/p><\/li>/);
});

test("never emits source HTML, scripts or unsafe addresses", () => {
  const html = renderMarkdown([
    "<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "글 <b onclick=x>안</b>",
    "[a](javascript:alert(1)) [b](data:text/html,x) [c](//evil.example) [d](https://user:pw@example.com) [e](/\\evil.example)",
    "![x\" onerror=\"alert(1)](https://example.com/a.png)", "[f](https://example.com/?q=\"><script>)",
  ].join("\n\n"));
  assert.doesNotMatch(html, /<script|<img|<b[ >]|javascript:|data:text|user:pw|href="\/\/|\\evil/i);
  assert.doesNotMatch(html, /<[^>]*\sonerror=/i);
  assert.match(html, /글 안/);
  assert.match(html, /\(외부 이미지\)<\/a>/);
});

test("only Lab photos load, through the address the page chooses", () => {
  assert.match(renderMarkdown(`![화면](${photo})`), new RegExp(`<img src="${photo}" alt="화면"`));
  assert.match(renderMarkdown(`![화면](${photo})`, id => "/admin/x/" + id), /<img src="\/admin\/x\/11111111-/);
  assert.doesNotMatch(renderMarkdown(`![화면](${photo}/../../admin)`), /<img/);
  assert.equal((renderMarkdown("[![사진](https://a.example/a.png)](https://b.example/)").match(/<a /g) ?? []).length, 1);
});

test("anchors match repeated headings and in-page links", () => {
  const html = renderMarkdown("[이동](#기능-목록)\n\n## 기능 목록\n\n## 기능 목록");
  assert.match(html, /href="#md-기능-목록"/);
  assert.match(html, /id="md-기능-목록".*id="md-기능-목록-1"/);
  const ids = [...renderMarkdown("# a\n\n# a\n\n# a-1\n\n# a").matchAll(/id="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(ids, ["md-a", "md-a-1", "md-a-1-1", "md-a-2"], "no two headings share an address");
});

test("older sections keep their text", () => {
  assert.equal(sectionsToMarkdown([{ heading: "가", paragraphs: ["나", "다"] }]), "## 가\n\n나\n\n다");
  const paragraphs = ["Use <Type> here & <b>there</b>.", "snake_case와 C#, 2 * 3 * 4", "**굵지 않은** 별표", "- 목록이 아닌 줄", "1. 순서가 아닌 줄", "https://example.com/a_b_c 와 [대괄호](x)", "첫 줄\n---"];
  const html = renderMarkdown(sectionsToMarkdown([{ heading: "Types <T> #", paragraphs }]));
  const shown = html.replace(/<[^>]+>/g, "\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\n+/g, "\n");
  for (const text of ["Types <T> #", ...paragraphs.filter(text => !text.startsWith("https"))]) assert.ok(shown.includes(text), text);
  assert.ok(shown.includes("[대괄호](x)") && html.includes('href="https://example.com/a_b_c"'));
  assert.equal(sectionsToMarkdown([{ heading: "가", paragraphs: ["snake_case는 그대로"] }]), "## 가\n\nsnake_case는 그대로", "nothing is escaped without need");
});
