import { Suspense } from "react";
import { getGitHubActivity } from "@/lib/github-activity";
import { GITHUB_PROFILE_URL } from "@/lib/github-activity-core";
import { Section } from "@/components/home/Section";
import styles from "./GitHubActivity.module.css";

const date = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

async function ActivityContent() {
  const activity = await getGitHubActivity();
  if (activity.status === "unavailable") return <p className={styles.notice} role="status">지금은 GitHub의 공개 커밋을 불러오지 못했습니다. 잠시 후 다시 방문하거나 GitHub에서 확인해 주세요.</p>;
  if (activity.status === "empty") return <div className={styles.result}><p className={styles.notice}>최근 1년의 검색 결과에서 표시할 공개 커밋이 없습니다.</p><p className={styles.checked}>확인 <time dateTime={activity.checkedAt}>{date.format(new Date(activity.checkedAt))} KST</time></p></div>;
  return <div className={styles.result}>
    <ul className={styles.commits}>{activity.items.map((commit) => <li key={commit.url}>
      <div className={styles.commitText}><span className={styles.repository}>{commit.repository}</span><a className={styles.title} href={commit.url} target="_blank" rel="noopener noreferrer">{commit.title}<span className="sr-only"> (GitHub 원문, 새 탭)</span></a></div>
      <time className={styles.date} dateTime={commit.authoredAt}>{date.format(new Date(commit.authoredAt))} KST</time>
    </li>)}</ul>
    <p className={styles.checked}>확인 <time dateTime={activity.checkedAt}>{date.format(new Date(activity.checkedAt))} KST</time> · 새 방문 시 5분 간격으로 갱신</p>
  </div>;
}

export function GitHubActivity({ variant = "card" }: { variant?: "card" | "part" }) {
  return <Section id="github-activity" title="최근 GitHub 커밋" variant={variant} description="최근 1년 · 공개 저장소 기본 브랜치 · 작성 시각순 최대 5개" action={<a href={GITHUB_PROFILE_URL} target="_blank" rel="noopener noreferrer">GitHub에서 보기<span aria-hidden="true">↗</span><span className="sr-only"> (새 탭)</span></a>}>
    <Suspense fallback={<p className={styles.notice} role="status">공개 커밋을 확인하고 있습니다.</p>}><ActivityContent /></Suspense>
  </Section>;
}
