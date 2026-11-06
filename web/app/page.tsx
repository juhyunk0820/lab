import Link from "next/link";
import { SilverArt } from "@/components/SilverArt";
import { GitHubActivity } from "@/components/GitHubActivity";
import { ProjectCards } from "@/components/ProjectCards";
import { NoteList } from "@/components/NoteList";
import { getNotes, getProjects } from "@/lib/content";

export default function HomePage() {
  const projects = getProjects();
  const notes = getNotes();
  return <div className="home-page">
    <section className="hero" id="about" aria-labelledby="home-title">
      <div className="profile-copy">
        <h1 id="home-title">강주현 <small>JuhyunKang</small></h1>
        <p className="profile-position">React Native Developer</p>
        <p className="profile-intro">앱을 만드는 일에서 시작해, API와 서버까지 직접 다뤄보고 있습니다.</p>
        <div className="profile-links">
          <a className="primary" href="https://juhyunkang-portfolio.notion.site/" target="_blank" rel="noreferrer">포트폴리오 보기<span className="sr-only"> (새 탭)</span></a>
          <a href="https://github.com/juhyunk0820" target="_blank" rel="noreferrer">GitHub <span aria-hidden="true">↗</span><span className="sr-only"> (새 탭)</span></a>
        </div>
      </div>
      <SilverArt variant="profile" />
    </section>

    <section className="home-section" aria-labelledby="projects-title">
      <div className="section-heading"><h2 id="projects-title">프로젝트</h2><Link className="section-link" href="/projects">전체 {projects.length}개 <span aria-hidden="true">↗</span></Link></div>
      <ProjectCards projects={projects.slice(0, 3)} notes={notes} layout="featured" />
    </section>

    <section className="home-section journal-section" aria-labelledby="notes-title">
      <div className="section-heading"><h2 id="notes-title">최근 작업 기록</h2><Link className="section-link" href="/blog">전체 {notes.length}편 <span aria-hidden="true">↗</span></Link></div>
      <NoteList notes={notes.slice(0, 3)} projects={projects} />
    </section>
    <GitHubActivity />
  </div>;
}
