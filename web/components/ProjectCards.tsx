import Link from "next/link";
import { SilverArt } from "@/components/SilverArt";
import type { PublicProject } from "@/lib/content";

export function ProjectCards({ projects }: { projects: PublicProject[] }) {
  if (!projects.length) return <p className="box">아직 공개한 프로젝트가 없습니다.</p>;
  return <div className="cards">{projects.map((project) => <Link className="card" key={project.id} href={`/projects/${project.slug}`}>
    <div className="cover"><SilverArt variant={project.art} /></div>
    <h3>{project.title}</h3>
    <p>{project.summary}</p>
    <div className="tags"><span className="tag">{project.progress === "complete" ? "완료" : "진행 중"}</span>{project.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div>
  </Link>)}</div>;
}
