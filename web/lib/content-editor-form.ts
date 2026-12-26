import type { NoteDraft, ServiceInput } from "./catalog-editor-db";
import { value, withSections } from "./catalog-editor-form";
import { MAX_MARKDOWN } from "./markdown";
import { getProjectLinkUrl } from "./project-links";
import { CAREER_KEYS, MAX_LINES, parseLines, parseSiteContent, STACK_KEYS, type SiteContent } from "./site-content";

export function parseNote(form: URLSearchParams): NoteDraft {
  const title = value(form, "title", 200);
  const summary = value(form, "summary", 2000);
  const category = value(form, "category", 16) as NoteDraft["category"];
  const publishedAt = value(form, "publishedAt", 10);
  const bodyMarkdown = value(form, "body", MAX_MARKDOWN);
  if (!title || !summary || !bodyMarkdown || !["development", "story"].includes(category)
    || !/^\d{4}-\d{2}-\d{2}$/.test(publishedAt) || new Date(publishedAt).toISOString().slice(0, 10) !== publishedAt) throw new Error("invalid");
  return withSections<NoteDraft>({ title, summary, category, publishedAt, projectId: value(form, "projectId", 100) || null, sections: [], bodyMarkdown });
}

/** The health address is called from the web container, so a private host is expected here; credentials are not. */
function healthUrl(raw: string) {
  if (!raw) return null;
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error("invalid");
  return url.href;
}

export function parseService(form: URLSearchParams): ServiceInput {
  const name = value(form, "name", 80);
  const description = value(form, "description", 200);
  const position = value(form, "position", 2);
  const rawPublic = value(form, "publicUrl", 512);
  const publicUrl = rawPublic ? getProjectLinkUrl({ kind: "website", url: rawPublic }) : null;
  if (!name || /\n/.test(name + description) || !/^\d{1,2}$/.test(position) || (rawPublic && !publicUrl)) throw new Error("invalid");
  return { name, description, publicUrl, healthUrl: healthUrl(value(form, "healthUrl", 512)), projectId: value(form, "projectId", 100) || null,
    position: Number(position), visible: form.get("visible") === "1" };
}

export function parseSite(form: URLSearchParams): SiteContent {
  const site = parseSiteContent({
    featured: [1, 2, 3].map(i => value(form, "featured" + i, 64)).map((slug, i, all) => all.indexOf(slug) === i ? slug : ""),
    stack: parseLines(value(form, "stack", MAX_LINES), STACK_KEYS), career: parseLines(value(form, "career", MAX_LINES), CAREER_KEYS),
  });
  if (!site) throw new Error("invalid");
  return site;
}
