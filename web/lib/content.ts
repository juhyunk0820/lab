import "server-only";
import catalog from "@/content/public.json";
import type { SilverArtVariant } from "@/components/SilverArt";
import type { ProjectLink } from "./project-links";

export type ContentSection = { heading: string; paragraphs: string[] };
export type ProjectKind = "career" | "personal" | "team";
export type NoteCategory = "development" | "story";
export const noteCategoryLabels = { development: "개발 기록", story: "다양한 이야기" } as const;
export const projectKindLabels = { career: "경력 프로젝트", personal: "개인 프로젝트", team: "팀 프로젝트" } as const;
export type PublicProject = {
  id: string;
  slug: string;
  publication: string;
  progress: string;
  title: string;
  summary: string;
  cardSummary?: string;
  tags: string[];
  art: SilverArtVariant;
  updatedAt: string;
  sections: ContentSection[];
  role?: string;
  organization?: string;
  engagement?: string;
  kind?: ProjectKind;
  sourceUrl?: string;
  links?: ProjectLink[];
  clientOwnedCode?: boolean;
  sourceVisibility?: "public" | "private";
  period?: string;
  outcome?: string;
};
export type PublicNote = {
  id: string;
  slug: string;
  publication: string;
  title: string;
  summary: string;
  publishedAt: string;
  projectId: string | null;
  category: NoteCategory;
  sections: ContentSection[];
};

export type ContentCatalog = {
  projects: (Omit<PublicProject, "art" | "kind" | "links" | "sourceVisibility"> & { art: string; kind?: string; sourceVisibility?: string; links?: { kind: string; url: string; label?: string }[] })[];
  notes: (Omit<PublicNote, "category"> & { category?: string })[];
};

// The catalog is an explicit publication snapshot, never a repository scan.
export function getProjects(source: ContentCatalog = catalog): PublicProject[] {
  return source.projects
    .filter((project) => project.publication === "published")
    .map((project) => ({ ...project, sourceVisibility: project.sourceVisibility === "private" ? "private" : project.sourceVisibility === "public" ? "public" : undefined, links: (project.clientOwnedCode ? project.links?.filter(link => !link.kind.startsWith("github")) : project.links) as ProjectLink[] | undefined, art: project.art as PublicProject["art"], kind: project.kind === "career" ? "career" : project.kind === "team" || project.kind === "collaboration" ? "team" : "personal" }));
}

export function getProject(slug: string, source: ContentCatalog = catalog) {
  return getProjects(source).find((project) => project.slug === slug);
}

export function getNotes(source: ContentCatalog = catalog): PublicNote[] {
  const publishedProjectIds = new Set(getProjects(source).map((project) => project.id));
  return source.notes
    .filter((note) => note.publication === "published" && (note.projectId === null || publishedProjectIds.has(note.projectId)))
    .map((note): PublicNote => ({ ...note, category: note.category === "story" ? "story" : "development" }))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
}

export function getNote(slug: string, source: ContentCatalog = catalog) {
  return getNotes(source).find((note) => note.slug === slug);
}

export function formatDate(date: string) {
  return date.replaceAll("-", ".");
}

export function getPortfolioSourceUrl(sourceUrl?: string): string | null {
  if (!sourceUrl) return null;
  try {
    const url = new URL(sourceUrl);
    return url.protocol === "https:" && url.hostname === "juhyunkang-portfolio.notion.site" && !url.port && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
