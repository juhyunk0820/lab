import assert from "node:assert/strict";
import test from "node:test";
import { CAREER_KEYS, featuredProjects, formatLines, MAX_LINES, parseLines, parseSiteContent, STACK_KEYS } from "./site-content.ts";

const projects = ["e", "d", "c", "b", "a"].map(slug => ({ slug }));
const cards = slugs => featuredProjects(slugs, projects).map(project => project.slug).join("");

test("a chosen project keeps its place and empty places take the newest others", () => {
  assert.equal(cards(["", "b", ""]), "ebd");
  assert.equal(cards(["a", "gone", "e"]), "ade");
  assert.equal(cards([]), "edc");
  assert.equal(featuredProjects(["", "", "a"], [{ slug: "a" }]).length, 1);
  assert.deepEqual(parseSiteContent({ featured: ["", "b", ""], stack: [], career: [] })?.featured, ["", "b", ""]);
});

test("the longest accepted rows fit the form again", () => {
  const stack = Array.from({ length: 12 }, () => ({ area: "가".repeat(40), text: "나".repeat(600) }));
  const career = Array.from({ length: 12 }, () => ({ when: "가".repeat(60), what: "나".repeat(100), detail: "다".repeat(300) }));
  assert.ok(parseSiteContent({ featured: [], stack, career }));
  for (const [rows, keys] of [[stack, STACK_KEYS], [career, CAREER_KEYS]]) {
    const text = formatLines(rows, keys);
    assert.ok(text.length <= MAX_LINES);
    assert.deepEqual(parseLines(text, keys), rows);
  }
});
