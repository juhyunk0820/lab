import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicCatalog } from "@/lib/public-catalog";
import { renderMarkdown } from "@/lib/markdown";
import { shareMeta, toMetadata } from "@/lib/page-meta";
import { NoteView } from "@/components/catalog/NoteView";

type Props = { params: Promise<{ slug: string }> };
// Resolve unknown slugs through the publication filter and the site's 404 UI.
export const dynamicParams = true;
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const note = (await getPublicCatalog()).notes.find(item => item.slug === slug);
  return note ? toMetadata(shareMeta(`/blog/${slug}`, note)) : { title: "기록을 찾을 수 없습니다" };
}

export default async function NotePage({ params }: Props) {
  const { slug } = await params;
  const { projects, notes, available } = await getPublicCatalog();
  if (!available) return <h1>카탈로그를 잠시 볼 수 없습니다</h1>;
  const note = notes.find(item => item.slug === slug);
  if (!note) notFound();
  return <NoteView note={note} projects={projects} notes={notes} bodyHtml={note.bodyMarkdown ? renderMarkdown(note.bodyMarkdown) : undefined} />;
}
