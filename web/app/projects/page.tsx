import type { Metadata } from "next";
import { ProjectsView } from "@/components/catalog/ProjectsView";
import { getPublicCatalog } from "@/lib/public-catalog";

export const metadata: Metadata = { title: "프로젝트" };

export default async function ProjectsPage() {
  const { projects, available } = await getPublicCatalog();
  if (!available) return <h1>카탈로그를 잠시 볼 수 없습니다</h1>;
  return <ProjectsView projects={projects} />;
}
