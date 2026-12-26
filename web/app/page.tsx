import { headers } from "next/headers";
import { GitHubActivity } from "@/components/GitHubActivity";
import { GitHubContributions } from "@/components/GitHubContributions";
import { NoteList } from "@/components/NoteList";
import { CatalogLink as Link } from "@/components/CatalogLink";
import { FeaturedProjects, type FeaturedProject } from "@/components/home/FeaturedProjects";
import { Section } from "@/components/home/Section";
import styles from "@/components/home/Home.module.css";
import { getPublicCatalog } from "@/lib/public-catalog";
import { getHomeContent } from "@/lib/home-content";
import { publishedReleases, releaseDate } from "@/lib/release-notes";
import { localStatusLabels, projectKindLabels } from "@/lib/content-display";
import { getProjectLinkUrl, projectLinkLabels } from "@/lib/project-links";
import type { PublicProject } from "@/lib/content";
import { CONTACT_EMAIL } from "@/lib/studio-shell";
import { projectTile } from "@/lib/project-tile";
import { serviceLabels } from "@/lib/service-status";
import { countView } from "@/lib/page-views";
import { shareMeta, toMetadata } from "@/lib/page-meta";
import { featuredProjects } from "@/lib/site-content";

export const generateMetadata = () => toMetadata(shareMeta("/"));

const KST = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const time = (value: string) => <time dateTime={value}>{KST.format(new Date(value))}</time>;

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
  const [{ projects, notes, available }, { releases }, { site, services }] = await Promise.all([getPublicCatalog(), publishedReleases(), getHomeContent()]);
  if (available) countView("/", (await headers()).get("x-lab-visit"));
  const featured = featuredProjects(site.featured, projects);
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
            {services.map(service => <li key={service.id}>{service.name}, {serviceLabels[service.state]}</li>)}
            {local.map(project => <li key={project.id}>{project.title}, {project.status ? localStatusLabels[project.status] : "상태 확인 전"}</li>)}
            {latest && <li>마지막 배포, <time dateTime={latest.releasedAt}>{releaseDate(latest.releasedAt)}</time></li>}
            {!latest && services.length === 0 && local.length === 0 && <li>지금은 운영 상태를 불러오지 못했습니다.</li>}
          </ul>
          <p className={styles.liveNote}>배포 기록과, 서버가 각 서비스에서 직접 받은 응답을 그대로 보여 줍니다.</p>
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
      <ul className={styles.rows}>{others.map(project => <li key={project.id} data-project-row={project.slug}>
        <Link className={styles.rowTitle} href={`/projects/${project.slug}`}>{project.title}</Link>
        <span className={styles.rowLine}>{project.cardSummary ?? project.summary}</span>
        <span className={styles.rowMeta}>{project.kind ? projectKindLabels[project.kind] : "프로젝트"}{project.period ? `, ${project.period}` : ""}</span>
      </li>)}</ul>
    </section>}

    <section id="stack" className={`${styles.block} ${styles.twoCol}`} aria-label="기술과 걸어온 길">
      <div>
        <h2>기술</h2>
        <dl className={styles.facts}>{site.stack.map(item => <div key={item.area}><dt>{item.area}</dt><dd>{item.text}</dd></div>)}</dl>
      </div>
      <div id="career">
        <h2>걸어온 길</h2>
        <dl className={`${styles.facts} ${styles.factsWide}`}>{site.career.map(item => <div key={item.what}><dt>{item.when}</dt><dd><strong>{item.what}</strong>, {item.detail}</dd></div>)}</dl>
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
        <p className={styles.lede}>같은 데스크탑에서 서로 분리된 서비스가 돌아갑니다. 상태는 서버 안에서 각 서비스를 1분마다 직접 확인한 값이고, 배포는 main에 병합될 때마다 자동으로 이루어집니다.</p>
        <div className={styles.glassTable}>
          <table>
            <thead><tr><th scope="col">서비스</th><th scope="col">상태</th><th scope="col">최근 기록</th></tr></thead>
            <tbody>
              <tr><th scope="row">Lab 웹</th><td><span className={styles.state} data-state={latest ? "healthy" : "unknown"}>{latest ? "운영 중" : "확인 전"}</span></td><td>{latest ? <>{latest.version}, {releaseDate(latest.releasedAt)}</> : "배포 기록을 불러오지 못했습니다"}</td></tr>
              {services.map(service => <tr key={service.id}>
                <th scope="row">{service.projectSlug ? <Link href={`/projects/${service.projectSlug}`}>{service.name}</Link> : service.name}</th>
                <td><span className={styles.state} data-state={service.state}>{serviceLabels[service.state]}</span></td>
                <td>{service.description}{service.description && " "}
                  {service.state === "stopped" && service.lastHealthyAt ? <>마지막 정상 응답 {time(service.lastHealthyAt)}. </> : service.checkedAt ? <>{time(service.checkedAt)} 확인. </> : null}
                  {service.uptime !== null && <>최근 30일 응답률 {service.uptime}%. </>}
                  {service.url && <a className={styles.open} href={service.url} target="_blank" rel="noopener noreferrer">열어보기<span className="sr-only"> ({service.name}, 새 탭)</span></a>}</td>
              </tr>)}
              {local.map(project => <tr key={project.id}><th scope="row"><Link href={`/projects/${project.slug}`}>{project.title}</Link></th><td><span className={styles.state} data-state={project.status ?? "unknown"}>{project.status ? localStatusLabels[project.status] : "확인 전"}</span></td><td>{project.cardSummary ?? project.summary}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p className={styles.bandFoot}><Link href="/blog/lab-updates">Lab 업데이트</Link>에서 배포된 버전마다 무엇이 바뀌었는지 볼 수 있습니다.</p>
      </div>
    </section>
  </div>;
}
