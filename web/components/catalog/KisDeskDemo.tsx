"use client";

import { useState } from "react";
import styles from "./KisDeskDemo.module.css";

// Public, deterministic examples from kis-ai-trading/src/fixture.ts.
// Keep the Lab visitor view independent of any account, API credential or model call.
const groups = [
  { label: "원화 환산 예수금", quantity: "", amount: 10_480_000, color: "#f3c977" },
  { label: "삼성전자", quantity: "200주", amount: 15_720_000, color: "#77e5cc" },
  { label: "Apple", quantity: "40주", amount: 10_480_000, color: "#78aef9" },
  { label: "Microsoft", quantity: "15주", amount: 7_860_000, color: "#c291ed" },
  { label: "SK하이닉스", quantity: "60주", amount: 7_860_000, color: "#e99083" },
];
const total = groups.reduce((sum, asset) => sum + asset.amount, 0);
const integer = new Intl.NumberFormat("ko-KR");
const points = [
  [0, 50_000_000], [2, 50_400_000], [4, 50_100_000], [6, 50_800_000],
  [8, 50_700_000], [10, 51_200_000], [12, 51_000_000], [14, 51_700_000],
  [16, 51_500_000], [18, 52_100_000], [20, 51_900_000], [30, total],
];
const indices = [
  ["KOSPI", "3,218.40"], ["KOSDAQ", "842.16"], ["나스닥 종합", "20,145.30"],
  ["다우", "45,602.10"], ["S&P 500", "6,425.80"],
];
const tabs = ["운용 요약", "거래 일지", "AX·보고서"] as const;
type Tab = typeof tabs[number];

const questions = [
  { text: "삼성전자 주문은 얼마나 체결됐나요?", answer: "10주 중 6주가 체결됐습니다. 09:07의 마지막 체결 기록에서 잔량은 4주, 비용 전 누적 체결액은 471,600원입니다.", view: "거래 일지", source: "09:07 부분 체결 기록" },
  { text: "예수금은 전체 자산의 몇 퍼센트인가요?", answer: "원화 환산 예수금 10,480,000원을 전체 평가액 52,400,000원으로 나누면 20%입니다.", view: "운용 요약", source: "10:24 자산 구성" },
] as const;

function ValuationChart() {
  const coordinates = points.map(([day, amount]) => `${4 + day / 30 * 392},${94 - (amount - 50_000_000) / 2_500_000 * 86}`).join(" ");
  return <figure className={styles.figure}>
    <svg viewBox="0 0 400 104" preserveAspectRatio="none" role="img"
      aria-label="합성 계좌의 원화 환산 평가액. 11월 3일 5천만 원에서 12월 3일 5천240만 원으로 변동.">
      {[12, 53, 94].map(y => <line key={y} x1="0" y1={y} x2="400" y2={y} stroke="#344355" />)}
      <polygon points={`4,102 ${coordinates} 396,102`} fill="#77e5cc" fillOpacity=".10" />
      <polyline points={coordinates} fill="none" stroke="#77e5cc" strokeWidth="2.5"
        vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
    <figcaption><span>11. 03.</span><span>12. 03.</span></figcaption>
  </figure>;
}

function Holdings() {
  let start = 0;
  const slices = groups.map(asset => {
    const end = start + asset.amount / total * 100;
    const slice = `${asset.color} ${start}% ${end}%`;
    start = end;
    return slice;
  });
  return <section className={styles.panel}>
    <h3>보유 자산</h3>
    <div className={styles.assets}>
      <div className={styles.donut} style={{ background: `conic-gradient(${slices.join(",")})` }} aria-hidden="true">
        <div><small>예수금</small><strong>20%</strong></div>
      </div>
      <ul className={styles.legend}>{groups.map(asset => <li key={asset.label}>
        <span className={styles.dot} style={{ backgroundColor: asset.color }} />
        <span>{asset.label}{asset.quantity && <small>{asset.quantity}</small>}</span>
        <strong>{asset.amount / total * 100}%</strong>
      </li>)}</ul>
    </div>
  </section>;
}

const events = [
  ["08:35", "장전 자료", "삼성전자의 일별 가격과 거래량을 수집한 예시 자료를 저장했습니다."],
  ["08:40", "매수 후보", "삼성전자 10주를 지정가 78,600원에 매수하는 후보를 기록했습니다."],
  ["09:00", "주문 접수", "10주 매수 주문이 접수됐습니다."],
  ["09:07", "부분 체결", "6주가 체결됐습니다. 누적 체결액은 비용 전 471,600원이고 잔량은 4주입니다."],
];
function Journal() {
  return <section className={styles.panel}>
    <h3>삼성전자 매수 주문 추적</h3>
    <ol className={styles.events}>{events.map(([time, title, description]) => <li key={time}>
      <time>{time}</time><div><strong>{title}</strong><p>{description}</p></div>
    </li>)}</ol>
  </section>;
}

export default function KisDeskDemo() {
  const [tab, select] = useState<Tab>("운용 요약");
  const [questionIndex, setQuestionIndex] = useState(0);
  const question = questions[questionIndex];
  return <section className={styles.desk} aria-label="운용 데스크 공개 데모">
    <header className={styles.header}>
      <div><p className={styles.mode}>합성 데이터 · 읽기 전용</p><h2>운용 데스크</h2></div>
      <p className={styles.stamp}>재생 기준 <time dateTime="2026-12-03T10:24:00+09:00">2026. 12. 03. 10:24 KST</time></p>
    </header>
    <nav className={styles.nav} aria-label="공개 데모 화면">
      {tabs.map(label => <button key={label} type="button" aria-pressed={tab === label} onClick={() => select(label)}>{label}</button>)}
    </nav>
    {tab === "운용 요약" && <>
      <dl className={styles.tickers}>{indices.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <div className={styles.grid}>
        <section className={styles.panel}>
          <h3>원화 환산 평가액</h3><p className={styles.amount}>{integer.format(total)}<small>원</small></p>
          <p className={styles.gain}>+4.80% <span>예시 기간 수익률</span></p>
          <ValuationChart />
        </section>
        <Holdings />
      </div>
      <div className={styles.order}>
        <div><h3>최근 주문</h3><p>삼성전자 <span>매수 10주 중 6주 체결</span></p></div>
        <button type="button" onClick={() => select("거래 일지")}>주문 추적 →</button>
      </div>
    </>}
    {tab === "거래 일지" && <Journal />}
    {tab === "AX·보고서" && <div className={styles.stack}>
      <section className={styles.panel}>
        <h3>계좌에 질문</h3><p className={styles.caption}>질문을 선택하면 합성 기록으로 작성한 예시 답변을 볼 수 있습니다.</p>
        <div className={styles.questions}>{questions.map((item, i) =>
          <button key={item.text} type="button" aria-pressed={i === questionIndex} onClick={() => setQuestionIndex(i)}>{item.text}</button>)}</div>
        <div className={styles.answer} aria-live="polite"><strong>AX 예시 답변</strong><p>{question.answer}</p></div>
        <div className={styles.sources}><span>답변 근거</span><button type="button" onClick={() => select(question.view)}>{question.source}</button></div>
      </section>
      <section className={styles.panel}>
        <h3>장중 포트폴리오 평가서</h3>
        <p className={styles.caption}>저장된 합성 계좌 평가 예시 · 10:24 KST</p>
        <dl className={styles.report}>
          <div><dt>계좌 평가</dt><dd>전체 평가액은 52,400,000원입니다. 예시 기간의 시작 평가액 50,000,000원과 비교하면 4.80% 올랐습니다.</dd></div>
          <div><dt>매매 결과</dt><dd>삼성전자 주문 10주 중 6주가 체결됐습니다. 4주는 평가 기준 시각에 미체결 상태입니다.</dd></div>
        </dl>
        <div className={styles.sources}><span>평가 근거</span>
          <button type="button" onClick={() => select("운용 요약")}>계좌 평가 이력</button>
          <button type="button" onClick={() => select("거래 일지")}>후보·주문·체결 기록</button>
        </div>
      </section>
    </div>}
  </section>;
}
