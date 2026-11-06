import Link from 'next/link';
import { publishedReleases, releaseDate } from '@/lib/release-notes';
import { Section } from './Section';
import styles from '@/app/blog/lab-updates/updates.module.css';

export async function LatestRelease() {
  const { releases } = await publishedReleases();
  const latest = releases[0];
  return <Section id="lab-updates" title="Lab 업데이트" action={<Link href="/blog/lab-updates">변경 기록 보기</Link>}>
    <div className={styles.preview}>{latest ? <><strong>{latest.version} · {latest.title}</strong><p>{latest.summary}</p><ul>{latest.changes.slice(0, 3).map((change, index) => <li key={index}>{change.text}</li>)}</ul><time dateTime={latest.releasedAt}>운영 반영 {releaseDate(latest.releasedAt)} KST</time></> : <p>Lab의 변경 내용과 운영 반영 기록을 모았습니다.</p>}</div>
  </Section>;
}
