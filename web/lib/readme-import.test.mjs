import assert from "node:assert/strict";
import test from "node:test";
import { copyableImage, diffLines, fetchImage, fetchReadme, importableRepository, prepareReadme, replaceImages, repositoryImages } from "./readme-import.ts";
import { renderMarkdown } from "./markdown.ts";

const repository = "owner/app";
const sha = "a".repeat(40);
const file = text => ({ repository, branch: "main", path: "README.md", sha, text });
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
const github = [{ kind: "github", url: "https://github.com/owner/app" }];

test("only an explicitly linked public source can be imported", () => {
  assert.equal(importableRepository({ links: github }), repository);
  assert.equal(importableRepository({ links: github, clientOwnedCode: true }), null);
  assert.equal(importableRepository({ links: github, sourceVisibility: "private" }), null);
  assert.equal(importableRepository({ links: [{ kind: "githubOrganization", url: "https://github.com/owner" }] }), null);
  assert.equal(importableRepository({}), null);
});

test("docs/lab.md wins over README and private repositories are refused", async () => {
  const calls = [];
  const content = path => ({ encoding: "base64", content: Buffer.from("# 본문\r\n글").toString("base64"), path, sha });
  const server = answers => async (url, options) => {
    assert.equal(options.headers.Authorization, undefined);
    const path = String(url).replace("https://api.github.com/repos/owner/app", "");
    calls.push(path);
    return answers[path] ? json(answers[path]) : json({}, 404);
  };
  const info = { private: false, default_branch: "main" };
  assert.equal((await fetchReadme(repository, server({ "": info, "/contents/docs/lab.md": content("docs/lab.md"), "/readme": content("README.md") }))).path, "docs/lab.md");
  const readme = await fetchReadme(repository, server({ "": info, "/readme": content("README.md") }));
  assert.deepEqual([readme.path, readme.text], ["README.md", "# 본문\n글"]);
  await assert.rejects(fetchReadme(repository, server({ "": { ...info, private: true } })), /공개 저장소/);
  await assert.rejects(fetchReadme(repository, server({ "": info })), /README가 없습니다/);
  await assert.rejects(fetchReadme("owner/app/../../x", server({})), /주소/);
});

test("prepares links, images, badges and common HTML", () => {
  const body = prepareReadme(file([
    "# 앱", "[![build](https://img.shields.io/x.svg)](https://ci.example)", "<p align=\"center\"><img src=\"docs/a.png\" alt=\"첫 화면\" width=\"300\"></p>",
    "[문서](docs/guide.md) [루트](/LICENSE) [목차](#기능) [밖](https://example.com)", "![둘](./docs/b.png)",
    "```html\n<img src=\"keep.png\">\n[x](keep.md)\n```", "<details><summary>더 보기</summary>\n\n숨은 글\n\n</details>",
  ].join("\n\n")), "앱");
  assert.doesNotMatch(body, /^# 앱|shields|<p|<details/m);
  assert.match(body, /!\[첫 화면\]\(https:\/\/raw\.githubusercontent\.com\/owner\/app\/main\/docs\/a\.png\)/);
  assert.match(body, /\[문서\]\(https:\/\/github\.com\/owner\/app\/blob\/main\/docs\/guide\.md\) \[루트\]\(https:\/\/github\.com\/owner\/app\/blob\/main\/LICENSE\) \[목차\]\(#기능\) \[밖\]\(https:\/\/example\.com\)/);
  assert.match(body, /<img src="keep\.png">\n\[x\]\(keep\.md\)/);
  assert.match(body, /\*\*더 보기\*\*\n\n숨은 글/);
  assert.deepEqual(repositoryImages(body, repository).map(item => item.alt), ["첫 화면", "둘"]);
});

test("only the address of a link changes, and code keeps its blank lines", () => {
  const code = "```py\na = \"\"\"x\n\n\ny  \"\"\"   \n```";
  const body = prepareReadme(file(["글", '[docs/guide.md](docs/guide.md "docs/guide.md")', '![docs/a.png](docs/a.png "docs/a.png")', "줄   \n\n\n\n끝", code, "- 목록\n\n  ```sh\n  a\n\n\n  b\n  ```"].join("\n\n")), "앱");
  assert.ok(body.includes('[docs/guide.md](https://github.com/owner/app/blob/main/docs/guide.md "docs/guide.md")'), body);
  assert.ok(body.includes('![docs/a.png](https://raw.githubusercontent.com/owner/app/main/docs/a.png "docs/a.png")'), body);
  assert.ok(body.includes(code) && body.includes("  a\n\n\n  b"), body);
  assert.ok(body.includes("줄\n\n끝"));
});

test("reference-style images are copied and reference-style badges are dropped", () => {
  const body = prepareReadme(file("글 ![첫 [화면]][Shot]\n\n[![빌드][badge]][ci] ![없는][none]\n\n[원본][shot]\n\n[shot]: docs/a(1).png\n[badge]: https://img.shields.io/x.svg\n[ci]: https://ci.example"), "앱");
  const own = "https://raw.githubusercontent.com/owner/app/main/docs/a(1).png";
  assert.deepEqual(repositoryImages(body, repository), [{ url: own, alt: "첫 [화면]" }]);
  const html = renderMarkdown(body);
  assert.ok(!html.includes("빌드") && html.includes('href="https://github.com/owner/app/blob/main/docs/a(1).png"'), html);
  assert.match(renderMarkdown(replaceImages(body, new Map([[own, "/project-media/11111111-2222-3333-4444-555555555555"]]))), /<img src="\/project-media\/[^"]+" alt="첫 \[화면\]"/);
});

test("copies only this repository's images and replaces image addresses alone", async () => {
  const own = "https://raw.githubusercontent.com/owner/app/main/a.png";
  assert.equal(copyableImage(own, repository), true);
  for (const url of ["https://raw.githubusercontent.com/other/app/main/a.png", "http://raw.githubusercontent.com/owner/app/a.png",
    "https://example.com/a.png", "https://github.com/owner/app/blob/main/a.png", "https://169.254.169.254/"]) assert.equal(copyableImage(url, repository), false);
  const stored = "/project-media/11111111-2222-3333-4444-555555555555";
  const body = replaceImages(`![가](${own}) [원본](${own})`, new Map([[own, stored]]));
  assert.equal(body, `![가](${stored}) [원본](${own})`);
  assert.match(renderMarkdown(body), /<img src="\/project-media\//);
  await assert.rejects(fetchImage(own, repository, async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/" } })), /내려받지/);
  assert.equal(String(await fetchImage(own, repository, async () => new Response("png"))), "png");
});

test("shows what an import would change", () => {
  assert.deepEqual(diffLines("가\n나\n다", "가\n라\n다"), [
    { kind: "same", text: "가" }, { kind: "remove", text: "나" }, { kind: "add", text: "라" }, { kind: "same", text: "다" }]);
  assert.deepEqual(diffLines("", "가"), [{ kind: "add", text: "가" }]);
});
