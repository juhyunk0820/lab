import type { TradingSnapshot } from "./trading-snapshot";

export const PERSONAL_TRADING_SLUG = "personal-trading";

export const TRADING_DASHBOARD_CSS = `
.trading-dashboard{--trading-up:#246456;--trading-down:#9b3940;display:grid;gap:14px;margin:8px 0 26px}
[data-theme=dark] .trading-dashboard{--trading-up:#9ed4bd;--trading-down:#ffafb3}
.trading-toolbar,.trading-heading,.trading-nav{display:flex;align-items:baseline;flex-wrap:wrap;gap:8px 16px}
.trading-toolbar,.trading-heading{justify-content:space-between}
.trading-toolbar p,.trading-card p,.trading-card small{color:var(--muted)}
.trading-nav{padding:9px 14px;border:1px solid var(--edge);border-radius:8px;background:var(--panel,var(--paper))}
.trading-nav a{text-decoration:underline;text-underline-offset:4px}
.trading-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:14px}
.trading-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0}
.trading-card{min-width:0;padding:14px 16px;border:1px solid var(--edge);border-radius:12px;background:var(--paper);box-shadow:0 5px 16px #0c121609;scroll-margin-top:85px}
.trading-card h3{font-size:17px;line-height:1.35}
.trading-card dt,.trading-card small,.trading-card p{font-size:13px}
.trading-card dd{margin:5px 0;font-size:clamp(20px,3vw,33px);font-weight:700;line-height:1.25}
.trading-card dd small{display:block;margin-top:6px;font-weight:400}
.trading-dashboard :is(dd,td,.trading-axis){font-variant-numeric:tabular-nums}
.trading-positive{color:var(--trading-up)}
.trading-negative{color:var(--trading-down)}
.trading-lower{grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)}
.trading-chart{display:block;width:100%;height:135px;margin-top:12px}
.trading-axis{display:flex;justify-content:space-between;gap:8px;color:var(--muted);font-size:11px;margin-top:4px}
.trading-data{width:100%;border-collapse:collapse;margin-top:10px;text-align:left;font-size:13px}
.trading-data :is(th,td){padding:7px 5px;border-bottom:1px solid var(--edge);overflow-wrap:anywhere}
.trading-data :is(th,td):last-child{text-align:right}
.trading-data th{color:var(--muted);font-weight:600}
.trading-card .trading-empty{display:grid;min-height:135px;place-items:center;text-align:center}
.trading-footer{display:grid;gap:4px 20px;grid-template-columns:repeat(3,minmax(0,1fr))}
@media(max-width:680px){.trading-grid,.trading-footer{grid-template-columns:minmax(0,1fr)}}
`;

const points = [0, 0.45, 0.27, 1.31, 0.86, 2.61, 3.3, 1.54, -0.21, 1.15, 2.01, 1.75, 3.88, 4.5, 5.8];
const drawdowns = points.map((point, i) => ((100 + point) / (100 + Math.max(...points.slice(0, i + 1))) - 1) * 100);
const sampleTrades = [
  ["11.13", "T-020", "수익", "+2.4%", "positive"],
  ["11.12", "T-019", "손실", "−1.1%", "negative"],
  ["11.10", "T-018", "수익", "+0.7%", "positive"],
  ["11.09", "T-017", "손실", "−0.6%", "negative"],
];

function chart(values: number[], drawdown: boolean, start: string, end: string) {
  const low = Math.min(-1, ...values);
  const high = Math.max(drawdown ? 0.3 : 1, ...values);
  const y = (value: number) => (8 + (high - value) / (high - low) * 112).toFixed(2);
  const line = values.map((value, i) => `${(i * 320 / Math.max(1, values.length - 1)).toFixed(2)},${y(value)}`).join(" ");
  const sign = drawdown || values[values.length - 1] < 0 ? "negative" : "positive";
  return `<svg class="trading-chart trading-${sign}" viewBox="0 0 320 126" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 8H320 M0 64H320 M0 120H320" stroke="currentColor" opacity=".16"/>
    <path d="M0 ${y(0)}H320" stroke="currentColor" opacity=".45"/>
    ${values.length > 1 ? `<polygon points="0,${y(0)} ${line} 320,${y(0)}" fill="currentColor" opacity=".11"/>
    <polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/>`
      : `<circle cx="160" cy="${y(values[0])}" r="3" fill="currentColor"/>`}
  </svg><div class="trading-axis"><span>${start}</span><span>${end} KST</span></div>`;
}

function percent(value: number) {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(2)}%`;
}

const kst = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul",
});

/** Synthetic values live only in the authenticated draft preview. */
export function renderTradingDashboard({ preview = false, snapshot = null, stale = false }:
  { preview?: boolean; snapshot?: TradingSnapshot | null; stale?: boolean } = {}) {
  const example = preview && !snapshot;
  const actual = snapshot?.metrics;
  const series = snapshot?.series;
  const metrics = example ? [
    ["비용 차감 누적 성과", "+5.8%", "비교용 자금 기준", "positive"],
    ["일말 최대 낙폭", "−3.4%", "고점 대비", "negative"],
    ["종료 거래 승률", "55.0%", "11승 · 9패", ""],
    ["대조 완료 거래", "20건", "종료 거래 기준", ""],
  ] : [
    ["비용 차감 누적 성과", actual ? percent(actual.returnPercent) : "—", "비교용 자금 기준", actual && actual.returnPercent < 0 ? "negative" : "positive"],
    ["일말 최대 낙폭", actual ? percent(-actual.maxDrawdownPercent) : "—", "고점 대비", "negative"],
    ["종료 거래 승률", "—", "공개 집계 대기", ""],
    ["대조한 체결 수", actual ? `${actual.fillCount.toLocaleString("ko-KR")}건` : "—", "개별 체결 기준", ""],
  ];
  const status = snapshot
    ? `${preview ? "오너 미리보기 · " : ""}${snapshot.fromDate}–${snapshot.throughDate} KST · 산출 ${kst.format(Date.parse(snapshot.calculatedAt))} KST${stale ? " · 새 집계 대기" : ""}`
    : example ? "오너 미리보기 · 가상 데이터 · 10.19–11.13 KST" : "성과 자료 검증 중";
  const start = series?.[0].date ?? "10.19";
  const end = series?.[series.length - 1].date ?? "11.13";
  const performanceChart = example ? chart(points, false, start, end) + "<p>가상 기간 종료 성과 +5.8%</p>"
    : series ? chart(series.map(point => point.returnPercent), false, start, end) + "<p>전략의 일별 종가 기준 성과</p>"
    : '<p class="trading-empty">일별 성과를 받으면 차트를 표시합니다.</p>';
  const drawdownChart = example ? chart(drawdowns, true, start, end) + "<p>가상 기간 최대 낙폭 −3.4%</p>"
    : series ? chart(series.map(point => -point.drawdownPercent), true, start, end) + "<p>일별 평가액의 고점 대비 낙폭</p>"
    : '<p class="trading-empty">일별 낙폭을 받으면 차트를 표시합니다.</p>';
  return `<section class="trading-dashboard" aria-labelledby="trading-title">
    <div class="trading-toolbar"><h2 id="trading-title">Personal Trading 성과 대시보드</h2>
      <p>${status} · KIS 모의 자동</p></div>
    <nav class="trading-nav" aria-label="성과 대시보드 탐색">
      <a href="#trading-performance">성과</a><a href="#trading-trades">거래 내역</a><a href="#trading-drawdown">최대 낙폭</a><a href="#trading-method">계산 기준</a>
    </nav>
    <div class="trading-grid">
      <dl class="trading-metrics">${metrics.map(([label, value, hint, tone]) => `<div class="trading-card">
        <dt>${label}</dt><dd${tone && value !== "—" ? ` class="trading-${tone}"` : ""}>${value}<small>${hint}</small></dd>
      </div>`).join("")}</dl>
      <section class="trading-card" id="trading-performance"><h3>누적 성과</h3><p>비교용 자금 대비 일별 평가액 변화</p>
        ${performanceChart}</section>
    </div>
    <div class="trading-grid trading-lower">
      <section class="trading-card" id="trading-trades"><h3>최근 종료 거래</h3>
        ${example ? `<table class="trading-data" aria-label="가상 종료 거래"><thead><tr><th scope="col">종료일</th><th scope="col">거래 ID</th><th scope="col">결과</th><th scope="col">순수익률</th></tr></thead>
        <tbody>${sampleTrades.map(([date, id, result, value, tone]) => `<tr><td>${date}</td><td>${id}</td><td class="trading-${tone}">${result}</td><td class="trading-${tone}">${value}</td></tr>`).join("")}</tbody></table>`
          : '<p class="trading-empty">대조 완료 후 공개할 거래가 여기에 표시됩니다.</p>'}
      </section>
      <section class="trading-card" id="trading-drawdown"><h3>고점 대비 낙폭</h3><p>일별 평가액의 고점 대비 하락률</p>
        ${drawdownChart}</section>
    </div>
    <section class="trading-card trading-footer" id="trading-method">
      <h3>계산과 공개 기준</h3><p>마감 뒤 체결과 비용을 대사합니다.</p><p>승인된 모의 자동운용 집계를 표시합니다.</p>
    </section>
  </section>`;
}
