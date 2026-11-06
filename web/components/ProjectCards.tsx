import { PendingLink as Link } from "@/components/PendingLink";
import { SilverArt } from "@/components/SilverArt";
import { ProjectLinks } from "@/components/ProjectLinks";
import type { PublicProject } from "@/lib/content";

export function ProjectCards({ projects }: { projects: PublicProject[] }) {
  if (!projects.length) return <p className="box">아직 공개한 프로젝트가 없습니다.</p>;
  return <div className="cards project-gallery" data-count={projects.length === 1 ? "single" : "multiple"}>{projects.map((project) => <article className="project-card" key={project.id}>
      <Link className="card" href={`/projects/${project.slug}`}>
        <div className="cover project-cover" data-project={project.slug}><SilverArt variant={project.art} /></div>
        <div className="project-card-copy">
          <h3>{project.title}</h3>
          <p>{project.cardSummary ?? project.summary}</p>
        </div>
      </Link>
      <ProjectLinks links={project.links} title={project.title} />
    </article>)}</div>;
}
