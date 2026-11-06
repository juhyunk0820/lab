import type { Metadata } from "next";
import { CatalogPage } from "@/components/CatalogPage";
import { ProjectCards } from "@/components/ProjectCards";
import { getProjects, projectKindLabels } from "@/lib/content";

export const metadata: Metadata = { title: "프로젝트" };

export default function ProjectsPage() {
  const projects = getProjects();
  const groups = ["career", "personal", "team"] as const;
  return <CatalogPage title="프로젝트" description="경력으로 쌓은 작업, 개인의 실험, 팀으로 함께한 프로젝트를 소개합니다." unit="개" groups={groups.map(kind => {
    const selected = projects.filter(project => project.kind === kind);
    return { id: kind, title: projectKindLabels[kind], count: selected.length, empty: `아직 공개한 ${projectKindLabels[kind]}가 없습니다.`, content: <>{kind === "team" && <span id="collaboration" aria-hidden="true" />}<ProjectCards projects={selected} /></> };
  })} />;
}
