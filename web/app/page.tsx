import { CatalogLink as Link } from "@/components/CatalogLink";
import { SilverArt } from "@/components/SilverArt";
import { GitHubActivity } from "@/components/GitHubActivity";
import { GitHubContributions } from "@/components/GitHubContributions";
import { ProjectCards } from "@/components/ProjectCards";
import { NoteList } from "@/components/NoteList";
import { Profile } from "@/components/home/Profile";
import { LatestRelease } from "@/components/home/LatestRelease";
import { Section } from "@/components/home/Section";
import styles from "@/components/home/Home.module.css";
import { getPublicCatalog } from "@/lib/public-catalog";

export default async function HomePage() {
  const { projects, notes, available } = await getPublicCatalog();
  const publishedTechnologies = new Set(projects.flatMap(project => project.tags));
  const profileTechnologies = ["React Native", "TypeScript", "Next.js", "Spring Boot", "PostgreSQL", "Docker"].filter(technology => publishedTechnologies.has(technology));
  return <div className={styles.home}>
    <Profile
      name="강주현"
      role="앱부터 서버까지 확장하는 풀스택 개발자"
      description="모바일 앱과 웹을 만들고, API·데이터베이스부터 홈서버 배포까지 연결합니다."
      technologies={profileTechnologies}
      primaryAction={{ label: "주요 프로젝트 보기", href: "#projects" }}
      links={[{ label: "포트폴리오", href: "https://juhyunkang-portfolio.notion.site/" }, { label: "GitHub", href: "https://github.com/juhyunk0820" }]}
      visual={<SilverArt variant="profile" />}
    />

    <Section id="projects" title="프로젝트" description="직접 운영하는 Lab과 함께 만든 서비스." action={available ? <Link href="/projects">전체 {projects.length}개 <span aria-hidden="true">↗</span></Link> : undefined}>
      <div className={styles.projectCollection}>{available ? <ProjectCards projects={projects.slice(0, 3)} /> : <p>프로젝트를 잠시 볼 수 없습니다.</p>}</div>
    </Section>

    <Section id="recent-activity" title="최근 활동">
      <div className={styles.activityGrid}>
        <Section id="recent-notes" title="최근 작업 기록" variant="part" description="만들고 운영하며 남긴 기록." action={available ? <Link href="/blog">전체 {notes.length}편 <span aria-hidden="true">↗</span></Link> : undefined}>
          <div className={styles.noteCollection}>{available ? <NoteList notes={notes.slice(0, 3)} projects={projects} /> : <p>작업 기록을 잠시 볼 수 없습니다.</p>}</div>
        </Section>
        <GitHubActivity variant="part" />
      </div>
    </Section>
    <GitHubContributions />
    <LatestRelease />
  </div>;
}
