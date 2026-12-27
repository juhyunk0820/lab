import { headers } from 'next/headers';
import { shareMeta, toMetadata } from '@/lib/page-meta';
import { countView } from '@/lib/page-views';
import { publishedReleases, sourceReleases, releaseChangeNames, releaseDate } from '@/lib/release-notes';
import styles from './updates.module.css';

export const generateMetadata = () => toMetadata(shareMeta('/blog/lab-updates', { title: 'Lab 업데이트', summary: 'Juhkang Lab의 변경 내용과 실제 운영 반영 기록.' }));
export const dynamic = 'force-dynamic';

export default async function LabUpdatesPage() {
  countView('/blog/lab-updates', (await headers()).get('x-lab-visit'));
  const published = await publishedReleases();
  const sources = sourceReleases();
  return <article className={styles.page}>
    <header className={styles.heading}><h1>Lab 업데이트</h1><p>만들고 고친 내용과 운영에 반영한 버전을 기록합니다.</p></header>
    <section className={styles.section} aria-labelledby="deployed-title"><h2 id="deployed-title">운영 반영 기록</h2>
      {published.releases.length ? published.releases.map(release => <article key={release.version} className={styles.release}>
        <div className={styles.meta}><strong>{release.version}</strong><time dateTime={release.releasedAt}>{releaseDate(release.releasedAt)} KST</time></div>
        <h3>{release.title}</h3><p>{release.summary}</p>
        <ul>{release.changes.map((change, index) => <li key={index}><span className={styles.kind}>{releaseChangeNames[change.type]}</span>{change.text}</li>)}</ul>
        <p className={styles.caption}>배포 성공 확인 · {release.commit.slice(0, 7)}</p>
      </article>) : <p className={styles.notice}>확인된 배포 기록을 아직 표시할 수 없습니다. 아래 소스 변경 기록은 배포 성공을 뜻하지 않습니다.</p>}
    </section>
    <section className={styles.section} aria-labelledby="source-title"><h2 id="source-title">소스 변경 기록</h2><p className={styles.caption}>공개할 내용을 검토해 작성합니다. 운영 반영 여부는 위 배포 기록을 기준으로 확인합니다.</p>
      {sources.map(entry => <article key={entry.id} className={styles.release}><time className={styles.caption} dateTime={entry.date}>{entry.date}</time><h3>{entry.title}</h3><p>{entry.summary}</p><ul>{entry.changes.map((change, index) => <li key={index}><span className={styles.kind}>{releaseChangeNames[change.type]}</span>{change.text}</li>)}</ul></article>)}
      {!sources.length && <p className={styles.notice}>첫 변경 기록을 준비하고 있습니다.</p>}
    </section>
  </article>;
}
