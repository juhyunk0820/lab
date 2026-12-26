"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./Home.module.css";
import type { ProjectTile } from "@/lib/project-tile";

export type FeaturedLink = { label: string; url: string };
export type FeaturedProject = {
  slug: string;
  title: string;
  line: string;
  summary: string;
  kind: string;
  period?: string;
  role?: string;
  tags: string[];
  links: FeaturedLink[];
  tile: ProjectTile;
};

/** The project's cover photo when one is published, otherwise the title's first letter. */
function Tile({ tile }: { tile: ProjectTile }) {
  if (tile.kind === "letter") return <span className={styles.iconTile} aria-hidden="true">{tile.letter}</span>;
  return <span className={styles.iconTile} data-photo={tile.wide ? "wide" : "whole"} aria-hidden="true"><img src={tile.src} alt="" width={60} height={60} decoding="async" /></span>;
}

/** Home cards open a centered summary modal; the full story lives on the detail page. */
export function FeaturedProjects({ projects }: { projects: FeaturedProject[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const current = projects.find(project => project.slug === open) ?? null;
  const close = useCallback(() => { setOpen(null); opener.current?.focus(); }, []);

  useEffect(() => {
    if (!current) return;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { close(); return; }
      if (event.key !== "Tab" || !panel.current) return;
      // Keep keyboard focus inside the open modal.
      const items = [...panel.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
      if (items.length === 0) return;
      const first = items[0], last = items[items.length - 1], active = document.activeElement;
      if (event.shiftKey && (active === first || active === panel.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
  }, [current, close]);

  return <>
    <div className={styles.featuredGrid}>{projects.map(project => <article className={styles.featured} key={project.slug} data-project={project.slug}>
      <button type="button" className={styles.featuredOpen} aria-haspopup="dialog" onClick={event => { opener.current = event.currentTarget; setOpen(project.slug); }}>
        <Tile tile={project.tile} />
        <span className={styles.featuredTitle}>{project.title}</span>
        <span className={styles.featuredLine}>{project.line}</span>
        <span className="sr-only">요약 보기</span>
      </button>
      {project.links.length > 0 && <p className={styles.chips}>{project.links.map(link => <a key={link.url} className={styles.chip} href={link.url} target="_blank" rel="noopener noreferrer">{link.label}<span className="sr-only"> (새 탭)</span></a>)}</p>}
    </article>)}</div>

    {current && <div className={styles.scrim} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div ref={panel} className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="featured-sheet-title" tabIndex={-1}>
        <div className={styles.sheetBody}>
          <div className={styles.sheetHead}>
            <Tile tile={current.tile} />
            <div className={styles.sheetTitleBox}><p className={styles.sheetKind}>{current.kind}</p><h3 id="featured-sheet-title" className={styles.sheetTitle}>{current.title}</h3></div>
            <button type="button" className={styles.sheetClose} onClick={close}>닫기</button>
          </div>
          <p className={styles.sheetSummary}>{current.summary}</p>
          <dl className={styles.sheetFacts}>
            {current.period && <div><dt>기간</dt><dd>{current.period}</dd></div>}
            {current.role && <div><dt>맡은 일</dt><dd>{current.role}</dd></div>}
            {current.tags.length > 0 && <div><dt>기술</dt><dd>{current.tags.join(", ")}</dd></div>}
          </dl>
          <p className={styles.sheetActions}>
            <a className="primary" href={`/projects/${current.slug}`}>상세 보기</a>
            {current.links.map(link => <a key={link.url} className={styles.chip} href={link.url} target="_blank" rel="noopener noreferrer">{link.label}<span className="sr-only"> (새 탭)</span></a>)}
          </p>
        </div>
      </div>
    </div>}
  </>;
}
