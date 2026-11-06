'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import type { ContributionDay } from '@/lib/github-contributions-core.mjs';
import styles from './GitHubContributions.module.css';

export function ContributionCalendar({ days }: { days: ContributionDay[] }) {
  const [active, setActive] = useState(days.length - 1);
  const [highlighted, setHighlighted] = useState(days.length - 1);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const offset = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const selected = days[highlighted];
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const change: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? days.length - 1 : event.key in change ? Math.max(0, Math.min(days.length - 1, index + change[event.key])) : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next); setHighlighted(next);
    refs.current[next]?.focus({ preventScroll: true });
    refs.current[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
  return <div className={styles.calendar}>
    <div className={styles.scroller} role="region" aria-label="GitHub 일별 기여 달력. 좁은 화면에서는 가로로 이동할 수 있습니다.">
      <div className={styles.months} aria-hidden="true">{days.map((day, index) => index === 0 || day.date.endsWith('-01') ? <span key={day.date} style={{ gridColumn: Math.floor((index + offset) / 7) + 1 }}>{Number(day.date.slice(5, 7))}월</span> : null)}</div>
      <div className={styles.grid} aria-describedby="contribution-help">
        {Array.from({ length: offset }, (_, index) => <span className={styles.blank} key={'blank-' + index} aria-hidden="true" />)}
        {days.map((day, index) => <button
          key={day.date} type="button" className={styles.day} data-level={day.level}
          ref={node => { refs.current[index] = node; }} tabIndex={active === index ? 0 : -1}
          aria-label={`${day.date} UTC · 기여 ${day.count.toLocaleString('ko-KR')}건`}
          onFocus={() => { setActive(index); setHighlighted(index); }}
          onPointerEnter={() => setHighlighted(index)} onPointerLeave={() => setHighlighted(active)}
          onKeyDown={event => move(event, index)}
        />)}
      </div>
    </div>
    <div className={styles.calendarFooter}>
      <p className={styles.selected} aria-live="polite">{selected.date} UTC · {selected.count.toLocaleString('ko-KR')}건</p>
      <div className={styles.legend} aria-label="기여가 적은 날부터 많은 날까지 명도 다섯 단계"><span>적음</span>{[0, 1, 2, 3, 4].map(level => <span key={level} className={styles.swatch} data-level={level} aria-hidden="true" />)}<span>많음</span></div>
    </div>
    <p id="contribution-help" className={styles.help}>날짜에 마우스를 올리거나 키보드 방향키로 기여 수를 확인할 수 있습니다.</p>
  </div>;
}
