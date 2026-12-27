import { CatalogLink as Link } from "@/components/CatalogLink";
import { SilverArt } from "@/components/SilverArt";
import { ContentBody } from "@/components/ContentBody";
import { NoteList } from "@/components/NoteList";
import { ProjectLinks } from "@/components/ProjectLinks";
import { PrivateCodeBadge } from "@/components/PrivateCodeBadge";
import { formatDate, getPortfolioSourceUrl, projectKindLabels } from "@/lib/content-display";
import { ProjectHosting } from "@/components/ProjectHosting";
import { ProjectPhoto } from "@/components/ProjectPhoto";
import { projectPhotoUrl } from "@/lib/catalog-media";
import { PERSONAL_TRADING_SLUG, renderTradingDashboard, TRADING_DASHBOARD_CSS } from "@/lib/trading-dashboard";
import type { TradingSnapshot } from "@/lib/trading-snapshot";
import type { TradingPublication } from "@/lib/trading-publication";
import { TradingDashboard } from "./TradingDashboard";
import KisDeskDemo from "./KisDeskDemo";
import KisDeskAccess from "./KisDeskAccess";
import type { KisDesk } from "@/lib/kis-desk";
import KisChatEvidence from "./KisChatEvidence";
import styles from "@/app/projects/projects.module.css";
import type { PublicProject, PublicNote } from "@/lib/content";
import type { PublicService } from "@/lib/service-status";
import { ProjectServices } from "@/components/ProjectServices";

export function ProjectView({ project, projects, notes: catalogNotes, trading = null, tradingStale = false,
  tradingPublication = null, tradingPublicationEnabled = false, kisDesk = null, kisDeskPreview = false, bodyHtml, services = [] }: {
  project: PublicProject; projects: PublicProject[]; notes: PublicNote[]; trading?: TradingSnapshot | null; tradingStale?: boolean;
  tradingPublication?: TradingPublication | null; tradingPublicationEnabled?: boolean;
  kisDesk?: KisDesk | null; kisDeskPreview?: boolean; bodyHtml?: string; services?: PublicService[];
}) {
  const notes = catalogNotes.filter((note) => note.projectId === project.id);
  const sourceUrl = getPortfolioSourceUrl(project.sourceUrl);
  return <article className={styles.page}>
    <header className={styles.intro}><div className="crumb"><Link href="/projects">프로젝트</Link> / {project.title}</div><div className="project-title-meta"><p className="meta">{projectKindLabels[project.kind ?? "personal"]}</p>{(project.clientOwnedCode || project.sourceVisibility === "private") && <PrivateCodeBadge clientOwned={project.clientOwnedCode} />}</div><h1>{project.title}</h1><p>{project.summary}</p></header>
    {project.slug === "kis-ai-trading" && <>
      <div className="kis-showcase-link">
        <a className="primary" href="/projects/kis-portfolio" target="_blank" rel="noopener noreferrer">
          포트폴리오 보기 <span aria-hidden="true">↗</span><span className="sr-only"> (새 탭)</span>
        </a>
        <span>AI 운용 비서 AX의 자료 검색, 주문 경위 조회와 보고서 자동화 과정 · 슬라이드 17장</span>
        <Link href="/projects/kis-signals">시그널·전략 보기</Link>
      </div>
      <KisDeskDemo live={kisDesk} preview={kisDeskPreview} /><KisDeskAccess /><KisChatEvidence />
    </>}
    {project.slug === PERSONAL_TRADING_SLUG && (tradingPublicationEnabled || !trading ?
      <TradingDashboard initial={tradingPublication} refresh={tradingPublicationEnabled} /> : <>
        <style>{TRADING_DASHBOARD_CSS}</style>
        <div dangerouslySetInnerHTML={{ __html: renderTradingDashboard({ snapshot: trading, stale: tradingStale }) }} />
      </>)}
    <div className={styles.detailGrid}>
      <div>
        <div className={`bodycopy ${styles.content}`}>
          {project.role && <section><h2>맡은 역할</h2><p>{project.role}</p></section>}
          <ContentBody html={bodyHtml} sections={project.sections} />
        </div>
        {Boolean(project.galleryPhotos?.length) && <section className={styles.related} aria-labelledby="project-gallery">
          <h2 id="project-gallery">프로젝트 사진</h2>
          <ul className="project-photo-gallery">{project.galleryPhotos?.map(photo=><li key={photo.id}>
            <a href={projectPhotoUrl(photo.id)} target="_blank" rel="noreferrer" aria-label={photo.alt + " 크게 보기 (새 탭)"}>
              <ProjectPhoto photo={photo} />
            </a>
          </li>)}</ul>
        </section>}
        <section id="related-notes" className={styles.related} aria-labelledby="related-title"><div className={styles.sectionHeading}><h2 id="related-title">관련 작업 기록</h2><span className="meta">{notes.length}편</span></div>{notes.length ? <NoteList notes={notes} projects={projects} /> : <p className={styles.empty}>아직 이 프로젝트에 연결된 공개 글이 없습니다.</p>}<Link className={styles.backLink} href="/blog#development">개발 기록 둘러보기</Link></section>
      </div>
      <aside className={styles.projectInfo} aria-label="프로젝트 정보">
        <div className={styles.visual}>{project.coverPhoto ? <ProjectPhoto photo={project.coverPhoto} /> : <SilverArt variant={project.art} />}</div>
        <ProjectHosting project={project} />
        <ProjectServices services={services} />
        <dl><div><dt>상태</dt><dd>{project.outcome ?? (project.progress === "complete" ? "완료" : "진행 중")}</dd></div><div><dt>유형</dt><dd>{projectKindLabels[project.kind ?? "personal"]}</dd></div>{project.organization && <div><dt>진행 조직</dt><dd>{project.organization}</dd></div>}{project.engagement && <div><dt>계약 형태</dt><dd>{project.engagement}</dd></div>}{project.period && <div><dt>참여 기간</dt><dd>{project.period}</dd></div>}<div><dt>기록 기준</dt><dd><time dateTime={project.updatedAt}>{formatDate(project.updatedAt)}</time></dd></div></dl>
        <h2>사용 기술</h2><div className="tags">{project.tags.map((tag) => <Link className="tag" key={tag} href={`/projects?tag=${encodeURIComponent(tag)}`}>{tag}</Link>)}</div>
        {project.clientOwnedCode ? <p className="project-code-notice">클라이언트 소유 프로젝트로 소스 코드는 공개하지 않습니다.</p> : project.sourceVisibility === "private" && project.links?.some(link => link.kind === "githubOrganization") ? <p className="project-code-notice">소스 코드는 비공개이며 GitHub 링크는 팀 페이지로 연결됩니다.</p> : null}
        <ProjectLinks links={project.links} title={project.title} />
        <Link href="#related-notes">관련 글 {notes.length}편 보기</Link>
        {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer">포트폴리오 원문 보기</a>}
      </aside>
    </div>
    <nav className={styles.bottomNav} aria-label="프로젝트 탐색"><Link href="/projects">프로젝트 목록으로</Link><Link href="/blog#stories">다양한 이야기 읽기</Link></nav>
  </article>;
}
