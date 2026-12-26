import { MAX_MARKDOWN, parseMarkdown } from "./markdown.ts";
import type { Nodes } from "mdast";

export type RepositorySource = { name: string; path: string; sha: string; importedAt: string };
export type ReadmeFile = { repository: string; branch: string; path: string; sha: string; text: string };
export class ImportError extends Error {}

const API = "https://api.github.com/repos/";
const MAX_IMAGE = 8 * 1024 * 1024;
const REPOSITORY = /^[\w-]+\/[\w.-]+$/;

/** The one public repository an editor explicitly linked; client-owned and private sources never qualify. */
export function importableRepository(draft: { links?: { kind: string; url: string }[]; clientOwnedCode?: boolean; sourceVisibility?: string }) {
  if (draft.clientOwnedCode || draft.sourceVisibility === "private") return null;
  const link = draft.links?.find(item => item.kind === "github");
  if (!link) return null;
  try {
    const url = new URL(link.url);
    const name = url.pathname.replace(/^\/|\/$/g, "").replace(/\.git$/, "");
    return url.origin === "https://github.com" && REPOSITORY.test(name) ? name : null;
  } catch { return null; }
}

async function readLimited(response: Response, limit: number) {
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new ImportError("가져올 파일이 너무 큽니다."); }
    chunks.push(value);
  }
}

async function github(path: string, get: typeof fetch) {
  let response;
  try {
    response = await get(API + path, { headers: { Accept: "application/vnd.github+json", "User-Agent": "lab-web" },
      cache: "no-store", signal: AbortSignal.timeout(8000) });
  } catch { throw new ImportError("GitHub에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."); }
  if (response.status === 404) return null;
  if (response.status === 403 || response.status === 429) throw new ImportError("GitHub 조회 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.");
  if (!response.ok) throw new ImportError("GitHub에서 저장소를 읽지 못했습니다.");
  return JSON.parse((await readLimited(response, 2 * 1024 * 1024)).toString("utf8")) as Record<string, unknown>;
}

/** No credential is ever sent, so only what GitHub already shows to everyone can be read. */
export async function fetchReadme(repository: string, get: typeof fetch = fetch): Promise<ReadmeFile> {
  if (!REPOSITORY.test(repository)) throw new ImportError("저장소 주소를 확인해 주세요.");
  const info = await github(repository, get);
  if (!info || info.private !== false || typeof info.default_branch !== "string") {
    throw new ImportError("공개 저장소를 찾을 수 없습니다. 비공개 저장소는 가져오지 않습니다.");
  }
  const file = await github(`${repository}/contents/docs/lab.md`, get) ?? await github(`${repository}/readme`, get);
  if (!file) throw new ImportError("저장소에 docs/lab.md나 README가 없습니다.");
  if (file.encoding !== "base64" || typeof file.content !== "string" || typeof file.path !== "string"
    || typeof file.sha !== "string" || !/^[a-f0-9]{40}$/.test(file.sha)) throw new ImportError("README 형식을 읽을 수 없습니다.");
  const text = Buffer.from(file.content, "base64").toString("utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  return { repository, branch: info.default_branch, path: file.path, sha: file.sha, text };
}

/** The current version of a file that was imported before, or null when the public repository no longer has it. */
export async function currentFileSha(repository: string, path: string, get: typeof fetch = fetch): Promise<string | null> {
  if (!REPOSITORY.test(repository)) return null;
  const file = await github(`${repository}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, get);
  return typeof file?.sha === "string" && /^[a-f0-9]{40}$/.test(file.sha) ? file.sha : null;
}

/** Splits fenced code out so that rewriting never touches a code sample. */
function outsideCode(text: string, change: (part: string) => string) {
  return text.split(/(^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\2[`~]*[ \t]*$)/m)
    .map((part, i) => i % 3 === 0 ? change(part) : i % 3 === 1 ? part : "").join("");
}

const attribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(1).find(value => value !== undefined)?.trim() ?? "";

/** HTML that READMEs commonly use becomes markdown; every other tag is removed and its text is kept. */
function htmlToMarkdown(text: string) {
  return outsideCode(text, part => part
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<img\b[^>]*>/gi, tag => {
      const src = attribute(tag, "src");
      return src && !/[\s()<>]/.test(src) ? `![${attribute(tag, "alt").replace(/[[\]\n]/g, " ")}](${src})` : "";
    })
    .replace(/<a\b[^>]*>([\s\S]*?)<\/a\s*>/gi, (tag, body: string) => {
      const href = attribute(tag.slice(0, tag.indexOf(">") + 1), "href");
      return href && body.trim() && !/[\s()<>]/.test(href) ? `[${body.trim()}](${href})` : body;
    })
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_, depth: string, body: string) => `\n\n${"#".repeat(Number(depth))} ${body.replace(/\s+/g, " ").trim()}\n\n`)
    .replace(/<summary\b[^>]*>([\s\S]*?)<\/summary\s*>/gi, (_, body: string) => `\n\n**${body.replace(/<[^>]*>/g, "").trim()}**\n\n`)
    .replace(/<br\s*\/?>/gi, "  \n")
    .replace(/<\/?(?:p|div|center|details|picture|source|table|thead|tbody|tr|td|th|ul|ol|li|span|sub|sup|kbd|b|i|strong|em|u|font|video|figure|figcaption)\b[^>]*>/gi, "")
    .replace(/^[ \t]+(?=!?\[|#)/gm, ""));
}

type Edit = { start: number; end: number; text: string };
function applyEdits(text: string, edits: Edit[]) {
  let result = text;
  for (const edit of edits.sort((a, b) => b.start - a.start)) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  return result;
}

const imageMarkdown = (alt: string, url: string) =>
  `![${alt.replace(/\s+/g, " ").replace(/[[\]\\]/g, "\\$&")}](${/[\s()]/.test(url) ? `<${url}>` : url})`;

/** Where a node's address starts. Its text and title may repeat the same characters. */
function destination(text: string, node: Extract<Nodes, { type: "image" | "link" | "definition" }>) {
  let from = node.position!.start.offset!;
  const last = node.type === "link" ? node.children.at(-1) : undefined;
  if (last) from = last.position!.end.offset!;
  else if (node.type !== "link") {
    from = text.indexOf("[", from) + 1;
    for (let open = 1; open && from < node.position!.end.offset!; from++) {
      if (text[from] === "\\") from++;
      else if (text[from] === "[") open++;
      else if (text[from] === "]") open--;
    }
  }
  const at = text.indexOf(node.url, from);
  return at >= 0 && at + node.url.length <= node.position!.end.offset! ? at : -1;
}

const BADGE = /^https:\/\/(?:img\.shields\.io|badge\.fury\.io|badgen\.net|hits\.|komarev\.com|github\.com\/[^/]+\/[^/]+\/(?:actions\/)?workflows\/)/;

/** Turns a README into the body an editor reviews: site-ready links, no badges and no repeated title. */
export function prepareReadme(file: ReadmeFile, title: string) {
  const text = htmlToMarkdown(file.text);
  const tree = parseMarkdown(text);
  const folder = `https://github.com/${file.repository}/blob/${encodeURIComponent(file.branch)}/${file.path.split("/").slice(0, -1).map(part => part + "/").join("")}`;
  const absolute = (raw: string, image: boolean) => {
    if (/^(?:#|mailto:)/i.test(raw)) return raw;
    try {
      const url = raw.startsWith("/") && !raw.startsWith("//")
        ? new URL(`https://github.com/${file.repository}/blob/${encodeURIComponent(file.branch)}${raw}`) : new URL(raw, folder);
      const blob = `/${file.repository}/blob/`;
      if (image && url.origin === "https://github.com" && url.pathname.toLowerCase().startsWith(blob.toLowerCase())) {
        return `https://raw.githubusercontent.com/${file.repository}/${url.pathname.slice(blob.length)}`;
      }
      return /^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : url.href;
    } catch { return raw; }
  };
  const edits: Edit[] = [];
  const range = (node: Nodes) => ({ start: node.position!.start.offset!, end: node.position!.end.offset! });
  const definitions = new Map<string, string>();
  const collect = (node: Nodes) => {
    if (node.type === "definition" && !definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
    if ("children" in node) node.children.forEach(collect);
  };
  collect(tree);
  const imageUrl = (node: Nodes) => {
    const raw = node.type === "image" ? node.url : node.type === "imageReference" ? definitions.get(node.identifier) : undefined;
    return raw === undefined ? null : absolute(raw, true);
  };
  const isBadge = (node: Nodes) => BADGE.test(imageUrl(node) ?? "");
  const visit = (node: Nodes) => {
    if (isBadge(node) || ((node.type === "link" || node.type === "linkReference") && node.children.length > 0 && node.children.every(isBadge))) {
      edits.push({ ...range(node), text: "" });
      return;
    }
    // A reference shares its address with links, so the image gets its own and can be copied like any other.
    if (node.type === "imageReference" && definitions.has(node.identifier)) edits.push({ ...range(node), text: imageMarkdown(node.alt ?? "", imageUrl(node)!) });
    if (node.type === "image" || node.type === "link" || node.type === "definition") {
      const url = absolute(node.url, node.type === "image");
      const at = url === node.url ? -1 : destination(text, node);
      if (at >= 0) edits.push({ start: at, end: at + node.url.length, text: url });
    }
    if ("children" in node) node.children.forEach(visit);
  };
  const first = tree.children.find(node => node.type !== "html");
  tree.children.forEach(node => {
    if (node === first && node.type === "heading" && node.depth === 1) edits.push({ ...range(node), text: "" });
    else visit(node);
  });
  const body = outsideCode(applyEdits(text, edits), part =>
    part.replace(/[ \t]+$/gm, line => line === "  " ? line : "").replace(/\n{3,}/g, "\n\n")).trim();
  if (!body) throw new ImportError(`${title}의 README에 가져올 본문이 없습니다.`);
  if (body.length > MAX_MARKDOWN) throw new ImportError(`README가 ${MAX_MARKDOWN.toLocaleString("ko-KR")}자를 넘습니다. 저장소에 docs/lab.md로 짧은 소개를 만들어 주세요.`);
  return body;
}

export type RemoteImage = { url: string; alt: string };
/** Only images that belong to this repository or were uploaded to GitHub are copied. */
export function repositoryImages(body: string, repository: string): RemoteImage[] {
  const found = new Map<string, string>();
  const visit = (node: Nodes) => {
    if (node.type === "image" && !found.has(node.url) && copyableImage(node.url, repository)) found.set(node.url, node.alt ?? "");
    if ("children" in node) node.children.forEach(visit);
  };
  visit(parseMarkdown(body));
  return [...found].map(([url, alt]) => ({ url, alt }));
}
export function copyableImage(raw: string, repository: string) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
    if (url.hostname === "raw.githubusercontent.com") return url.pathname.toLowerCase().startsWith(`/${repository.toLowerCase()}/`);
    if (url.hostname === "user-images.githubusercontent.com") return true;
    return url.hostname === "github.com" && (url.pathname.startsWith("/user-attachments/assets/")
      || url.pathname.toLowerCase().startsWith(`/${repository.toLowerCase()}/assets/`));
  } catch { return false; }
}

const DOWNLOAD_HOST = /^(?:raw\.githubusercontent\.com|user-images\.githubusercontent\.com|private-user-images\.githubusercontent\.com|github-production-user-asset-[a-z0-9]+\.s3\.amazonaws\.com|github\.com)$/;
export async function fetchImage(raw: string, repository: string, get: typeof fetch = fetch): Promise<Buffer> {
  if (!copyableImage(raw, repository)) throw new ImportError("가져올 수 없는 사진입니다.");
  let url = new URL(raw);
  for (let hop = 0; hop < 3; hop++) {
    const response = await get(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { "User-Agent": "lab-web" } });
    if (response.status >= 300 && response.status < 400) {
      url = new URL(response.headers.get("location") ?? "", url);
      if (url.protocol !== "https:" || !DOWNLOAD_HOST.test(url.hostname)) break;
      continue;
    }
    if (!response.ok) break;
    return readLimited(response, MAX_IMAGE);
  }
  throw new ImportError("사진을 내려받지 못했습니다.");
}

/** Replaces image addresses only; the same address elsewhere in the text stays. */
export function replaceImages(body: string, stored: Map<string, string>) {
  const edits: Edit[] = [];
  const visit = (node: Nodes) => {
    if (node.type === "image" && stored.has(node.url)) {
      edits.push({ start: node.position!.start.offset!, end: node.position!.end.offset!,
        text: imageMarkdown(node.alt ?? "", stored.get(node.url)!) });
    }
    if ("children" in node) node.children.forEach(visit);
  };
  visit(parseMarkdown(body));
  return applyEdits(body, edits);
}

export type DiffLine = { kind: "same" | "add" | "remove"; text: string };
/** Line diff for the review screen. Falls back to whole blocks when the texts are too far apart to compare cheaply. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before ? before.split("\n") : [];
  const b = after ? after.split("\n") : [];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const left = a.slice(head, a.length - tail);
  const right = b.slice(head, b.length - tail);
  const middle: DiffLine[] = [];
  if (left.length * right.length > 1_000_000) {
    middle.push(...left.map(text => ({ kind: "remove" as const, text })), ...right.map(text => ({ kind: "add" as const, text })));
  } else {
    const width = right.length + 1;
    const table = new Uint32Array((left.length + 1) * width);
    for (let i = left.length - 1; i >= 0; i--) for (let j = right.length - 1; j >= 0; j--) {
      table[i * width + j] = left[i] === right[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
    let i = 0, j = 0;
    while (i < left.length || j < right.length) {
      if (i < left.length && j < right.length && left[i] === right[j]) { middle.push({ kind: "same", text: left[i++] }); j++; }
      else if (i < left.length && (j === right.length || table[(i + 1) * width + j] >= table[i * width + j + 1])) middle.push({ kind: "remove", text: left[i++] });
      else middle.push({ kind: "add", text: right[j++] });
    }
  }
  const same = (text: string): DiffLine => ({ kind: "same", text });
  return [...a.slice(0, head).map(same), ...middle, ...a.slice(a.length - tail).map(same)];
}
