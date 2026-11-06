import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SilverArt } from "@/components/SilverArt";
import { ContentSections } from "@/components/ContentSections";
import { NoteList } from "@/components/NoteList";
import { ProjectLinks } from "@/components/ProjectLinks";
import { PrivateCodeBadge } from "@/components/PrivateCodeBadge";
import { formatDate, getNotes, getProject, getProjects, getPortfolioSourceUrl, projectKindLabels } from "@/lib/content";
import styles from "../projects.module.css";

type Props = { params: Promise<{ slug: string }> };
// Resolve unknown slugs through the publication filter and the site's 404 UI.
export const dynamicParams = true;
export function generateStaticParams() { return getProjects().map(({ slug }) => ({ slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = getProject((await params).slug);
  return project ? { title: project.title, description: project.summary } : { title: "프로젝트를 찾을 수 없습니다" };
}

export default async function ProjectPage({ params }: Props) {
  const project = getProject((await params).slug);
  if (!project) notFound();
  const notes = getNotes().filter((note) => note.projectId === project.id);
  const sourceUrl = getPortfolioSourceUrl(project.sourceUrl);
  return <article className={styles.page}>
    <div className="crumb"><Link href="/projects">프로젝트</Link> / {project.title}</div>
    <header className={styles.intro}><div className="project-title-meta"><p className="meta">{projectKindLabels[project.kind ?? "personal"]}</p>{(project.clientOwnedCode || project.sourceVisibility === "private") && <PrivateCodeBadge clientOwned={project.clientOwnedCode} />}</div><h1>{project.title}</h1><p>{project.summary}</p></header>
    <div className={styles.detailGrid}>
      <div>
        <div className={`bodycopy ${styles.content}`}>
          {project.role && <section><h2>맡은 역할</h2><p>{project.role}</p></section>}
          <ContentSections sections={project.sections} />
        </div>
        <section id="related-notes" className={styles.related} aria-labelledby="related-title"><div className={styles.sectionHeading}><h2 id="related-title">관련 작업 기록</h2><span className="meta">{notes.length}편</span></div>{notes.length ? <NoteList notes={notes} projects={getProjects()} /> : <p className={styles.empty}>아직 이 프로젝트에 연결된 공개 글이 없습니다.</p>}<Link className={styles.backLink} href="/blog#development">개발 기록 둘러보기</Link></section>
      </div>
      <aside className={styles.projectInfo} aria-label="프로젝트 정보">
        <div className={styles.visual}><SilverArt variant={project.art} /></div>
        <dl><div><dt>상태</dt><dd>{project.outcome ?? (project.progress === "complete" ? "완료" : "진행 중")}</dd></div><div><dt>유형</dt><dd>{projectKindLabels[project.kind ?? "personal"]}</dd></div>{project.organization && <div><dt>진행 조직</dt><dd>{project.organization}</dd></div>}{project.engagement && <div><dt>계약 형태</dt><dd>{project.engagement}</dd></div>}{project.period && <div><dt>참여 기간</dt><dd>{project.period}</dd></div>}<div><dt>기록 기준</dt><dd><time dateTime={project.updatedAt}>{formatDate(project.updatedAt)}</time></dd></div></dl>
        <h2>사용 기술</h2><div className="tags">{project.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div>
        {project.clientOwnedCode ? <p className="project-code-notice">클라이언트 소유 프로젝트로 소스 코드는 공개하지 않습니다.</p> : project.sourceVisibility === "private" ? <p className="project-code-notice">소스 코드는 비공개이며 GitHub 링크는 팀 페이지로 연결됩니다.</p> : null}
        <ProjectLinks links={project.links} title={project.title} />
        <Link href="#related-notes">관련 글 {notes.length}편 보기</Link>
        {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer">포트폴리오 원문 보기</a>}
      </aside>
    </div>
    <nav className={styles.bottomNav} aria-label="프로젝트 탐색"><Link href="/projects">프로젝트 목록으로</Link><Link href="/blog#stories">다양한 이야기 읽기</Link></nav>
  </article>;
}
