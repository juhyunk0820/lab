import Link from "next/link";
import { LabArtwork } from "@/components/LabArtwork";
import { ProjectCards } from "@/components/ProjectCards";
import { NoteList } from "@/components/NoteList";
import { getNotes, getProjects } from "@/lib/content";

export default function HomePage() {
  const projects = getProjects();
  const notes = getNotes();
  return <div className="home-page">
    <section className="profile-workbench" id="about" aria-labelledby="home-title">
      <div className="profile-copy">
        <div className="profile-signature" aria-hidden="true"><span className="profile-stamp">j.</span><span>강주현의 개인 작업실</span></div>
        <h1 id="home-title">안녕하세요,<br />강주현입니다.</h1>
        <p className="profile-position">React Native 개발자</p>
        <p className="profile-intro">앱을 만드는 일에서 시작해,<br className="desktop-break" /> API와 서버까지 직접 다뤄보고 있습니다.</p>
        <div className="profile-links">
          <a className="profile-portfolio" href="https://juhyunkang-portfolio.notion.site/" target="_blank" rel="noreferrer">포트폴리오 <span aria-hidden="true">↗</span><span className="sr-only"> (새 탭)</span></a>
          <a href="https://github.com/juhyunk0820" target="_blank" rel="noreferrer">GitHub<span className="sr-only"> (새 탭)</span></a>
        </div>
      </div>
      <div className="workbench-stage">
        <LabArtwork subject="workspace" />
        <div className="workbench-caption"><span>나의 작업대</span><span>앱, 웹, 그리고 홈서버</span></div>
      </div>
    </section>

    <section className="home-section" aria-labelledby="projects-title">
      <div className="section-heading"><div><h2 id="projects-title">프로젝트</h2><p>직접 만들고, 함께 완성한 작업들.</p></div><Link className="section-link" href="/projects">전체 {projects.length}개 <span aria-hidden="true">↗</span></Link></div>
      <ProjectCards projects={projects.slice(0, 3)} notes={notes} layout="featured" />
    </section>

    <section className="home-section journal-section" aria-labelledby="notes-title">
      <div className="section-heading"><div><h2 id="notes-title">최근 작업 기록</h2><p>만드는 과정에서 알게 된 것들을 남깁니다.</p></div><Link className="section-link" href="/blog">전체 {notes.length}편 <span aria-hidden="true">↗</span></Link></div>
      <div className="journal-layout">
        <NoteList notes={notes.slice(0, 3)} projects={projects} variant="home" />
        <aside className="journal-directory" aria-label="이야기 갈래">
          <div className="directory-symbol" aria-hidden="true"><span></span><span></span><span></span></div>
          <h3>기록의 두 갈래</h3>
          <Link href="/blog#development"><span><strong>개발 기록</strong><small>고민한 문제와 선택한 방법</small></span><span aria-hidden="true">↗</span></Link>
          <Link href="/blog#stories"><span><strong>다양한 이야기</strong><small>프로젝트 밖에서 이어지는 생각들</small></span><span aria-hidden="true">↗</span></Link>
        </aside>
      </div>
    </section>
  </div>;
}
