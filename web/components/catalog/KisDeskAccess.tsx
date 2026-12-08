import { KIS_DESKTOP_DOWNLOAD_URL, KIS_DESKTOP_RELEASE_URL, KIS_README_URL, KIS_WEB_URL } from "@/lib/kis-desk-access";
import styles from "./KisDeskAccess.module.css";

const icon = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

/** Entry points next to the desk: the project README, the owner web (tailnet only) and the latest Windows build. */
export default function KisDeskAccess() {
  return <section className={styles.access} aria-labelledby="kis-access-title">
    <h2 id="kis-access-title" className={styles.title}>운용 데스크 열기</h2>
    <div className={styles.grid}>
      <a className={styles.card} href={KIS_README_URL} target="_blank" rel="noopener noreferrer">
        <span className={styles.icon}><svg {...icon}><path d="M6 3h9l3 3v15H6z" /><path d="M9 10h6M9 14h6M9 18h4" /></svg></span>
        <span className={styles.body}>
          <strong>프로젝트 소개 읽기 <span aria-hidden="true">↗</span></strong>
          <span>주요 기능과 작동 방식 · GitHub README</span>
        </span>
        <span className={styles.badge}>공개</span>
      </a>
      <a className={styles.card} href={KIS_WEB_URL} target="_blank" rel="noopener noreferrer">
        <span className={styles.icon}><svg {...icon}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></svg></span>
        <span className={styles.body}>
          <strong>웹에서 열기 <span aria-hidden="true">↗</span></strong>
          <span>전체 기능 · 운영자 Tailnet 기기에서만 열립니다</span>
        </span>
        <span className={styles.badge}>운영자 전용</span>
      </a>
      <a className={styles.card} href={KIS_DESKTOP_DOWNLOAD_URL} rel="noopener noreferrer">
        <span className={styles.icon}><svg {...icon}><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg></span>
        <span className={styles.body}>
          <strong>Windows 앱 받기</strong>
          <span>Windows 10·11 x64 · 최신 main 빌드 (zip)</span>
        </span>
        <span className={styles.badge}>다운로드</span>
      </a>
    </div>
    <p className={styles.note}>앱은 운영자의 거래 서버에 로그인해야 계좌를 볼 수 있습니다. <a href={KIS_DESKTOP_RELEASE_URL} target="_blank" rel="noopener noreferrer">릴리스 정보 보기</a></p>
  </section>;
}
