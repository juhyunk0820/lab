import { Suspense } from 'react';
import { Section } from '@/components/home/Section';
import { getGitHubContributions } from '@/lib/github-contributions';
import { CONTRIBUTION_PROFILE } from '@/lib/github-contributions-core.mjs';
import { ContributionCalendar } from './ContributionCalendar';
import styles from './GitHubContributions.module.css';

const checkedTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

async function CalendarContent() {
  const result = await getGitHubContributions();
  if (result.status === 'unavailable') return <p className={styles.notice} role="status">지금은 기여표를 불러올 수 없습니다. GitHub에서 최근 활동을 확인해 주세요.</p>;
  const { calendar } = result;
  return <div>
    <div className={styles.summary}><p><strong>{calendar.total.toLocaleString('ko-KR')}</strong>건의 기여</p><p>{calendar.start} — {calendar.end} · UTC</p></div>
    {result.status === 'stale' && <p className={styles.stale} role="status">갱신이 지연되어 마지막으로 확인한 기여표를 보여드립니다.</p>}
    <ContributionCalendar days={calendar.days} />
    <p className={styles.checked}>확인 <time dateTime={calendar.collectedAt}>{checkedTime.format(new Date(calendar.collectedAt))} KST</time> · 1시간 간격 수집{calendar.includesRestricted ? ' · 비공개 활동의 익명 건수 포함' : ' · 공개 기여 집계'}</p>
  </div>;
}

export function GitHubContributions() {
  return <Section id="github-contributions" title="GitHub 기여" description="최근 365일 · UTC · GitHub 프로필의 날짜별 기여 기록." action={<a href={CONTRIBUTION_PROFILE} target="_blank" rel="noopener noreferrer">GitHub 원본 보기 <span aria-hidden="true">↗</span><span className="sr-only"> (새 탭)</span></a>}>
    <Suspense fallback={<p className={styles.notice} role="status">기여 기록을 확인하고 있습니다.</p>}><CalendarContent /></Suspense>
  </Section>;
}
