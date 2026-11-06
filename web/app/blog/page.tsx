import type { Metadata } from "next";
import { NoteList } from "@/components/NoteList";
import { getNotes, getProjects } from "@/lib/content";
import Link from "next/link";
import styles from "./blog.module.css";

export const metadata: Metadata = { title: "이야기", description: "개발 기록과 다양한 이야기를 읽어보세요." };

export default function BlogPage() {
  const notes = getNotes();
  const projects = getProjects();
  const development = notes.filter((note) => note.category === "development");
  const stories = notes.filter((note) => note.category === "story");
  return <div className={styles.page}>
    <div className="crumb"><Link href="/">Lab</Link> / 이야기</div>
    <header className={styles.intro}><h1>이야기</h1><p>개발 과정에서 배운 것과 관심 있는 이야기를 글로 남깁니다.</p><span className="meta">공개 글 {notes.length}편</span></header>
    <nav className={styles.jumpLinks} aria-label="이야기 분류"><Link href="#development">개발 기록 <span>{development.length}</span></Link><Link href="#stories">다양한 이야기 <span>{stories.length}</span></Link></nav>
    <section id="development" className={styles.collection} aria-labelledby="development-title"><div className={styles.sectionHeading}><h2 id="development-title">개발 기록</h2><span className="meta">{development.length}편</span></div>{development.length ? <NoteList notes={development} projects={projects} /> : <p className={styles.empty}>아직 공개한 개발 기록이 없습니다.</p>}</section>
    <section id="stories" className={styles.collection} aria-labelledby="stories-title"><div className={styles.sectionHeading}><h2 id="stories-title">다양한 이야기</h2><span className="meta">{stories.length}편</span></div>{stories.length ? <NoteList notes={stories} projects={projects} /> : <p className={styles.empty}>아직 공개한 이야기가 없습니다.</p>}</section>
  </div>;
}
