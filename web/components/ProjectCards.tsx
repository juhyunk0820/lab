import Link from "next/link";
import { ProjectArtwork } from "@/components/LabArtwork";
import type { PublicNote, PublicProject } from "@/lib/content";

export function ProjectCards({ projects, notes = [], layout = "gallery" }: {
  projects: PublicProject[];
  notes?: PublicNote[];
  layout?: "gallery" | "featured";
}) {
  if (!projects.length) return <p className="box">아직 공개한 프로젝트가 없습니다.</p>;
  return <div className={`cards project-gallery project-gallery--${layout}`} data-count={projects.length === 1 ? "single" : "multiple"}>{projects.map((project) => {
    const related = notes.find(note => note.projectId === project.id);
    return <article className="project-card" key={project.id}>
      <Link className="card" href={`/projects/${project.slug}`}>
        <div className="cover project-cover" data-project={project.slug}><ProjectArtwork slug={project.slug} art={project.art} /><span className="project-cover-corner" aria-hidden="true">↗</span></div>
        <div className="project-card-copy">
          <div className="project-card-top"><span className="project-kind">{project.kind === "collaboration" ? "함께한 프로젝트" : "개인 프로젝트"}</span><span className={`project-progress${project.progress === "complete" ? " project-progress--complete" : ""}`}><span aria-hidden="true"></span>{project.progress === "complete" ? "작업 완료" : "진행 중"}</span></div>
          <h3>{project.title}</h3>
          <p>{project.summary}</p>
          {project.role && <p className="project-role"><span>맡은 일</span><strong>{project.role}</strong></p>}
          <div className="tags">{project.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
          <span className="project-open">프로젝트 살펴보기 <span aria-hidden="true">↗</span></span>
        </div>
      </Link>
      {related && <Link className="project-related" href={`/blog/${related.slug}`}><span>관련 이야기</span><strong>{related.title}</strong><span aria-hidden="true">↗</span></Link>}
    </article>;
  })}</div>;
}
