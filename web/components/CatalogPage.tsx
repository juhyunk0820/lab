import { CatalogLink as Link } from "./CatalogLink";
import type { ReactNode } from "react";
import styles from "./CatalogPage.module.css";

export type CatalogGroup = {
  id: string;
  title: string;
  count: number;
  empty: string;
  content: ReactNode;
};

/** The same group defines its jump link, heading, count and empty state. */
export function CatalogPage({ title, description, unit, groups, filter, count }: {
  title: string; description: string; unit: string; groups: CatalogGroup[]; filter?: ReactNode; count?: string;
}) {
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  return <div className={styles.catalog}>
    <header className={styles.intro}><nav className="crumb" aria-label="현재 위치"><Link href="/">홈</Link> / {title}</nav><h1>{title}</h1><p>{description}</p><span className="meta">{count ?? `전체 ${total}${unit}`}</span></header>
    <nav className={styles.tabs} aria-label={`${title} 분류`}>{groups.map((group) =>
      <Link key={group.id} href={`#${group.id}`}>{group.title} <span>{group.count}</span></Link>)}</nav>
    {filter}
    {groups.map(({ id, title: heading, count, empty, content }) =>
      <section key={id} id={id} className={styles.group} aria-labelledby={`${id}-title`}>
        <div className={styles.heading}><h2 id={`${id}-title`}>{heading}</h2><span>{count}{unit}</span></div>
        {count ? content : <p className={styles.empty}>{empty}</p>}
      </section>)}
  </div>;
}
