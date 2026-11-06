import type { Metadata } from "next";
import { CatalogPage } from "@/components/CatalogPage";
import { ProjectCards } from "@/components/ProjectCards";
import { getProjects } from "@/lib/content";

export const metadata: Metadata = { title: "프로젝트" };

export default function ProjectsPage() {
  const projects = getProjects();
  const personal = projects.filter((project) => project.kind !== "collaboration");
  const collaboration = projects.filter((project) => project.kind === "collaboration");
  return <CatalogPage title="프로젝트" description="직접 만든 작업과 함께 완성한 작업의 역할, 결과, 다음 단계를 소개합니다." unit="개" groups={[
    { id: "personal", title: "개인 프로젝트", count: personal.length, empty: "아직 공개한 개인 프로젝트가 없습니다.", content: <ProjectCards projects={personal} /> },
    { id: "collaboration", title: "함께한 프로젝트", count: collaboration.length, empty: "아직 공개한 협업 프로젝트가 없습니다.", content: <ProjectCards projects={collaboration} /> },
  ]} />;
}
