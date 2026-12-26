import assert from "node:assert/strict";
import test from "node:test";
import { sharedTags, withTag } from "./project-tags.ts";

const projects = [{ id: 1, tags: ["Docker", "Next.js"] }, { id: 2, tags: ["docker ", "Python"] }, { id: 3, tags: ["Next.js", "Next.js", "Docker"] }];

test("only shared technologies become filters, counted once per project", () => {
  assert.deepEqual(sharedTags(projects), [{ name: "Docker", count: 3 }, { name: "Next.js", count: 2 }]);
  assert.deepEqual(sharedTags(projects, "", 1).map(tag => tag.name), ["Docker"]);
});

test("a tag opened from a project joins the row, and an unknown one does not", () => {
  assert.deepEqual(sharedTags(projects, "python").map(tag => tag.name), ["Docker", "Next.js", "Python"]);
  assert.equal(sharedTags(projects, "<script>").length, 2);
  assert.deepEqual(withTag(projects, "DOCKER").map(item => item.id), [1, 2, 3]);
});
