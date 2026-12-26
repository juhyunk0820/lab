import { fromMarkdown } from "mdast-util-from-markdown";
import { gfm } from "micromark-extension-gfm";
import { gfmFromMarkdown } from "mdast-util-gfm";
import type { Nodes, Root, RootContent } from "mdast";

export const MAX_MARKDOWN = 40_000;
export const LAB_PHOTO = /^\/project-media\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/;

const escape = (value: string) =>
  value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export function parseMarkdown(source: string): Root {
  return fromMarkdown(source, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
}

/** Web, mail, same-site and in-page addresses only. */
function safeHref(raw: string) {
  if (/^#[^\s]*$/.test(raw) || /^\/(?![/\\])[^\s\\]*$/.test(raw)) return raw;
  try {
    const url = new URL(raw);
    return ["https:", "http:", "mailto:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function plainText(node: Nodes): string {
  if ("value" in node) return node.type === "html" ? "" : node.value;
  if (node.type === "image" || node.type === "imageReference") return node.alt ?? "";
  return "children" in node ? node.children.map(plainText).join("") : "";
}

/** Same rule as GitHub, so a README's own table of contents keeps working. */
const anchor = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

/**
 * Safe by construction: every element and attribute is written here and every value is escaped.
 * Raw HTML in the source is dropped, and only photos stored in Lab load as images; others become links.
 */
export function renderMarkdown(source: string, photo: (id: string) => string = id => "/project-media/" + id): string {
  const tree = parseMarkdown(source);
  const definitions = new Map<string, { url: string }>();
  const notes = new Map<string, RootContent[]>();
  const collect = (node: Nodes) => {
    if (node.type === "definition" && !definitions.has(node.identifier)) definitions.set(node.identifier, node);
    if (node.type === "footnoteDefinition" && !notes.has(node.identifier)) notes.set(node.identifier, node.children);
    if ("children" in node) node.children.forEach(collect);
  };
  collect(tree);
  const anchors = new Map<string, number>();
  const uniqueAnchor = (base: string) => {
    let id = base;
    while (anchors.has(id)) {
      const next = anchors.get(base)! + 1;
      anchors.set(base, next);
      id = `${base}-${next}`;
    }
    anchors.set(id, 0);
    return id;
  };
  const cited: string[] = [];

  const link = (raw: string, body: string) => {
    const url = safeHref(raw);
    if (!url) return body;
    const inPage = url.startsWith("#");
    const href = inPage ? "#md-" + url.slice(1) : url;
    return `<a href="${escape(href)}"${inPage || url.startsWith("/") ? "" : ' target="_blank" rel="noopener noreferrer"'}>${body}</a>`;
  };
  const image = (raw: string, alt: string) => {
    const stored = LAB_PHOTO.exec(raw);
    if (stored) return `<img src="${escape(photo(stored[1]))}" alt="${escape(alt)}" loading="lazy" decoding="async">`;
    return link(raw, escape(alt ? `${alt} (외부 이미지)` : "외부 이미지"));
  };
  const all = (nodes: Nodes[]) => nodes.map(render).join("");
  // An image cannot sit inside another link's text once it becomes a link itself.
  const linkText = (nodes: Nodes[]) => nodes.map(node =>
    (node.type === "image" && !LAB_PHOTO.test(node.url)) || node.type === "imageReference" ? escape(node.alt || "외부 이미지") : render(node)).join("");

  function render(node: Nodes): string {
    switch (node.type) {
      case "root": return all(node.children);
      case "text": return escape(node.value);
      case "paragraph": { const body = all(node.children); return body.trim() ? `<p>${body}</p>` : ""; }
      case "heading": {
        const depth = Math.max(2, node.depth);
        return `<h${depth} id="${escape("md-" + uniqueAnchor(anchor(plainText(node))))}">${all(node.children)}</h${depth}>`;
      }
      case "strong": return `<strong>${all(node.children)}</strong>`;
      case "emphasis": return `<em>${all(node.children)}</em>`;
      case "delete": return `<del>${all(node.children)}</del>`;
      case "inlineCode": return `<code>${escape(node.value)}</code>`;
      case "code": return `<pre tabindex="0"><code>${escape(node.value)}</code></pre>`;
      case "blockquote": return `<blockquote>${all(node.children)}</blockquote>`;
      case "thematicBreak": return "<hr>";
      case "break": return "<br>";
      case "list": {
        const tag = node.ordered ? "ol" : "ul";
        const start = node.ordered && node.start != null && node.start !== 1 ? ` start="${node.start}"` : "";
        return `<${tag}${start}>${node.children.map(item => {
          const body = item.children.map(child => child.type === "paragraph" && !item.spread ? all(child.children) : render(child)).join("");
          const box = item.checked == null ? "" : `<input type="checkbox" disabled${item.checked ? " checked" : ""} aria-label="${item.checked ? "완료" : "미완료"}"> `;
          return `<li>${box}${body}</li>`;
        }).join("")}</${tag}>`;
      }
      case "table": {
        const row = (cells: Nodes[], tag: "th" | "td") => `<tr>${cells.map((cell, i) => {
          const align = node.align?.[i];
          return `<${tag}${tag === "th" ? ' scope="col"' : ""}${align ? ` class="md-${align}"` : ""}>${render(cell)}</${tag}>`;
        }).join("")}</tr>`;
        const [head, ...rows] = node.children;
        return `<div class="md-table" tabindex="0" role="region" aria-label="표"><table><thead>${row(head.children, "th")}</thead>`
          + `<tbody>${rows.map(item => row(item.children, "td")).join("")}</tbody></table></div>`;
      }
      case "tableCell": return all(node.children);
      case "link": return link(node.url, linkText(node.children));
      case "linkReference": {
        const target = definitions.get(node.identifier);
        return target ? link(target.url, linkText(node.children)) : all(node.children);
      }
      case "image": return image(node.url, node.alt ?? "");
      case "imageReference": {
        const target = definitions.get(node.identifier);
        return target ? image(target.url, node.alt ?? "") : escape(node.alt ?? "");
      }
      case "footnoteReference": {
        if (!notes.has(node.identifier)) return "";
        if (!cited.includes(node.identifier)) cited.push(node.identifier);
        const number = cited.indexOf(node.identifier) + 1;
        return `<sup><a href="#md-note-${number}" aria-label="각주 ${number}">${number}</a></sup>`;
      }
      default: return ""; // html, yaml, definitions
    }
  }
  const body = render(tree);
  let footnotes = "";
  // Rendering one note may cite another, so the list can grow while it is walked.
  for (let i = 0; i < cited.length; i++) footnotes += `<li id="md-note-${i + 1}">${all(notes.get(cited[i])!)}</li>`;
  return body + (footnotes ? `<section class="md-notes" aria-label="각주"><ol>${footnotes}</ol></section>` : "");
}

/**
 * Plain headings and paragraphs of the same text. Saved beside the markdown so that an image
 * from before markdown bodies (a rollback target) still shows the content.
 */
export function markdownToSections(source: string, firstHeading = "소개") {
  const sections: { heading: string; paragraphs: string[] }[] = [];
  for (const node of parseMarkdown(source).children) {
    if (node.type === "heading") { sections.push({ heading: plainText(node).trim() || firstHeading, paragraphs: [] }); continue; }
    const blocks = node.type === "list" ? node.children.map(item => "· " + plainText(item)) : node.type === "table"
      ? node.children.map(row => row.children.map(plainText).join(" | ")) : [plainText(node)];
    const text = blocks.map(block => block.replace(/\s+/g, " ").trim()).filter(Boolean);
    if (!text.length) continue;
    if (!sections.length) sections.push({ heading: firstHeading, paragraphs: [] });
    sections.at(-1)!.paragraphs.push(...text);
  }
  return sections.filter(section => section.paragraphs.length);
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
/** Escapes plain text only when markdown would read it differently. Addresses keep their characters. */
function literal(text: string, mark = "") {
  const nodes = parseMarkdown(mark + text.trim()).children;
  if (nodes.length === 1 && nodes[0].type === (mark ? "heading" : "paragraph") && oneLine(plainText(nodes[0])) === oneLine(text)) return mark + text.trim();
  return mark + text.trim().split(/(https?:\/\/[^\s<>]+)/).map((part, i) => i % 2 ? part
    : part.replace(/[\\`*_[\]<>#|~&]/g, "\\$&").replace(/^([ \t]*)([-+=])/gm, "$1\\$2").replace(/^([ \t]*\d+)([.)])/gm, "$1\\$2")).join("");
}

/** Older publications store plain headings and paragraphs; the editor shows them as markdown with the same words. */
export function sectionsToMarkdown(sections: { heading: string; paragraphs: string[] }[]) {
  return sections.map(section => [literal(oneLine(section.heading), "## "), ...section.paragraphs.map(text => literal(text))].join("\n\n")).join("\n\n");
}
