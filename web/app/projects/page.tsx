import type { Metadata } from "next";
import { ProjectCards } from "@/components/ProjectCards";
import { getProjects } from "@/lib/content";
import Link from "next/link";
import styles from "./projects.module.css";

export const metadata: Metadata = { title: "프로젝트" };

export default function ProjectsPage() {
  const projects = getProjects();
  const personal = projects.filter((project) => project.kind !== "collaboration");
  const collaboration = projects.filter((project) => project.kind === "collaboration");
  return <div className={styles.page}>
    <div className="crumb"><Link href="/">Lab</Link> / 프로젝트</div>
    <header className={styles.intro}><h1>프로젝트</h1><p>직접 만든 작업과 함께 완성한 작업의 역할, 결과, 다음 단계를 소개합니다.</p><span className="meta">공개 프로젝트 {projects.length}개</span></header>
    <nav className={styles.jumpLinks} aria-label="프로젝트 분류"><Link href="#personal">개인 프로젝트 <span>{personal.length}</span></Link><Link href="#collaboration">함께한 프로젝트 <span>{collaboration.length}</span></Link></nav>
    <section id="personal" className={styles.collection} aria-labelledby="personal-title"><div className={styles.sectionHeading}><h2 id="personal-title">개인 프로젝트</h2><span className="meta">{personal.length}개</span></div>{personal.length ? <ProjectCards projects={personal} /> : <p className={styles.empty}>아직 공개한 개인 프로젝트가 없습니다.</p>}</section>
    <section id="collaboration" className={styles.collection} aria-labelledby="collaboration-title"><div className={styles.sectionHeading}><h2 id="collaboration-title">함께한 프로젝트</h2><span className="meta">{collaboration.length}개</span></div>{collaboration.length ? <ProjectCards projects={collaboration} /> : <p className={styles.empty}>아직 공개한 협업 프로젝트가 없습니다.</p>}</section>
  </div>;
}
