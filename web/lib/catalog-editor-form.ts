import { getPortfolioSourceUrl } from "./content";
import { getProjectLinkUrl, projectLinkLabels, type ProjectLink, type ProjectLinkKind } from "./project-links";
import type { Draft, Hosting } from "./catalog-editor-db";
import { markdownToSections, MAX_MARKDOWN } from "./markdown";

export const CATALOG_PATH = "/admin/catalog";
export const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const hostingOptions: Record<Hosting, string> = {
  unspecified: "미지정", local: "이 Lab에서 운영", external: "외부 운영", none: "호스팅 없음",
};
// Leaves room under the 130,000-byte database limit for the import record, which is added after this check.
export const MAX_CONTENT_BYTES = 128_000;
export const covers = { host: "홈서버", mobile: "모바일", rings: "링", pet: "반려동물", tiles: "타일", prism: "프리즘" } as const;

/** Adds the plain-text copy when it fits; the markdown is what the site shows. */
export function withSections<T extends { sections: { heading: string; paragraphs: string[] }[]; bodyMarkdown?: string }>(draft: T): T {
  // The database measures its own spelling, with a space after every comma and colon. An indented copy is never shorter than that.
  const size = (item: T) => Buffer.byteLength(JSON.stringify(item, null, 1));
  const full = { ...draft, sections: markdownToSections(draft.bodyMarkdown ?? "") };
  if (size(full) <= MAX_CONTENT_BYTES) return full;
  const bare = { ...draft, sections: [] };
  if (size(bare) > MAX_CONTENT_BYTES) throw new Error("invalid");
  return bare;
}

export function value(form: URLSearchParams, key: string, limit: number) {
  const raw = (form.get(key) ?? "").replace(/\r\n/g, "\n").trim();
  if (raw.length > limit || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(raw)) throw new Error("invalid");
  return raw;
}

export function parseDraft(form: URLSearchParams): Draft {
  const title = value(form, "title", 200);
  const summary = value(form, "summary", 2000);
  const kind = value(form, "kind", 16) as Draft["kind"];
  const progress = value(form, "progress", 16);
  const art = value(form, "art", 16) as Draft["art"];
  const updatedAt = value(form, "updatedAt", 10);
  if (!title || !summary || !kind || !["career", "personal", "team"].includes(kind)
    || !["in-progress", "complete"].includes(progress) || !Object.hasOwn(covers, art)
    || !/^\d{4}-\d{2}-\d{2}$/.test(updatedAt) || new Date(updatedAt).toISOString().slice(0, 10) !== updatedAt) {
    throw new Error("invalid");
  }
  const tags = [...new Set(value(form, "tags", 480).split(",").map(tag => tag.trim()).filter(Boolean))];
  if (tags.length > 16 || tags.some(tag => tag.length > 48)) throw new Error("invalid");
  const bodyMarkdown = value(form, "body", MAX_MARKDOWN);
  const sourceVisibility = value(form, "sourceVisibility", 12);
  if (!["", "private", "public"].includes(sourceVisibility)) throw new Error("invalid");
  const clientOwnedCode = form.get("clientOwnedCode") === "1";
  const links: ProjectLink[] = [];
  for (const kind of Object.keys(projectLinkLabels) as ProjectLinkKind[]) {
    const url = value(form, kind, 512);
    if (!url) continue;
    const checked = getProjectLinkUrl({ kind, url });
    if (!checked || (clientOwnedCode && kind.startsWith("github")) || (sourceVisibility === "private" && kind === "github")) throw new Error("invalid");
    links.push({ kind, url: checked });
  }
  const source = value(form, "sourceUrl", 512);
  const sourceUrl = getPortfolioSourceUrl(source);
  if (source && !sourceUrl) throw new Error("invalid");
  const draft: Draft = { title, summary, kind, progress, art, updatedAt, tags, sections: [], bodyMarkdown, links, clientOwnedCode };
  for (const key of ["cardSummary", "role", "organization", "engagement", "period", "outcome"] as const) {
    const text = value(form, key, key === "role" ? 1000 : 200);
    if (text) draft[key] = text;
  }
  if (sourceVisibility) draft.sourceVisibility = sourceVisibility as Draft["sourceVisibility"];
  if (sourceUrl) draft.sourceUrl = sourceUrl;
  return withSections(draft);
}

export function parseHosting(form: URLSearchParams) {
  const hosting = form.get("hosting") as Hosting;
  if (!Object.hasOwn(hostingOptions, hosting)) throw new Error("invalid");
  const target = hosting === "local" ? form.get("target") : null;
  if (hosting === "local" && !UUID.test(target ?? "")) throw new Error("invalid");
  const showHosting = hosting !== "unspecified" && form.get("showHosting") === "1";
  const showStatus = form.get("showStatus") === "1";
  const values = showStatus ? form.getAll("check") : [];
  if (values.length > 16 || new Set(values).size !== values.length) throw new Error("invalid");
  const checks = values.map(value => {
    const [environment, binding, code, checkKey, extra] = value.split("/");
    if (extra !== undefined || !UUID.test(environment) || !UUID.test(binding)
      || !["http.ready", "http.live", "db.ready"].includes(code) || !SLUG.test(checkKey) || checkKey.length > 48) throw new Error("invalid");
    return { environment, binding, code, checkKey };
  }).sort((a, b) => a.binding.localeCompare(b.binding));
  const environment = checks[0]?.environment ?? null;
  if (showStatus && (!target || !showHosting || !environment || checks.some(check => check.environment !== environment))) throw new Error("invalid");
  return { hosting, target, environment, showHosting, showStatus, checks: checks.map(({ binding, code, checkKey }) => ({ binding, code, checkKey })) };
}
