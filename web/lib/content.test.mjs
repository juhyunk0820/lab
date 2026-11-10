import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { validateCatalog } from "../scripts/check-content.mjs";
import { getProjectLinkUrl } from "./project-links.ts";

const fixture = JSON.parse(await readFile(new URL("./fixtures/private-content.json", import.meta.url), "utf8"));
const catalog = await readFile(new URL("../content/public.json", import.meta.url), "utf8");
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    if (["./content-node", "./content-display"].includes(specifier)) return next(specifier + ".ts", context);
    if (specifier === "@/content/public.json") return { url: `data:text/javascript,${encodeURIComponent(`export default ${catalog}`)}`, shortCircuit: true };
    return next(specifier, context);
  },
});
const content = await import("./content.ts");
hook.deregister();

test("unpublished projects, drafts and notes attached to a private project never reach public selectors", () => {
  assert.deepEqual(content.getProjects(fixture).map((p) => p.id), ["fixture-public"]);
  assert.deepEqual(content.getNotes(fixture).map((n) => n.id), ["fixture-development", "fixture-story"]);
  assert.equal(content.getProject("private-fixture-project", fixture), undefined);
  assert.equal(content.getNote("private-fixture-note", fixture), undefined);
  assert.equal(content.getNote("private-project-note", fixture), undefined);
  assert(!JSON.stringify([content.getProjects(fixture), content.getNotes(fixture)]).includes("CANARY_7E64"));
});

test("legacy categories/kinds default safely and independent stories retain no project relation", () => {
  const legacy = structuredClone(fixture);
  delete legacy.projects[0].kind;
  delete legacy.projects[0].role;
  assert.equal(content.getProjects(legacy)[0].kind, "personal");
  assert.equal(content.getNotes(legacy)[0].category, "development");
  const story = content.getNote("fixture-independent-story", legacy);
  assert.equal(story.category, "story");
  assert.equal(story.projectId, null);
  assert.equal(content.getProjects(fixture)[0].role, "공개한 역할 설명");
  assert.equal(content.getProjects(fixture)[0].kind, "team");
});

test("publication validator accepts approved names/optional fields and rejects private or inconsistent data", () => {
  const publicOnly = { projects: fixture.projects.slice(0, 1), notes: fixture.notes.slice(0, 2) };
  assert.deepEqual(validateCatalog(publicOnly), { projects: 1, notes: 2 });
  const legacy = structuredClone(publicOnly);
  delete legacy.projects[0].role;
  delete legacy.projects[0].kind;
  assert.doesNotThrow(() => validateCatalog(legacy));
  assert.throws(() => validateCatalog(fixture), /Only reviewed publication/);
  for (const [collection, field, value] of [["projects", "kind", "invalid"], ["projects", "role", 5], ["notes", "category", "invalid"], ["notes", "projectId", "missing"], ["notes", "publishedAt", "2026-02-31"]]) {
    const invalid = structuredClone(publicOnly);
    invalid[collection][0][field] = value;
    assert.throws(() => validateCatalog(invalid), `${collection}.${field} must be validated`);
  }
});

test("source links accept only the approved HTTPS Notion origin without credentials or alternate ports", () => {
  const allowed = "https://juhyunkang-portfolio.notion.site/";
  assert.equal(content.getPortfolioSourceUrl(allowed), allowed);
  assert.equal(content.getPortfolioSourceUrl(), null);
  for (const sourceUrl of ["javascript:alert(1)", "http://juhyunkang-portfolio.notion.site/", "https://juhyunkang-portfolio.notion.site.evil.example/", "https://evil.example/", "https://user:pass@juhyunkang-portfolio.notion.site/", "https://juhyunkang-portfolio.notion.site:8443/", "invalid"]) {
    assert.equal(content.getPortfolioSourceUrl(sourceUrl), null);
    const invalid = { projects: [{ ...fixture.projects[0], sourceUrl }], notes: [] };
    assert.throws(() => validateCatalog(invalid));
  }
});

test("current published content remains reachable and categorized", () => {
  for (const project of content.getProjects()) assert.equal(content.getProject(project.slug)?.id, project.id);
  for (const note of content.getNotes()) {
    assert.equal(content.getNote(note.slug)?.id, note.id);
    assert(["development", "story"].includes(note.category));
    assert(note.projectId === null || content.getProjects().some((project) => project.id === note.projectId));
  }
});

test("approved portfolio expansion keeps roles, periods and release outcomes distinct", () => {
  const projects = content.getProjects();
  assert.equal(projects.length, 10);
  assert.deepEqual(['career', 'personal', 'team'].map(kind => projects.filter(p => p.kind === kind).length), [3, 2, 5]);
  const flight = content.getProject('plane-black-box');
  assert.equal(flight.period, '2025.03–2025.05');
  assert.equal(flight.clientOwnedCode, undefined);
  assert.deepEqual(flight.links, [{ kind: 'githubOrganization', url: 'https://github.com/InquiryingAccident' }]);
  assert.equal(content.getProject('match').outcome, '중도 종료 · 미출시');
  assert.equal(content.getProject('wit').outcome, '내부 테스트');
  for (const slug of ['plane-black-box', 'wit', 'match', 'hiff', 'ai-traffic-navigation']) {
    const project = content.getProject(slug);
    assert(project.role && project.period && project.sourceUrl);
    assert(!project.links?.some(link => ['googlePlay', 'appStore'].includes(link.kind)));
  }
});

test("owner-confirmed career, personal and team projects retain the freelance context", () => {
  const expected = { "ai-petdoctor": "career", "healing-sound": "career", "artiv": "personal", "home-lab": "personal", "malsami": "team" };
  for (const [slug, kind] of Object.entries(expected)) {
    const project = content.getProject(slug);
    assert.equal(project.kind, kind, slug);
    if (kind === "career") {
      assert.equal(project.organization, "대모산개발단");
      assert.equal(project.engagement, "프리랜서 계약");
    }
  }
});

test("project destinations reject executable URLs, lookalike hosts and mismatched store entries", () => {
  const valid = [
    { kind: "github", url: "https://github.com/Artiv-Juhkang/Artiv-FE" },
    { kind: "githubOrganization", url: "https://github.com/Artiv-Juhkang" },
    { kind: "googlePlay", url: "https://play.google.com/store/apps/details?id=com.anlicy.petdoctor" },
    { kind: "appStore", url: "https://apps.apple.com/kr/app/id6484592134" },
  ];
  for (const link of valid) assert.equal(getProjectLinkUrl(link), link.url);
  const rejected = [
    { kind: "github", url: "javascript:alert(1)" },
    { kind: "github", url: "https://github.com.evil.example/owner/repo" },
    { kind: "github", url: "https://user:pass@github.com/owner/repo" },
    { kind: "github", url: "https://github.com:8443/owner/repo" },
    { kind: "github", url: "http://github.com/owner/repo" },
    { kind: "github", url: "https://github.com/login" },
    { kind: "googlePlay", url: "https://play.google.com/store/apps/details" },
    { kind: "appStore", url: "https://apps.apple.com/kr/app/unknown" },
    { kind: "github", url: valid[2].url },
    { kind: "githubOrganization", url: "https://github.com/Artiv-Juhkang/Artiv-FE" },
    { kind: "unknown", url: valid[0].url },
  ];
  for (const link of rejected) {
    assert.equal(getProjectLinkUrl(link), null, link.url);
    assert.throws(() => validateCatalog({ projects: [{ ...fixture.projects[0], links: [link] }], notes: [] }), /Untrusted project link/);
  }
  assert.throws(() => validateCatalog({ projects: [{ ...fixture.projects[0], links: [valid[0], valid[0]] }], notes: [] }), /Duplicate project link/);
});

test("client-owned source stays private and project links follow the owner's publication decision", () => {
  for (const slug of ["ai-petdoctor", "healing-sound"]) {
    const project = content.getProject(slug);
    assert.equal(project.clientOwnedCode, true);
    assert(!project.links?.some(link => link.kind.startsWith("github")));
  }
  assert.deepEqual(content.getProject("ai-petdoctor").links.map(link => link.kind), ["googlePlay", "appStore"]);
  assert.deepEqual(content.getProject("artiv").links, [{ kind: "githubOrganization", url: "https://github.com/Artiv-Juhkang" }]);
  assert.deepEqual(content.getProject("malsami").links, [{ kind: "github", url: "https://github.com/Sejong-Balsamic/Malsami-FE-Expo" }]);
  const stale = { projects: [{ ...fixture.projects[0], clientOwnedCode: true, links: [{ kind: "github", url: "https://github.com/example/client-app" }] }], notes: [] };
  assert.throws(() => validateCatalog(stale), /Client-owned source links/);
  assert.deepEqual(content.getProjects(stale)[0].links, []);
});

test("owner-supplied team links remain visible with an independent private-source badge", () => {
  const hiff = content.getProject("hiff");
  assert.equal(hiff.sourceVisibility, "private");
  assert.notEqual(hiff.clientOwnedCode, true);
  assert.deepEqual(hiff.links, [{ kind: "githubOrganization", url: "https://github.com/Team-Hiff" }]);
  assert.deepEqual(content.getProject("wit").links, [{ kind: "githubOrganization", url: "https://github.com/with-travel" }]);
  assert.deepEqual(content.getProject("match").links, [{ kind: "githubOrganization", url: "https://github.com/Team-ServeItUp" }]);
  const invalid = { projects: [{ ...fixture.projects[0], sourceVisibility: "unknown" }], notes: [] };
  assert.throws(() => validateCatalog(invalid), /Invalid source visibility/);
  invalid.projects[0] = { ...fixture.projects[0], clientOwnedCode: true, sourceVisibility: "public" };
  assert.throws(() => validateCatalog(invalid), /cannot be marked public/);
});
