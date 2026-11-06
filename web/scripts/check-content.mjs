import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { getProjectLinkUrl, projectLinkLabels } from "../lib/project-links.ts";

const nonempty = (value) => typeof value === "string" && value.trim().length > 0;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validateCatalog(catalog) {
  assert(catalog && typeof catalog === "object", "Missing public catalog");
  for (const kind of ["projects", "notes"]) {
    const entries = catalog[kind];
    assert(Array.isArray(entries), `${kind} must be an array`);
    const ids = new Set();
    const slugs = new Set();
    for (const entry of entries) {
      assert(entry && typeof entry === "object", `Invalid ${kind} entry`);
      assert(entry.publication === "published", `Only reviewed publication snapshots belong in public.json: ${entry.id}`);
      assert(nonempty(entry.id) && !ids.has(entry.id) && !slugs.has(entry.slug), `Duplicate/missing ID or slug: ${entry.id}`);
      assert(typeof entry.slug === "string" && slugPattern.test(entry.slug), `Invalid slug: ${entry.id}`);
      assert(nonempty(entry.title) && nonempty(entry.summary), `Missing public copy: ${entry.id}`);
      assert(Array.isArray(entry.evidence) && entry.evidence.length && entry.evidence.every(nonempty), `Missing publication evidence: ${entry.id}`);
      assert(Array.isArray(entry.sections) && entry.sections.length && entry.sections.every((section) => nonempty(section.heading) && Array.isArray(section.paragraphs) && section.paragraphs.length && section.paragraphs.every(nonempty)), `Missing article: ${entry.id}`);
      const date = kind === "notes" ? entry.publishedAt : entry.updatedAt;
      assert(typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date, `Invalid date: ${entry.id}`);
      ids.add(entry.id);
      slugs.add(entry.slug);
    }
  }
  for (const project of catalog.projects) {
    if (project.cardSummary !== undefined) assert(nonempty(project.cardSummary) && !/[\r\n]/.test(project.cardSummary), `Card copy must be a single short description: ${project.id}`);
    assert(["profile", "rings", "prism", "tiles", "mobile", "pet", "host"].includes(project.art), `Unknown art: ${project.id}`);
    assert(["in-progress", "complete"].includes(project.progress), `Unknown progress: ${project.id}`);
    assert(Array.isArray(project.tags) && project.tags.every(nonempty), `Invalid tags: ${project.id}`);
    assert(project.role === undefined || nonempty(project.role), `Invalid role: ${project.id}`);
    assert(project.kind === undefined || ["career", "personal", "team", "collaboration"].includes(project.kind), `Invalid project kind: ${project.id}`);
    assert(project.clientOwnedCode === undefined || typeof project.clientOwnedCode === "boolean", `Invalid code ownership: ${project.id}`);
    assert(project.sourceVisibility === undefined || ["public", "private"].includes(project.sourceVisibility), `Invalid source visibility: ${project.id}`);
    assert(!project.clientOwnedCode || project.sourceVisibility !== "public", `Client-owned private source cannot be marked public: ${project.id}`);
    for (const field of ["organization", "engagement", "period", "outcome"]) assert(project[field] === undefined || nonempty(project[field]), `Invalid ${field}: ${project.id}`);
    if (project.sourceUrl !== undefined) {
      assert(nonempty(project.sourceUrl), `Invalid source URL: ${project.id}`);
      let source;
      try { source = new URL(project.sourceUrl); } catch { assert.fail(`Invalid source URL: ${project.id}`); }
      assert(source.protocol === "https:" && source.hostname === "juhyunkang-portfolio.notion.site" && !source.port && !source.username && !source.password, `Untrusted source URL: ${project.id}`);
    }
    if (project.links !== undefined) {
      assert(Array.isArray(project.links), `Invalid project links: ${project.id}`);
      const destinations = new Set();
      for (const link of project.links) {
        assert(link && Object.hasOwn(projectLinkLabels, link.kind) && nonempty(link.url) && getProjectLinkUrl(link), `Untrusted project link: ${project.id}`);
        assert(!project.clientOwnedCode || !link.kind.startsWith("github"), `Client-owned source links must not be published: ${project.id}`);
        assert(link.label === undefined || (nonempty(link.label) && link.label.length <= 32), `Invalid project link label: ${project.id}`);
        assert(!destinations.has(link.url), `Duplicate project link: ${project.id}`);
        destinations.add(link.url);
      }
    }
  }
  for (const note of catalog.notes) {
    assert(note.projectId === null || (typeof note.projectId === "string" && catalog.projects.some((project) => project.id === note.projectId)), `Unknown project: ${note.id}`);
    assert(note.category === undefined || ["development", "story"].includes(note.category), `Invalid note category: ${note.id}`);
  }
  return { projects: catalog.projects.length, notes: catalog.notes.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const catalog = JSON.parse(readFileSync(new URL("../content/public.json", import.meta.url), "utf8"));
  const counts = validateCatalog(catalog);
  // CI mounts the HTTP verifier alone; publication regressions run at prebuild here.
  const tests = spawnSync(process.execPath, ["--test", fileURLToPath(new URL("../lib/content.test.mjs", import.meta.url))], { stdio: "inherit" });
  assert.equal(tests.status, 0, "Content publication regressions failed");
  console.log(`Public catalog OK: ${counts.projects} project(s), ${counts.notes} note(s).`);
}
