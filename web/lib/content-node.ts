import catalog from "@/content/public.json";
import type { SilverArtVariant } from "@/components/SilverArt";
import type { ProjectLink } from "./project-links";
import type { ProjectPhoto } from "./catalog-media";
import type { RepositorySource } from "./readme-import";

export type ContentSection = { heading: string; paragraphs: string[] };
export type ProjectKind = "career" | "personal" | "team";
export type NoteCategory = "development" | "story";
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
  bodyMarkdown?: string;
  repository?: RepositorySource;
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
  hosting?: "local" | "external" | "none";
  status?: "healthy" | "stopped" | "partial" | "stale" | "unknown";
  coverPhoto?: ProjectPhoto;
  galleryPhotos?: ProjectPhoto[];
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
  bodyMarkdown?: string;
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

export { formatDate, getPortfolioSourceUrl, hostingLabels, localStatusLabels, noteCategoryLabels, projectKindLabels } from "./content-display";
