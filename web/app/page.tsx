import Link from "next/link";
import { SilverArt } from "@/components/SilverArt";
import { ProjectCards } from "@/components/ProjectCards";
import { NoteList } from "@/components/NoteList";
import { getNotes, getProjects } from "@/lib/content";

export default function HomePage() {
  const projects = getProjects();
  const notes = getNotes();
  return <>
    <section className="hero" aria-labelledby="home-title">
      <div><h1 id="home-title">나의 Lab <small>Home laboratory</small></h1><p>개발하고, 검증한 과정을 기록합니다.</p><div className="tools"><Link className="primary" href="/projects">프로젝트 보기</Link><Link href="/blog">작업 기록 읽기</Link></div></div>
      <SilverArt variant="profile" />
    </section>
    <section aria-labelledby="projects-title"><div className="line"><h2 id="projects-title">프로젝트</h2><Link className="meta" href="/projects">전체 {projects.length}개</Link></div><ProjectCards projects={projects} /></section>
    <section aria-labelledby="notes-title"><div className="line"><h2 id="notes-title">최근 작업 기록</h2><Link className="meta" href="/blog">전체 기록</Link></div><NoteList notes={notes.slice(0, 3)} projects={projects} /></section>
  </>;
}
