import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./Home.module.css";

export type ProfileLink = { label: string; href: string };
export type ProfileProps = {
  id?: string;
  name: string;
  role: string;
  roleLabel?: string;
  description: string;
  technologies: readonly string[];
  primaryAction: ProfileLink;
  links?: readonly ProfileLink[];
  /** Decorative artwork; identity and experience belong in the text props. */
  visual?: ReactNode;
};

export function Profile({ id = "about", name, role, roleLabel, description, technologies, primaryAction, links = [], visual }: ProfileProps) {
  const titleId = `${id}-title`;
  return <section id={id} className={`${styles.profile}${visual ? "" : ` ${styles.profileWithoutVisual}`}`} aria-labelledby={titleId}>
    <div className={styles.identity}>
      <h1 id={titleId} className={styles.name}>{name}</h1>
      <p className={styles.role}>{role}{roleLabel && <span>{roleLabel}</span>}</p>
    </div>
    {visual && <div className={styles.profileVisual} aria-hidden="true">{visual}</div>}
    <div className={styles.profileDetails}>
      <p className={styles.description}>{description}</p>
      {technologies.length > 0 && <ul className={styles.skills} aria-label="공개 프로젝트에서 사용한 기술">{technologies.map(technology => <li key={technology}>{technology}</li>)}</ul>}
      <div className={styles.profileActions}>
        <Link className={styles.primaryAction} href={primaryAction.href}>{primaryAction.label}<span aria-hidden="true">↓</span></Link>
        <div className={styles.profileLinks}>{links.map(link => <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}<span aria-hidden="true">↗</span><span className="sr-only"> (새 탭)</span></a>)}</div>
      </div>
    </div>
  </section>;
}
