import { CatalogLink as Link } from "@/components/CatalogLink";
import { formatDate } from "@/lib/content-display";
import type { PublicNote, PublicProject } from "@/lib/content";

export function NoteList({ notes, projects, variant = "default" }: { notes: PublicNote[]; projects: PublicProject[]; variant?: "default" | "home" }) {
  if (!notes.length) return <p className="box">아직 공개한 작업 기록이 없습니다.</p>;
  return <div className={`list note-list note-list--${variant}`}>{notes.map((note) => <Link className="row note-row" key={note.id} href={`/blog/${note.slug}`}>
    <time dateTime={note.publishedAt}>{formatDate(note.publishedAt)}</time>
    <span className="note-content"><span className="note-project">{projects.find(project => project.id === note.projectId)?.title ?? (note.category === "story" ? "다양한 이야기" : "개발 기록")}</span><strong className="note-title">{note.title}</strong>{variant === "home" && <span className="note-summary">{note.summary}</span>}</span>
    <span className="note-open" aria-hidden="true">↗</span>
  </Link>)}</div>;
}
