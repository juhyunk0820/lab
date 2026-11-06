import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentSections } from "@/components/ContentSections";
import { formatDate, getNote, getNotes, getProjects } from "@/lib/content";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export function generateStaticParams() { return getNotes().map(({ slug }) => ({ slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const note = getNote((await params).slug);
  return note ? { title: note.title, description: note.summary } : { title: "기록을 찾을 수 없습니다" };
}

export default async function NotePage({ params }: Props) {
  const note = getNote((await params).slug);
  if (!note) notFound();
  const project = getProjects().find((item) => item.id === note.projectId);
  return <article className="narrow">
    <div className="crumb"><Link href="/blog">작업 기록</Link> / <time dateTime={note.publishedAt}>{formatDate(note.publishedAt)}</time></div>
    <h1>{note.title}</h1><div className="bodycopy"><ContentSections sections={note.sections} />{project && <p><Link href={`/projects/${project.slug}`}>관련 프로젝트 · {project.title}</Link></p>}</div>
  </article>;
}
