import "server-only";
import catalog from "@/content/public.json";
import type { SilverArtVariant } from "@/components/SilverArt";

export type ContentSection = { heading: string; paragraphs: string[] };
export type PublicProject = {
  id: string;
  slug: string;
  publication: string;
  progress: string;
  title: string;
  summary: string;
  tags: string[];
  art: SilverArtVariant;
  updatedAt: string;
  sections: ContentSection[];
};
export type PublicNote = {
  id: string;
  slug: string;
  publication: string;
  title: string;
  summary: string;
  publishedAt: string;
  projectId: string;
  sections: ContentSection[];
};

// The catalog is an explicit publication snapshot, never a repository scan.
export function getProjects(): PublicProject[] {
  return catalog.projects
    .filter((project) => project.publication === "published")
    .map((project) => ({ ...project, art: project.art as PublicProject["art"] }));
}

export function getProject(slug: string) {
  return getProjects().find((project) => project.slug === slug);
}

export function getNotes(): PublicNote[] {
  return catalog.notes
    .filter((note) => note.publication === "published")
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
}

export function getNote(slug: string) {
  return getNotes().find((note) => note.slug === slug);
}

export function formatDate(date: string) {
  return date.replaceAll("-", ".");
}
