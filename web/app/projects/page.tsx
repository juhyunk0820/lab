import type { Metadata } from "next";
import { ProjectCards } from "@/components/ProjectCards";
import { getProjects } from "@/lib/content";

export const metadata: Metadata = { title: "프로젝트" };

export default function ProjectsPage() {
  const projects = getProjects();
  return <section><div className="crumb">Lab / 프로젝트</div><div className="line"><h1>프로젝트</h1><span className="meta">공개 프로젝트 {projects.length}개</span></div><ProjectCards projects={projects} /></section>;
}
