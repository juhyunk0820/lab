import type { ContentSection } from "@/lib/content";

export function ContentSections({ sections }: { sections: ContentSection[] }) {
  return sections.map((section) => <section key={section.heading}>
    <h2>{section.heading}</h2>
    {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
  </section>);
}
