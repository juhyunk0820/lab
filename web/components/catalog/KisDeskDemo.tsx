"use client";

import { useState } from "react";
import KisMarketQuotes from "./KisMarketQuotes";
import styles from "./KisDeskDemo.module.css";
import type { KisDesk } from "@/lib/kis-desk";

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
    <p className={styles.caption}>합성 거래 기록</p>
    <ol className={styles.events}>{events.map(([time, title, description]) => <li key={time}>
      <time>{time}</time><div><strong>{title}</strong><p>{description}</p></div>
    </li>)}</ol>
  </section>;
}


// ---- Live summary from the home trading server (percent only, previous Seoul day) ----
const palette = ["#f3c977", "#77e5cc", "#78aef9", "#c291ed", "#e99083", "#9fd38a", "#e7a6c8", "#8fc9e6"];
const pct = (n: number | null, digits = 2) => n === null ? "—" : `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;
const kstStamp = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const reportKinds = { market_brief: "시장 브리핑", trade_review: "매매 결과", portfolio_review: "포트폴리오 평가" } as const;

function ReturnChart({ history }: { history: KisDesk["history"] }) {
  const rows = history.filter(h => h.returnPct !== null) as { day: string; returnPct: number }[];
  if (rows.length < 2) return <p className={styles.caption}>수익률 곡선은 이틀 이상 기록이 쌓이면 표시됩니다.</p>;
  const values = rows.map(r => r.returnPct);
  const low = Math.min(0, ...values), high = Math.max(0, ...values), span = high - low || 1;
  const y = (v: number) => 94 - (v - low) / span * 86;
  const coordinates = rows.map((r, i) => `${4 + i / (rows.length - 1) * 392},${y(r.returnPct)}`).join(" ");
  const last = values.at(-1)!;
  const color = last >= 0 ? "#77e5cc" : "#e99083";
  return <figure className={styles.figure}>
    <svg viewBox="0 0 400 104" preserveAspectRatio="none" role="img"
      aria-label={`누적 수익률. ${rows[0].day} 0%에서 ${rows.at(-1)!.day} ${pct(last)}로 변동.`}>
      <line x1="0" y1={y(0)} x2="400" y2={y(0)} stroke="#344355" />
      <polyline points={coordinates} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
    <figcaption><span>{rows[0].day.slice(5).replace("-", ". ")}.</span><span>{rows.at(-1)!.day.slice(5).replace("-", ". ")}.</span></figcaption>
  </figure>;
}

function LiveHoldings({ allocation }: { allocation: KisDesk["allocation"] }) {
  if (!allocation.available || !allocation.items.length) return <section className={styles.panel}>
    <h3>자산 비중</h3><p className={styles.caption}>원화 환산 합계를 확인할 수 있을 때 비중을 표시합니다.</p></section>;
  let start = 0;
  const items = allocation.items.map((item, i) => ({ ...item, color: palette[i % palette.length] }));
  const slices = items.map(item => { const end = start + item.weightPct; const s = `${item.color} ${start}% ${end}%`; start = end; return s; });
  const cash = items.filter(i => i.kind === "cash").reduce((sum, i) => sum + i.weightPct, 0);
  return <section className={styles.panel}>
    <h3>자산 비중</h3>
    <div className={styles.assets}>
      <div className={styles.donut} style={{ background: `conic-gradient(${slices.join(",")})` }} aria-hidden="true">
        <div><small>예수금</small><strong>{Math.round(cash)}%</strong></div>
      </div>
      <ul className={styles.legend}>{items.map(item => <li key={item.label}>
        <span className={styles.dot} style={{ backgroundColor: item.color }} />
        <span>{item.label}{item.market && <small>{item.market === "KR" ? "국내" : "미국"}</small>}</span>
        <strong>{item.weightPct.toFixed(1)}%</strong>
      </li>)}</ul>
    </div>
  </section>;
}

function LiveJournal({ trades }: { trades: KisDesk["trades"] }) {
  return <section className={styles.panel}>
    <h3>체결 기록</h3>
    <p className={styles.caption}>KIS 모의계좌 · 전날까지 체결된 주문 · 수량과 가격은 공개하지 않습니다</p>
    {trades.length ? <ol className={styles.events}>{trades.map((t, i) => <li key={`${t.day}-${t.symbol}-${i}`}>
      <time>{t.day.slice(5).replace("-", ". ")}.</time>
      <div><strong>{t.name} {t.side === "buy" ? "매수" : "매도"}</strong><p>{t.fill === "full" ? "전량 체결" : "부분 체결"} · {t.market === "KR" ? "국내" : "미국"}</p></div>
    </li>)}</ol> : <p className={styles.caption}>아직 공개할 체결 기록이 없습니다.</p>}
  </section>;
}

function LiveResearch({ live }: { live: KisDesk }) {
  return <div className={styles.stack}>
    <section className={styles.panel}>
      <h3>전략 성적표</h3>
      <p className={styles.caption}>규칙 전략이 낸 시그널의 사후 수익률 (채택 여부와 무관)</p>
      {live.strategies.length ? <dl className={styles.report}>{live.strategies.map(s => <div key={`${s.name}-${s.version}`}>
        <dt>{s.status}</dt>
        <dd>{s.name} v{s.version} ({s.market === "KR" ? "국내" : "미국"}{s.running ? "" : ", 일시 정지"}) · 표본 {s.scored ?? 0}건
          {s.horizonDays !== null && ` · ${s.horizonDays}일 평균 ${pct(s.avgPct)}`}{s.hitPct !== null && ` · 적중 ${s.hitPct.toFixed(1)}%`}</dd>
      </div>)}</dl> : <p className={styles.caption}>운용 중인 규칙 전략의 성적표가 아직 없습니다.</p>}
    </section>
    <section className={styles.panel}>
      <h3>발행된 보고서</h3>
      <p className={styles.caption}>한국 거래일 08:30 시장 브리핑, 18:00 매매 결과와 포트폴리오 평가 · 본문은 오너만 열람</p>
      {live.reports.length ? <ul className={styles.legend}>{live.reports.map(r => <li key={`${r.kind}-${r.scheduledFor}`}>
        <span>{r.title}<small>{reportKinds[r.kind]}</small></span><strong>{kstStamp.format(new Date(r.scheduledFor))}</strong>
      </li>)}</ul> : <p className={styles.caption}>아직 발행된 보고서가 없습니다.</p>}
    </section>
  </div>;
}

export default function KisDeskDemo({ live = null, preview = false }: { live?: KisDesk | null; preview?: boolean }) {
  const [tab, select] = useState<Tab>("운용 요약");
  const [questionIndex, setQuestionIndex] = useState(0);
  const question = questions[questionIndex];
  return <section className={styles.desk} aria-label={live ? "운용 데스크 모의계좌 요약" : "운용 데스크 공개 데모"}>
    <header className={styles.header}>
      {live ? <>
        <div><p className={styles.mode}>{preview ? "오너 미리보기 · 공개 전" : "KIS 모의계좌 · 자동 운용"}{live.running ? "" : " · 자동 운용 정지 중"}</p><h2>운용 데스크</h2></div>
        <p className={styles.stamp}>{live.asOf ? <>전날 마감 기준 <time dateTime={live.asOf}>{kstStamp.format(new Date(live.asOf))} KST</time></> : "계좌 평가 대기"}</p>
      </> : <>
        <div><p className={styles.mode}>읽기 전용 데모</p><h2>운용 데스크</h2></div>
        <p className={styles.stamp}>합성 계좌 기준 <time dateTime="2026-12-03T10:24:00+09:00">2026. 12. 03. 10:24 KST</time></p>
      </>}
    </header>
    <KisMarketQuotes />
    <nav className={styles.nav} aria-label="공개 데모 화면">
      {tabs.map(label => <button key={label} type="button" aria-pressed={tab === label} onClick={() => select(label)}>{label}</button>)}
    </nav>
    {live && tab === "운용 요약" && <div className={styles.grid}>
      <section className={styles.panel}>
        <h3>누적 수익률</h3><p className={styles.amount}>{pct(live.returnPct)}</p>
        <p className={styles.gain}><span>입출금을 제외한 기간 수익률 · 금액은 공개하지 않습니다</span></p>
        <ReturnChart history={live.history} />
      </section>
      <LiveHoldings allocation={live.allocation} />
    </div>}
    {live && tab === "거래 일지" && <LiveJournal trades={live.trades} />}
    {live && tab === "AX·보고서" && <LiveResearch live={live} />}
    {!live && tab === "운용 요약" && <>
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
    {!live && tab === "거래 일지" && <Journal />}
    {!live && tab === "AX·보고서" && <div className={styles.stack}>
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
