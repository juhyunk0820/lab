import { CatalogLink as Link } from "@/components/CatalogLink";
import { ContentBody } from "@/components/ContentBody";
import { NoteList } from "@/components/NoteList";
import { formatDate, noteCategoryLabels } from "@/lib/content-display";
import styles from "@/app/blog/blog.module.css";
import type { PublicProject, PublicNote } from "@/lib/content";

export function NoteView({ note, projects, notes, bodyHtml }: { note: PublicNote; projects: PublicProject[]; notes: PublicNote[]; bodyHtml?: string }) {
  const project = projects.find((item) => item.id === note.projectId);
  const categoryHref = `/blog#${note.category === "story" ? "stories" : "development"}`;
  const relatedNotes = notes.filter((item) => item.id !== note.id && item.category === note.category).slice(0, 3);
  return <article className={styles.article}>
    <div className="crumb"><Link href="/blog">이야기</Link> / <Link href={categoryHref}>{noteCategoryLabels[note.category]}</Link></div>
    <header className={styles.articleHeader}><h1>{note.title}</h1><p className={styles.summary}>{note.summary}</p><time className="meta" dateTime={note.publishedAt}>{formatDate(note.publishedAt)}</time></header>
    <div className={`bodycopy ${styles.body}`}><ContentBody html={bodyHtml} sections={note.sections} /></div>
    {project && <section className={styles.relatedProject} aria-labelledby="related-project-title"><h2 id="related-project-title">관련 프로젝트</h2><Link href={`/projects/${project.slug}`}><strong>{project.title}</strong><p>{project.summary}</p><span>프로젝트 자세히 보기</span></Link></section>}
    {relatedNotes.length > 0 && <section className={styles.relatedNotes} aria-labelledby="more-notes-title"><h2 id="more-notes-title">더 읽어보기</h2><NoteList notes={relatedNotes} projects={projects} /></section>}
    <nav className={styles.bottomNav} aria-label="이야기 탐색"><Link href={categoryHref}>{noteCategoryLabels[note.category]} 목록으로</Link><Link href="/projects">프로젝트 둘러보기</Link></nav>
  </article>;
}
