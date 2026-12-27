import type { Nodes } from "mdast";
import type { Section } from "./lab-graph.ts";
import { parseMarkdown } from "./markdown.ts";

/** The words a reader sees. Raw HTML with its comments, code blocks and images are not text on the page. */
function shown(node: Nodes): string {
  switch (node.type) {
    case "text": case "inlineCode": return node.value;
    case "break": return " ";
    case "html": case "code": case "image": case "imageReference": case "definition": case "footnoteDefinition": case "footnoteReference": case "yaml": case "thematicBreak": return "";
    case "paragraph": case "heading": case "emphasis": case "strong": case "delete": case "link": case "linkReference": case "tableCell": return node.children.map(shown).join("");
    default: return "children" in node ? node.children.map(shown).join(" ") : "";
  }
}

function paragraphs(node: Nodes): string[] {
  return node.type === "list" || node.type === "listItem" || node.type === "blockquote" || node.type === "table" ? node.children.flatMap(paragraphs) : [shown(node)];
}

/**
 * Headings and paragraphs of a markdown body, read with the parser the pages use. What a page does not
 * show (an HTML comment over several lines, a block of raw HTML) is therefore no evidence either.
 */
export function shownSections(source: string, firstHeading = "소개"): Section[] {
  const sections: Section[] = [{ heading: firstHeading, paragraphs: [] }];
  for (const node of parseMarkdown(source).children) {
    if (node.type === "heading") sections.push({ heading: shown(node).replace(/\s+/g, " ").trim() || firstHeading, paragraphs: [] });
    else sections.at(-1)!.paragraphs.push(...paragraphs(node).map(text => text.replace(/\s+/g, " ").trim()).filter(Boolean));
  }
  return sections.filter(section => section.paragraphs.length);
}
