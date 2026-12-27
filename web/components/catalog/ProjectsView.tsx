"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CatalogPage } from "@/components/CatalogPage";
import { ProjectCards } from "@/components/ProjectCards";
import { projectKindLabels } from "@/lib/content-display";
import { sameTag, sharedTags, withTag } from "@/lib/project-tags";
import type { PublicProject } from "@/lib/content";
import styles from "@/components/CatalogPage.module.css";

export function ProjectsView({ projects }: { projects: PublicProject[] }) {
  const [tag, setTag] = useState("");
  const query = useSearchParams();
  // The gateway does not forward queries, so the address is read in the browser. The server always sends every project.
  useEffect(() => {
    const read = () => setTag(new URLSearchParams(location.search).get("tag")?.slice(0, 80) ?? "");
    read();
    addEventListener("popstate", read);
    return () => removeEventListener("popstate", read);
  }, [query]);
  const tags = sharedTags(projects, tag);
  const active = tags.find(item => sameTag(item.name, tag));
  const shown = active ? withTag(projects, active.name) : projects;
  const choose = (name: string) => {
    setTag(name);
    history.replaceState(history.state, "", location.pathname + (name ? `?tag=${encodeURIComponent(name)}` : ""));
  };
  const groups = (["career", "personal", "team"] as const).map(kind => ({ kind, selected: shown.filter(project => project.kind === kind) }))
    .filter(group => !active || group.selected.length);
  return <CatalogPage title="프로젝트" description="경력으로 쌓은 작업, 개인의 실험, 팀으로 함께한 프로젝트를 소개합니다." unit="개"
    count={active && `${active.name} ${shown.length}개, 전체 ${projects.length}개`}
    filter={tags.length > 0 && <div className={styles.filter} role="group" aria-label="기술로 고르기">
      <button type="button" aria-pressed={!active} onClick={() => choose("")}>전체</button>
      {tags.map(item => <button type="button" key={item.name} aria-pressed={item === active} onClick={() => choose(item === active ? "" : item.name)}>{item.name} <span>{item.count}</span></button>)}
      <p className="sr-only" role="status">{active ? `${active.name} 프로젝트 ${shown.length}개` : ""}</p>
    </div>}
    groups={groups.map(({ kind, selected }) => ({ id: kind, title: projectKindLabels[kind], count: selected.length, empty: `아직 공개한 ${projectKindLabels[kind]}가 없습니다.`,
      content: <>{kind === "team" && <span id="collaboration" aria-hidden="true" />}<ProjectCards projects={selected} /></> }))} />;
}
