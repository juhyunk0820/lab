import { GitHubActivity } from "@/components/GitHubActivity";
import { GitHubContributions } from "@/components/GitHubContributions";
import { NoteList } from "@/components/NoteList";
import { CatalogLink as Link } from "@/components/CatalogLink";
import { FeaturedProjects, type FeaturedProject } from "@/components/home/FeaturedProjects";
import { Section } from "@/components/home/Section";
import styles from "@/components/home/Home.module.css";
import { getPublicCatalog } from "@/lib/public-catalog";
import { publishedReleases, releaseDate } from "@/lib/release-notes";
import { localStatusLabels, projectKindLabels } from "@/lib/content-display";
import { getProjectLinkUrl, projectLinkLabels } from "@/lib/project-links";
import type { PublicProject } from "@/lib/content";
import { CONTACT_EMAIL } from "@/lib/studio-shell";
import { projectTile } from "@/lib/project-tile";

const FEATURED = ["kis-ai-trading", "home-lab", "ai-petdoctor"];
const STACK = [
  { area: "앱", text: "React Native, Expo, React Native for Windows, Electron으로 iOS, Android, Windows 앱을 만들었습니다." },
  { area: "웹", text: "Next.js와 React, TypeScript로 이 사이트와 운용 데스크 웹을 만들었습니다." },
  { area: "서버", text: "Node.js로 거래 서버를, Spring Boot로 Artiv 서버를, Python으로 주식 자동매매 첫 버전의 매매 엔진을 만들었습니다. 집의 Windows 데스크탑을 홈 서버로 구축해 Lab과 거래 서버를 함께 운영하고 있습니다." },
  { area: "데이터", text: "PostgreSQL로 원장과 콘텐츠를 관리하고 백업과 복원을 시험했습니다." },
  { area: "운영", text: "Docker Compose, GitHub Actions, PowerShell, Tailscale Funnel로 배포와 복구를 자동화했습니다." },
  { area: "AI", text: "OpenAI API의 함수 호출로 AI가 앱 기능을 도구처럼 쓰게 했습니다." },
];
const PATH = [
  { when: "2025.10 – 2026.04", what: "대모산개발단", detail: "프론트엔드 개발자. AI 펫닥터와 Healing Sound 앱을 맡았습니다." },
  { when: "2019.03 – 2026.02", what: "세종대학교", detail: "컴퓨터공학과 학사" },
  { when: "2024", what: "캡스톤디자인 우수상", detail: "AI 기반 실시간 교통안내 시스템" },
];

function linksOf(project: PublicProject) {
  return (project.links ?? []).flatMap(link => {
    const url = getProjectLinkUrl(link);
    return url ? [{ label: link.label ?? projectLinkLabels[link.kind], url }] : [];
  });
}

function toFeatured(project: PublicProject): FeaturedProject {
  return {
    slug: project.slug, title: project.title, line: project.cardSummary ?? project.summary, summary: project.summary,
    kind: project.kind ? projectKindLabels[project.kind] : "프로젝트", period: project.period, role: project.role,
    tags: project.tags, links: linksOf(project), tile: projectTile(project.title, project.coverPhoto),
  };
}

export default async function HomePage() {
  const [{ projects, notes, available }, { releases }] = await Promise.all([getPublicCatalog(), publishedReleases()]);
  const featured = [...FEATURED.flatMap(slug => projects.filter(project => project.slug === slug)), ...projects.filter(project => !FEATURED.includes(project.slug))].slice(0, 3);
  const others = projects.filter(project => !featured.includes(project));
  const local = projects.filter(project => project.hosting === "local");
  const latest = releases[0];

  return <div className={styles.home}>
    <section id="about" className={styles.hero} aria-labelledby="about-title">
      <div className={styles.heroInner}>
        <div className={styles.heroCopy}>
          <h1 id="about-title" className={styles.heroTitle}>강주현의 Lab</h1>
          <p className={styles.heroLead}>만들고, 직접 운영하면서 배우는 곳입니다.</p>
          <p className={styles.heroText}>사용자 중심의 프로덕트를 만들고 배포하는 개발자 강주현입니다. 집에 홈 서버를 구축해 직접 운영하면서, 그 위에서 여러 프로젝트를 개발하고 있습니다. 이곳에서 지금까지 만든 프로젝트와 서버에서 돌아가고 있는 서비스를 둘러보실 수 있습니다.</p>
          <p className={styles.heroActions}>
            <a className="primary" href="https://github.com/juhyunk0820" target="_blank" rel="noopener noreferrer">GitHub<span className="sr-only"> (새 탭)</span></a>
            <a className={styles.secondary} href="https://juhyunkang-portfolio.notion.site/" target="_blank" rel="noopener noreferrer">노션 포트폴리오<span className="sr-only"> (새 탭)</span></a>
            <a className={styles.secondary} href={`mailto:${CONTACT_EMAIL}`}>메일 보내기<span className="sr-only"> ({CONTACT_EMAIL})</span></a>
          </p>
        </div>
        <div className={styles.glass}>
          <p className={styles.liveTitle}><span className={styles.liveDot} aria-hidden="true" />지금 이 서버에서 돌아가는 것</p>
          <ul className={styles.liveList}>
            {latest && <li>Lab 웹, {latest.version} 운영 중</li>}
            {local.map(project => <li key={project.id}>{project.title}, {project.status ? localStatusLabels[project.status] : "상태 확인 전"}</li>)}
            {latest && <li>마지막 배포, <time dateTime={latest.releasedAt}>{releaseDate(latest.releasedAt)}</time></li>}
            {!latest && local.length === 0 && <li>지금은 운영 상태를 불러오지 못했습니다.</li>}
          </ul>
          <p className={styles.liveNote}>배포 기록과 감시기가 확인한 상태를 그대로 보여 줍니다.</p>
        </div>
      </div>
    </section>

    <section id="projects" className={styles.block} aria-labelledby="projects-title">
      <div className={styles.blockHead}>
        <div><h2 id="projects-title">대표 프로젝트</h2><p className={styles.lede}>카드를 누르면 요약이 뜨고, 상세 보기에서 전체 설명을 볼 수 있습니다.</p></div>
        {available && <Link className="section-link" href="/projects">전체 {projects.length}개 보기</Link>}
      </div>
      {available ? <FeaturedProjects projects={featured.map(toFeatured)} /> : <p className={styles.empty}>프로젝트를 잠시 볼 수 없습니다.</p>}
    </section>

    {others.length > 0 && <section className={styles.block} aria-labelledby="others-title">
      <h2 id="others-title">다른 프로젝트</h2>
      <ul className={styles.rows}>{others.map(project => <li key={project.id}>
        <Link className={styles.rowTitle} href={`/projects/${project.slug}`}>{project.title}</Link>
        <span className={styles.rowLine}>{project.cardSummary ?? project.summary}</span>
        <span className={styles.rowMeta}>{project.kind ? projectKindLabels[project.kind] : "프로젝트"}{project.period ? `, ${project.period}` : ""}</span>
      </li>)}</ul>
    </section>}

    <section id="stack" className={`${styles.block} ${styles.twoCol}`} aria-label="기술과 걸어온 길">
      <div>
        <h2>기술</h2>
        <dl className={styles.facts}>{STACK.map(item => <div key={item.area}><dt>{item.area}</dt><dd>{item.text}</dd></div>)}</dl>
      </div>
      <div id="career">
        <h2>걸어온 길</h2>
        <dl className={`${styles.facts} ${styles.factsWide}`}>{PATH.map(item => <div key={item.what}><dt>{item.when}</dt><dd><strong>{item.what}</strong>, {item.detail}</dd></div>)}</dl>
      </div>
    </section>

    <div className={styles.block}><GitHubContributions /></div>

    <section id="recent-activity" className={`${styles.block} ${styles.twoCol}`} aria-label="최근 활동">
      <Section id="recent-notes" title="최근 작업 기록" variant="part" action={available ? <Link href="/blog">전체 {notes.length}편</Link> : undefined}>
        <div className={styles.noteCollection}>{available ? <NoteList notes={notes.slice(0, 3)} projects={projects} /> : <p>작업 기록을 잠시 볼 수 없습니다.</p>}</div>
      </Section>
      <GitHubActivity variant="part" />
    </section>

    <section id="server" className={styles.band} aria-labelledby="server-title">
      <div className={styles.bandInner}>
        <h2 id="server-title">이 서버에서 돌아가는 것</h2>
        <p className={styles.lede}>같은 데스크탑에서 서로 분리된 서비스가 돌아갑니다. 상태는 감시기가 확인한 값이고, 배포는 main에 병합될 때마다 자동으로 이루어집니다.</p>
        <div className={styles.glassTable}>
          <table>
            <thead><tr><th scope="col">서비스</th><th scope="col">상태</th><th scope="col">최근 기록</th></tr></thead>
            <tbody>
              <tr><th scope="row">Lab 웹</th><td><span className={styles.state} data-state={latest ? "healthy" : "unknown"}>{latest ? "운영 중" : "확인 전"}</span></td><td>{latest ? <>{latest.version}, {releaseDate(latest.releasedAt)}</> : "배포 기록을 불러오지 못했습니다"}</td></tr>
              {local.map(project => <tr key={project.id}><th scope="row"><Link href={`/projects/${project.slug}`}>{project.title}</Link></th><td><span className={styles.state} data-state={project.status ?? "unknown"}>{project.status ? localStatusLabels[project.status] : "확인 전"}</span></td><td>{project.cardSummary ?? project.summary}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p className={styles.bandFoot}><Link href="/blog/lab-updates">Lab 업데이트</Link>에서 배포된 버전마다 무엇이 바뀌었는지 볼 수 있습니다.</p>
      </div>
    </section>
  </div>;
}
