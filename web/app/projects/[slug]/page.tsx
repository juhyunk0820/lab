import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SilverArt } from "@/components/SilverArt";
import { ContentSections } from "@/components/ContentSections";
import { NoteList } from "@/components/NoteList";
import { formatDate, getNotes, getProject, getProjects } from "@/lib/content";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export function generateStaticParams() { return getProjects().map(({ slug }) => ({ slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = getProject((await params).slug);
  return project ? { title: project.title, description: project.summary } : { title: "프로젝트를 찾을 수 없습니다" };
}

export default async function ProjectPage({ params }: Props) {
  const project = getProject((await params).slug);
  if (!project) notFound();
  const notes = getNotes().filter((note) => note.projectId === project.id);
  return <>
    <div className="crumb"><Link href="/projects">프로젝트</Link> / {project.title}</div><h1>{project.title}</h1>
    <div className="split">
      <div><div className="bodycopy"><ContentSections sections={project.sections} /></div><div className="line"><h2>관련 작업 기록</h2><span className="meta">공개 기록</span></div><NoteList notes={notes} projects={getProjects()} /></div>
      <aside className="box"><div className="cover"><SilverArt variant={project.art} /></div><h2>프로젝트 정보</h2><p>{project.summary}</p><div className="tags"><span className="tag">진행 중</span>{project.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div><p className="meta">기록 기준 <time dateTime={project.updatedAt}>{formatDate(project.updatedAt)}</time></p></aside>
    </div>
  </>;
}
