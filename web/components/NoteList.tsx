import Link from "next/link";
import { formatDate, type PublicNote, type PublicProject } from "@/lib/content";

export function NoteList({ notes, projects }: { notes: PublicNote[]; projects: PublicProject[] }) {
  if (!notes.length) return <p className="box">아직 공개한 작업 기록이 없습니다.</p>;
  return <div className="list">{notes.map((note) => <Link className="row" key={note.id} href={`/blog/${note.slug}`}>
    <time dateTime={note.publishedAt}>{formatDate(note.publishedAt)}</time>
    <b>{note.title}</b>
    <span>{projects.find((project) => project.id === note.projectId)?.title ?? "작업 기록"}</span>
  </Link>)}</div>;
}
