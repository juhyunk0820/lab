import { ContentSections } from "@/components/ContentSections";
import type { ContentSection } from "@/lib/content";

/** `html` comes only from lib/markdown.ts, which escapes every value it writes. Older publications have sections instead. */
export function ContentBody({ html, sections }: { html?: string; sections: ContentSection[] }) {
  return html ? <div className="md-body" dangerouslySetInnerHTML={{ __html: html }} /> : <ContentSections sections={sections} />;
}
