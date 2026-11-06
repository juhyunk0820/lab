import type { Metadata } from "next";
import { NoteList } from "@/components/NoteList";
import { getNotes, getProjects } from "@/lib/content";

export const metadata: Metadata = { title: "작업 기록" };

export default function BlogPage() {
  const notes = getNotes();
  return <section><div className="crumb">Lab / 작업 기록</div><div className="line"><h1>작업 기록</h1><span className="meta">공개 기록 {notes.length}편</span></div><NoteList notes={notes} projects={getProjects()} /></section>;
}
