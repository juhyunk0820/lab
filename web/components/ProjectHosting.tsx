import { hostingLabels, localStatusLabels } from "@/lib/content-display";
import type { PublicProject } from "@/lib/content";

export function ProjectHosting({ project }: { project: PublicProject }) {
  if (!project.hosting) return null;
  return <p className="project-hosting">
    <span>{hostingLabels[project.hosting]}</span>
    {project.status && <span>로컬 운영 상태: {localStatusLabels[project.status]}</span>}
  </p>;
}
