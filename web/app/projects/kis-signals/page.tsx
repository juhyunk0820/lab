import { headers } from "next/headers";
import { CatalogLink as Link } from "@/components/CatalogLink";
import { SignalBoard } from "@/components/trading/SignalBoard";
import { Scorecard, Strategies } from "@/components/trading/Strategies";
import styles from "@/components/trading/Trading.module.css";
import { readKisShowcase } from "@/lib/kis-desk-node";
import { shareMeta, toMetadata } from "@/lib/page-meta";
import { countView } from "@/lib/page-views";

export const generateMetadata = () => toMetadata(shareMeta("/projects/kis-signals", {
  title: "시그널·전략", summary: "KIS AI 트레이딩이 매일 찾는 시장 신호, 신호 성적표, 매주 검증해 고르는 추천 전략을 보여 줍니다.",
}));
export const dynamic = "force-dynamic";

// What the trading program does, grouped by what it is for. Facts come from the kis-ai-trading code (2026-12-08 analysis).
const FEATURES = [
  { title: "시장을 읽는 일", items: [
    "장이 끝나면 국내·미국 종목의 일봉에서 신호 8종을 찾고, 1·5·20거래일 뒤 수익을 지수와 비교해 채점합니다.",
    "시장 온도계, 업종 흐름, 재무 체력, 공시 보드, 이벤트 캘린더, 구루 13F 포트폴리오로 시장 전체를 한 화면에서 봅니다.",
    "DART 공시에서 위험 공시를 골라, 해당 회사는 며칠 동안 새로 자동 매수하지 않습니다.",
  ] },
  { title: "전략을 만들고 검증하는 일", items: [
    "전략을 말로 설명하면 규칙으로 바꾸고 백테스트합니다. 결과에는 A부터 F까지 신뢰도와 몬테카를로 1,000회 결과가 붙습니다.",
    "매주 신호와 청산 규칙 40개 조합을 학습·검증 구간으로 나눠 시험하고, 통과한 것만 추천 전략으로 올립니다.",
    "추천 뒤 성과가 나빠지면 사람이 손대지 않아도 추천에서 내립니다.",
  ] },
  { title: "주문하고 돌아보는 일", items: [
    "주문을 자율, 지시, 제안 세 가지로 나누고 위임 한도 안에서만 자동으로 실행합니다.",
    "장 전에 AI가 종목을 판단하고, 그 판단이 1·5·20일 뒤 맞았는지 다시 채점해 다음 판단에 씁니다.",
    "아침 8시 30분에 장전 시장 보고서를, 저녁 6시에 매매 결과 보고서와 포트폴리오 평가서를 씁니다. 지금은 모의계좌로 매일 운용합니다.",
  ] },
  { title: "AI와 대화하는 일", items: [
    "AX 총괄 AI에게 말로 물으면, 신호·전략·주문·보고서 조회 도구를 함수 호출로 골라 답하고 필요한 작업은 카드로 만들어 줍니다.",
    "총괄, 장전 판단, 보고서, 주간 리뷰, 전략 연구를 맡은 담당 AI 다섯이 역할을 나눠 일합니다.",
    "웹, Windows 데스크톱 앱, 서버가 같은 데이터를 보고 같은 기능을 씁니다.",
  ] },
] as const;

export default async function TradingPage() {
  countView("/projects/kis-signals", (await headers()).get("x-lab-visit"));
  const read = await readKisShowcase();
  const data = read?.showcase ?? { signals: [], scorecards: [], recommended: [] };
  const received = read && new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(read.receivedAt));
  return <div className={styles.page}>
    <header className={styles.intro}>
      <nav className="crumb" aria-label="현재 위치"><Link href="/">홈</Link> / 시그널·전략</nav>
      <h1>KIS AI 트레이딩의 시그널과 전략</h1>
      <p>제가 만든 자동매매 프로그램 KIS AI 트레이딩이 매일 장 마감 뒤 찾은 신호와, 매주 직접 검증해 고른 전략을 그대로 보여 드립니다. 계좌 금액이나 보유 종목은 보여 주지 않습니다.</p>
      <div className={styles.introActions}>
        <Link className="primary" href="/projects/kis-ai-trading">프로젝트 소개 보기</Link>
        <a className={styles.secondary} href="https://github.com/juhyunk0820/kis-ai-trading" target="_blank" rel="noopener noreferrer">GitHub 저장소<span className="sr-only"> (새 탭)</span></a>
      </div>
      {read?.live
        ? <p className={styles.liveNote}><span className={styles.liveDot} aria-hidden="true" />집 서버의 KIS AI 트레이딩에서 5분마다 받아 온 값입니다.</p>
        : read ? <p className={styles.exampleNote} role="note">지금은 트레이딩 서버가 응답하지 않습니다. {received}에 마지막으로 받은 실제 값을 보여 드립니다.</p>
        : <p className={styles.exampleNote} role="note">지금은 트레이딩 서버에서 값을 받지 못했습니다. 연결되면 실제 신호와 전략이 여기에 표시됩니다.</p>}
    </header>

    <section className={styles.section} aria-labelledby="signals-title">
      <div className={styles.heading}>
        <h2 id="signals-title">오늘의 시그널</h2>
        <p>가장 최근 장 마감에서 조건을 채운 종목입니다. 각 카드 아래에 신호가 왜 나왔는지 숫자로 적었습니다. 신호는 관찰용이고 주문이 아닙니다.</p>
      </div>
      <SignalBoard signals={data.signals} />
    </section>

    <section className={styles.section} aria-labelledby="scorecard-title">
      <div className={styles.heading}>
        <h2 id="scorecard-title">신호 성적표</h2>
        <p>신호가 실제로 맞았는지 채점합니다. 매수 신호는 오른 것을, 매도 신호는 내린 것을 적중으로 세고 같은 기간 지수와 비교합니다.</p>
      </div>
      <Scorecard scorecards={data.scorecards} />
    </section>

    <section className={styles.section} aria-labelledby="strategies-title">
      <div className={styles.heading}>
        <h2 id="strategies-title">추천 전략</h2>
        <p>성적이 좋은 신호에 청산 규칙을 붙여 3년치 일봉으로 시험합니다. 학습과 검증 두 구간에서 모두 벌고, 낙폭 대비 수익이 그냥 들고 있는 것보다 나을 때만 추천합니다.</p>
      </div>
      <Strategies recommended={data.recommended} />
    </section>

    <section className={styles.section} aria-labelledby="features-title">
      <div className={styles.heading}>
        <h2 id="features-title">KIS AI 트레이딩이 하는 일</h2>
        <p>위의 시그널과 전략은 프로그램의 일부입니다. 2026년 12월 3일부터 다시 만든 2세대 프로그램에는 이런 기능이 있습니다.</p>
      </div>
      <div className={styles.features}>
        {FEATURES.map(group => <div key={group.title} className={styles.feature}>
          <h3>{group.title}</h3>
          <ul>{group.items.map(item => <li key={item}>{item}</li>)}</ul>
        </div>)}
      </div>
      <p className={styles.stack}>Node.js와 TypeScript 서버, React Native Windows 데스크톱 앱, 웹, PostgreSQL, Docker, GitHub Actions로 만들었습니다.</p>
    </section>
  </div>;
}
