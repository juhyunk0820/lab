import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const catalog = JSON.parse(readFileSync(new URL("../content/public.json", import.meta.url), "utf8"));
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
for (const [kind, entries] of Object.entries(catalog)) {
  assert(Array.isArray(entries), `${kind} must be an array`);
  const ids = new Set();
  const slugs = new Set();
  for (const entry of entries) {
    assert(entry.publication === "published", `Only reviewed publication snapshots belong in public.json: ${entry.id}`);
    assert(!ids.has(entry.id) && !slugs.has(entry.slug), `Duplicate ID/slug: ${entry.id}`);
    assert(slugPattern.test(entry.slug), `Invalid slug: ${entry.slug}`);
    assert(entry.title?.trim() && entry.summary?.trim(), `Missing public copy: ${entry.id}`);
    assert(entry.evidence?.length, `Missing repository evidence: ${entry.id}`);
    assert(entry.sections?.length && entry.sections.every((section) => section.heading?.trim() && section.paragraphs?.length && section.paragraphs.every((p) => typeof p === "string" && p.trim())), `Missing article: ${entry.id}`);
    const date = entry.publishedAt ?? entry.updatedAt;
    assert(/^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)), `Invalid date: ${entry.id}`);
    ids.add(entry.id);
    slugs.add(entry.slug);
  }
}
for (const note of catalog.notes) assert(catalog.projects.some((project) => project.id === note.projectId), `Unknown project: ${note.id}`);
for (const project of catalog.projects) {
  assert(["profile", "rings", "prism", "tiles"].includes(project.art), `Unknown art: ${project.id}`);
  assert(["in-progress", "complete"].includes(project.progress), `Unknown progress: ${project.id}`);
}
console.log(`Public catalog OK: ${catalog.projects.length} project(s), ${catalog.notes.length} note(s).`);
