import { CatalogPage } from "@/components/CatalogPage";
import { NoteList } from "@/components/NoteList";
import type { PublicProject, PublicNote } from "@/lib/content";

export function BlogView({ projects, notes }: { projects: PublicProject[]; notes: PublicNote[] }) {
  const development = notes.filter((note) => note.category === "development");
  const stories = notes.filter((note) => note.category === "story");
  return <CatalogPage title="최근 작업 기록" description="개발 과정에서 배운 것과 관심 있는 이야기를 글로 남깁니다." unit="편" groups={[
    { id: "development", title: "개발 기록", count: development.length, empty: "아직 공개한 개발 기록이 없습니다.", content: <NoteList notes={development} projects={projects} /> },
    { id: "stories", title: "다양한 이야기", count: stories.length, empty: "아직 공개한 이야기가 없습니다.", content: <NoteList notes={stories} projects={projects} /> },
  ]} />;
}
