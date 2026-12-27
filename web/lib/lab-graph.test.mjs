import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { buildGraph, cleanQuestion, factHolds, passages, RELATIONS, retrieve, sourceText } from "./lab-graph.ts";
import { AskBudget } from "./lab-graph-budget.ts";
import { vectorIndex } from "./lab-graph-index.ts";
import { layoutGraph, roomForNames, MAP_HEIGHT, MAP_WIDTH } from "./lab-graph-layout.ts";
import { shownSections } from "./lab-graph-text.ts";
import { answer, checkedSentences, embed, pickStarts } from "./lab-graph-openai.ts";

const load = async path => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const content = await load("../content/public.json");
const { releases } = await load("../content/releases.json");
const input = extra => ({ projects: content.projects, notes: content.notes, services: [], releases, facts: [], ...extra });
const graph = buildGraph(input());
const fact = { project: "healing-sound", relation: "decided", name: "기기 시간을 기준으로 표시", summary: "기기의 시간을 기준으로 삼았습니다.", technologies: ["BLE", "Kotlin"], quote: "연결된 기기의 시간을 기준으로 타이머를 표시했습니다" };

test("every relation follows the ontology and points at an existing node", () => {
  assert.ok(graph.edges.length > 50);
  for (const edge of graph.edges) {
    const rule = RELATIONS[edge.type];
    assert.equal(graph.nodes.get(edge.from).type, rule.from);
    if (rule.to) assert.equal(graph.nodes.get(edge.to).type, rule.to);
  }
});

test("a technology shared by projects is one node", () => {
  const native = [...graph.nodes.values()].filter(node => node.name === "React Native");
  assert.equal(native.length, 1);
  assert.equal(graph.links.get(native[0].id).length, content.projects.filter(project => project.tags.includes("React Native")).length);
});

test("a named technology leads to every project that uses it", () => {
  const trail = retrieve(graph, "React Native로 만든 프로젝트는 무엇인가요?");
  assert.deepEqual([trail.starts[0].name, trail.starts[0].by], ["React Native", "name"]);
  const names = trail.sources.filter(source => source.type === "project").map(source => source.name);
  for (const project of content.projects.filter(item => item.tags.includes("React Native"))) assert.ok(names.includes(project.title), project.title);
  assert.ok(trail.steps.every(step => trail.sources.some(source => source.id === step.to)));
});

test("the graph reaches a client through its projects in two hops", () => {
  const trail = retrieve(graph, "대모산개발단과 어떤 일을 했나요?");
  assert.equal(trail.starts[0].type, "organization");
  assert.ok(trail.steps.some(step => step.hop === 1 && step.toName === "Healing Sound"));
  assert.ok(trail.steps.some(step => step.hop === 2 && step.toName === "BLE"));
});

test("a question about nothing here finds nothing", () => {
  assert.deepEqual(retrieve(graph, "quantum zebra").sources, []);
});

test("vectors find a node that shares no words with the question", () => {
  const target = "project:artiv";
  const nodes = new Map([...graph.nodes.keys()].map(id => [id, id === target ? [1, 0] : [0, 1]]));
  const trail = retrieve(graph, "quantum zebra", { query: [1, 0], nodes });
  assert.deepEqual(trail.starts.map(item => [item.id, item.by]), [[target, "meaning"]]);
  assert.ok(trail.steps.some(step => step.toName === "Spring Boot"));
});

test("two named technologies are intersected by the graph, not by GPT", () => {
  const trail = retrieve(graph, "PostgreSQL과 React Native를 함께 쓴 프로젝트는?");
  const line = trail.sources.map(source => source.text).find(text => text.includes("모두와 이어진 것"));
  assert.match(line, /모두와 이어진 것 1개: 프로젝트 Artiv \//);
  assert.ok(trail.sources.some(source => source.name === "Artiv"));
  const none = retrieve(graph, "LightGBM과 Expo를 함께 쓴 프로젝트는?");
  assert.ok(none.sources.some(source => source.text.includes("모두와 이어진 것 0개")));
  assert.ok(!retrieve(graph, "React Native로 만든 프로젝트는?").sources.some(source => source.text.includes("모두와 이어진 것")));
  assert.deepEqual(retrieve(graph, "React Native로 만든 프로젝트는?").starts.filter(start => start.by === "name").map(start => start.name), ["React Native"], "the shorter name inside it is not a second name");
  const apart = retrieve(graph, "React와 React Native를 모두 쓴 프로젝트는?");
  assert.deepEqual(apart.starts.filter(start => start.by === "name").map(start => start.name).sort(), ["React", "React Native"], "written apart, both count");
  assert.ok(apart.sources.some(source => source.text.includes("React Native, React 모두와 이어진 것") || source.text.includes("React, React Native 모두와 이어진 것")));
});

test("every project is in view, and the added ones are marked", () => {
  const { sources, steps } = retrieve(graph, "지금도 진행 중인 프로젝트는?");
  assert.equal(sources.filter(source => source.type === "project").length, content.projects.length);
  assert.deepEqual(sources.map(source => source.n), sources.map((_, index) => index + 1));
  const added = sources.filter(source => source.overview);
  assert.ok(added.length && added.every(source => source.type === "project" && !steps.some(step => step.to === source.id)));
});

test("a node GPT picked leads to its project", () => {
  const trail = retrieve(graph, "머신러닝을 써 본 프로젝트가 있나요?", undefined, ["technology:lightgbm", "technology:none"]);
  assert.deepEqual([trail.starts[0].name, trail.starts[0].by], ["LightGBM", "picked"]);
  assert.ok(trail.steps.some(step => step.hop === 1 && step.to === "project:ai-traffic-navigation"));
});

test("an extracted fact stays only while its quote is published", () => {
  const project = content.projects.find(item => item.id === "healing-sound");
  assert.equal(factHolds(fact, project), true);
  assert.equal(factHolds({ ...fact, quote: "본문에 없는 문장을 지어냈습니다" }, project), false);
  assert.equal(factHolds({ ...fact, quote: "." }, project), false);
  const topics = [...buildGraph(input({ facts: [fact, { ...fact, name: "없는 말", quote: "본문에 없는 문장을 지어냈습니다" }] })).nodes.values()].filter(node => node.type === "topic");
  assert.deepEqual(topics.map(node => node.name), [fact.name]);
  const extended = buildGraph(input({ facts: [fact] }));
  assert.ok(sourceText(extended, extended.nodes.get("project:healing-sound")).includes(`내린 결정 1개: ${fact.name}(${fact.summary})`), "a project explains its decisions");
  assert.deepEqual(extended.edges.filter(edge => edge.type === "appliedTo").map(edge => edge.from), ["technology:ble"], "a technology the project does not list is ignored");
});

test("the committed facts file is valid", async () => {
  const file = await load("../content/graph-facts.json");
  assert.equal(file.version, 1);
  for (const item of file.facts) assert.ok(factHolds(item, content.projects.find(project => project.id === item.project)), item.name);
  for (const item of file.facts) {
    assert.ok(["solved", "decided", "provides"].includes(item.relation));
    for (const key of ["project", "name", "summary", "quote"]) assert.ok(typeof item[key] === "string" && item[key].trim(), key);
    assert.ok(Array.isArray(item.technologies));
  }
});

test("markdown bodies become plain passages under their headings", () => {
  const parts = passages({ sections: shownSections("머리말 **굵게**\n\n## 구조\n- [링크](https://a.example) 글\n\n```sh\nsecret command\n```\n![그림](/project-media/x)\n" + "긴 문장입니다. ".repeat(200)) });
  assert.deepEqual(parts[0], { heading: "소개", text: "머리말 굵게" });
  assert.ok(parts[1].text.startsWith("링크 글") && parts.slice(1).every(part => part.heading === "구조" && part.text.length <= 900));
  assert.ok(!JSON.stringify(parts).includes("secret command") && !JSON.stringify(parts).includes("그림"));
});

test("what a page does not show is no evidence", () => {
  const quote = "연결된 기기의 시간을 기준으로 타이머를 표시했습니다";
  const project = body => ({ id: "p", slug: "p", title: "P", summary: "요약", tags: [], sections: shownSections(body) });
  const held = { project: "p", relation: "decided", name: "기준", summary: "", technologies: [], quote };
  assert.equal(factHolds(held, project(`## 결정\n${quote}.`)), true);
  assert.equal(factHolds(held, project(`## 결정\n<!--\n${quote}.\n-->\n다른 문장입니다.`)), false, "a comment over several lines");
  assert.equal(factHolds(held, project(`## 결정\n앞 문장 <!-- ${quote}. --> 뒤 문장`)), false, "a comment inside a line");
  assert.equal(factHolds(held, project(`<details>\n<summary>접힌 글</summary>\n${quote}.\n</details>`)), false, "a block of raw HTML is dropped by the page");
  const table = shownSections("| 이름 | 값 |\n| --- | --- |\n| 가 | 나 |\n\n> 인용한 말\n\n1. 첫째\n   - 속 항목");
  assert.deepEqual(table, [{ heading: "소개", paragraphs: ["이름 값", "가 나", "인용한 말", "첫째", "속 항목"] }]);
});

test("the same fact name in two projects keeps each project's own words", () => {
  const second = content.projects.find(item => item.id !== "healing-sound");
  const other = { ...fact, project: second.id, summary: "다른 프로젝트의 설명입니다.", technologies: [], quote: second.summary.slice(0, 12) };
  assert.ok(factHolds(other, second));
  const both = buildGraph(input({ facts: [fact, other] }));
  const topics = [...both.nodes.values()].filter(node => node.type === "topic");
  assert.deepEqual(topics.map(node => [node.name, node.text, node.href]), [[fact.name, fact.summary, "/projects/healing-sound"], [fact.name, other.summary, `/projects/${second.slug}`]]);
  assert.deepEqual(both.edges.filter(edge => edge.type === "appliedTo").map(edge => edge.to), [topics[0].id], "a technology is tied to its own project's fact only");
});

test("a long relation list says how many names are missing", () => {
  const projects = Array.from({ length: 25 }, (_, i) => ({ ...content.projects[0], id: `p${i}`, slug: `p${i}`, title: `P${i}`, tags: ["Docker"] }));
  const many = buildGraph(input({ projects, notes: [], releases: [] }));
  assert.match(sourceText(many, many.nodes.get("technology:docker")), /25개: .* 외 5개$/);
});

test("the picture is the same every time and stays inside its frame", () => {
  const map = layoutGraph(graph);
  assert.deepEqual(layoutGraph(graph), map);
  assert.ok(map.nodes.every(node => node.x >= 0 && node.x <= MAP_WIDTH && node.y >= 0 && node.y <= MAP_HEIGHT));
  assert.ok(!map.nodes.some(node => node.type === "passage"));
});

test("names that would cover each other are left out, the important ones never", () => {
  const at = (id, x, y, always = false) => ({ id, name: "운영 버전 적용", x, y, r: 8, always });
  assert.deepEqual([...roomForNames([at("a", 100, 100, true), at("b", 120, 105, true), at("c", 130, 100), at("d", 130, 200)])], ["a", "b", "d"]);
});

test("questions are trimmed and bounded", () => {
  assert.equal(cleanQuestion("  무엇을\n만들었나요? "), "무엇을 만들었나요?");
  for (const bad of [null, 3, "", "a", "가".repeat(201)]) assert.equal(cleanQuestion(bad), null);
});

test("the budget limits a minute, a day and questions running together", () => {
  const budget = new AskBudget({ perMinute: 2, perDay: 3, together: 1 });
  const first = budget.enter(0);
  assert.equal(budget.enter(0), null, "one at a time");
  first(); first();
  budget.enter(1)();
  assert.equal(budget.enter(2), null, "two a minute");
  budget.enter(70_000)();
  assert.equal(budget.enter(200_000), null, "three a day");
  assert.ok(budget.enter(86_400_002));
});

const sources = [{ n: 1, id: "a", type: "project", name: "A", text: "가" }, { n: 2, id: "b", type: "note", name: "B", text: "나" }];
const reply = (body, status = 200) => async () => Response.json(body, { status });
const call = get => ({ key: "sk-test", signal: AbortSignal.timeout(1000), get });

test("a sentence without a real source is dropped", () => {
  const sentences = [{ text: "맞는 문장", sources: [2, 2, 9] }, { text: "번호가 섞인 문장입니다. [1][2, 3]", sources: [1] }, { text: "근거 없는 문장", sources: [] }, { text: "없는 번호", sources: [7] }];
  assert.deepEqual(checkedSentences({ found: true, sentences }, sources), [{ text: "맞는 문장", sources: [2] }, { text: "번호가 섞인 문장입니다.", sources: [1] }]);
  assert.deepEqual(checkedSentences({ found: false, sentences }, sources), []);
  assert.deepEqual(checkedSentences(null, sources), []);
});

test("GPT gets the numbered sources, a strict schema and no storage", async () => {
  let sent;
  const get = async (url, init) => {
    sent = { url, init, body: JSON.parse(init.body) };
    return Response.json({ status: "completed", output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify({ found: true, sentences: [{ text: "답", sources: [1] }] }) }] }] });
  };
  assert.deepEqual(await answer("질문?", sources, call(get)), [{ text: "답", sources: [1] }]);
  assert.equal(sent.url, "https://api.openai.com/v1/responses");
  assert.equal(sent.init.headers.Authorization, "Bearer sk-test");
  assert.equal(sent.body.store, false);
  assert.equal(sent.body.text.format.strict, true);
  assert.ok(sent.body.input[1].content.includes('[2] 글 "B": 나') && !sent.init.body.includes("sk-test"));
});

test("GPT can only pick starting points from the list", async () => {
  const nodes = [{ id: "a", type: "technology", name: "A", text: "" }, { id: "b", type: "project", name: "B", text: "" }];
  const output = numbers => call(reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ numbers }) }] }] }));
  assert.deepEqual(await pickStarts("q", nodes, output([2, 2, 0, 9, 1.5, 1])), ["b", "a"]);
  assert.deepEqual(await pickStarts("q", nodes, output([])), []);
});

test("refusals, unfinished answers and errors never become an answer", async () => {
  await assert.rejects(answer("q", sources, call(reply({ status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] }))), /OpenAI refusal/);
  await assert.rejects(answer("q", sources, call(reply({ status: "incomplete" }))), /incomplete/);
  await assert.rejects(answer("q", sources, call(reply({ error: { message: "sk-secret" } }, 401))), error => error.message === "OpenAI status 401");
});

test("a publication during indexing still gets all of its vectors", async () => {
  const sent = [];
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const vectorsOf = vectorIndex(async texts => { sent.push(texts); if (sent.length === 1) await held; return texts.map(text => [text.length, 1]); });
  const before = vectorsOf(new Map([["a", "가"], ["b", "나다"]]), null);
  const after = vectorsOf(new Map([["b", "나다"], ["c", "라마바"]]), null);
  release();
  assert.deepEqual([...(await before).keys()], ["a", "b"]);
  assert.deepEqual([...await after].map(([id, vector]) => [id, vector[0]]), [["b", 2], ["c", 3]], "the text the earlier run did not know is indexed afterwards");
  assert.deepEqual(sent, [["가", "나다"], ["라마바"]], "what the earlier run embedded is not sent twice");
  assert.deepEqual([...(await vectorsOf(new Map([["c", "라마바"]]), null)).keys()], ["c"]);
  assert.equal(sent.length, 2);
  const failing = vectorIndex(async () => { throw new Error("OpenAI 500"); });
  await assert.rejects(failing(new Map([["a", "가"]]), null), /OpenAI 500/);
});

test("embeddings keep the order of the texts", async () => {
  const vector = value => Array(512).fill(value);
  assert.deepEqual((await embed(["a", "b"], call(reply({ data: [{ index: 1, embedding: vector(2) }, { index: 0, embedding: vector(1) }] })))).map(item => item[0]), [1, 2]);
  await assert.rejects(embed(["a"], call(reply({ data: [] }))), /shape/);
});
