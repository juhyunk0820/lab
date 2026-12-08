import type { KisShowcase, ShowcaseSignal } from "./kis-showcase";

// 예시 화면: shown, and labelled as an example, while the trading server's live summary is not reachable (local runs,
// CI, a restart). Shapes follow kis-ai-trading src/lab-desk.ts showcaseSummary; the numbers are made up.
const kinds = [
  ["breakout20", "20일 신고가 돌파", "buy"], ["high52", "52주 신고가", "buy"], ["golden_cross", "골든크로스 (20·60일)", "buy"],
  ["volume_surge", "거래량 급증 상승", "buy"], ["rsi_rebound", "RSI 과매도 반등", "buy"], ["breakdown20", "20일 신저가 이탈", "sell"],
  ["dead_cross", "데드크로스 (20·60일)", "sell"], ["rsi_overbought", "RSI 과열 해소", "sell"],
] as const;
const label = (kind: string) => kinds.find(k => k[0] === kind)![1];
const sideOf = (kind: string) => kinds.find(k => k[0] === kind)![2];
const counts = (n: number[]) => kinds.map(([kind, l, side], i) => ({ kind, label: l, side, n: n[i] }));

function sig(symbol: string, name: string, kind: string, close: number, checks: [string, string, number, string, number][]): ShowcaseSignal {
  return { symbol, name, kind, label: label(kind), side: sideOf(kind), close,
    checks: checks.map(([l, op, value, refLabel, ref]) => ({ label: l, op, value, refLabel, ref })) };
}

function curve(seed: number, drift: number, holdDrift: number) {
  const out: { day: string; s: number; h: number }[] = [];
  let s = 100, h = 100;
  for (let i = 0; i < 80; i++) {
    const d = new Date(Date.UTC(2023, 11, 4) + i * 13.3 * 86_400_000).toISOString().slice(0, 10);
    s *= 1 + drift + 0.004 * Math.sin(i / 3 + seed);
    h *= 1 + holdDrift + 0.012 * Math.sin(i / 5 + seed * 2);
    out.push({ day: d, s: Math.round(s * 100) / 100, h: Math.round(h * 100) / 100 });
  }
  return out;
}

export const KIS_SHOWCASE_EXAMPLE: KisShowcase = {
  signals: [
    { market: "KR", day: "2026-12-04", counts: counts([14, 3, 6, 4, 2, 9, 3, 5]), items: [
      sig("005930", "삼성전자", "breakout20", 71_400, [["종가", ">", 71_400, "직전 20일 최고가", 70_900], ["거래량", "≥", 18_220_000, "직전 20일 평균", 14_510_000]]),
      sig("000660", "SK하이닉스", "breakout20", 198_500, [["종가", ">", 198_500, "직전 20일 최고가", 195_000], ["거래량", "≥", 4_120_000, "직전 20일 평균", 3_380_000]]),
      sig("012450", "한화에어로스페이스", "high52", 412_000, [["종가", ">", 412_000, "직전 250일 최고가", 405_500], ["거래량", "≥", 612_000, "직전 20일 평균", 540_000]]),
      sig("035420", "NAVER", "golden_cross", 214_000, [["20일 이동평균", "↗", 208_350, "60일 이동평균", 207_910], ["전날 20일 이동평균", "<", 207_600, "전날 60일 이동평균", 207_880]]),
      sig("042700", "한미반도체", "volume_surge", 98_700, [["거래량 배수(20일)", "≥", 3.42, "기준", 3], ["종가", ">", 98_700, "전날 종가", 94_100]]),
      sig("068270", "셀트리온", "rsi_rebound", 172_300, [["RSI(14)", "≥", 31.8, "과매도선", 30], ["전날 RSI(14)", "<", 28.4, "과매도선", 30]]),
      sig("051910", "LG화학", "breakdown20", 251_500, [["종가", "<", 251_500, "직전 20일 최저가", 254_000], ["거래량", "≥", 402_000, "직전 20일 평균", 318_000]]),
      sig("096770", "SK이노베이션", "dead_cross", 104_800, [["20일 이동평균", "↘", 107_120, "60일 이동평균", 107_300], ["전날 20일 이동평균", ">", 107_420, "전날 60일 이동평균", 107_350]]),
      sig("010130", "고려아연", "rsi_overbought", 812_000, [["RSI(14)", "≤", 68.9, "과열선", 70], ["전날 RSI(14)", ">", 73.2, "과열선", 70]]),
    ] },
    { market: "US", day: "2026-12-03", counts: counts([21, 7, 5, 3, 1, 6, 2, 4]), items: [
      sig("NVDA", "NVIDIA", "breakout20", 182.4, [["종가", ">", 182.4, "직전 20일 최고가", 180.95], ["거래량", "≥", 241_000_000, "직전 20일 평균", 198_000_000]]),
      sig("AVGO", "Broadcom", "high52", 401.2, [["종가", ">", 401.2, "직전 250일 최고가", 396.5], ["거래량", "≥", 31_000_000, "직전 20일 평균", 27_400_000]]),
      sig("AMZN", "Amazon.com", "golden_cross", 231.7, [["20일 이동평균", "↗", 226.84, "60일 이동평균", 226.3], ["전날 20일 이동평균", "<", 226.1, "전날 60일 이동평균", 226.25]]),
      sig("PLTR", "Palantir", "volume_surge", 188.3, [["거래량 배수(20일)", "≥", 3.1, "기준", 3], ["종가", ">", 188.3, "전날 종가", 179.6]]),
      sig("NKE", "Nike", "breakdown20", 61.2, [["종가", "<", 61.2, "직전 20일 최저가", 62.05], ["거래량", "≥", 18_400_000, "직전 20일 평균", 13_900_000]]),
      sig("TSLA", "Tesla", "rsi_overbought", 418.9, [["RSI(14)", "≤", 69.1, "과열선", 70], ["전날 RSI(14)", ">", 72.6, "과열선", 70]]),
    ] },
  ],
  scorecards: [
    { market: "KR", from: "2025-12-04", to: "2026-12-04",
      note: "신호일 종가에서 1·5·20거래일 뒤 종가까지의 수익입니다(수수료 제외). 매도 신호는 내린 것을 적중으로 셉니다. 지수는 국내 코스피·코스닥, 미국 S&P 500.",
      kinds: [
        { kind: "breakout20", label: label("breakout20"), side: "buy", about: "", count: 1840, symbols: 612, n5: 1790, avg: [0.21, 0.74, 1.62], hit5: 53.4, excess5: 0.41, verdict: "5일 뒤 지수보다 평균 +0.41%p 앞섰고 오른 비율 53%입니다. 전략으로 만들어 볼 만합니다." },
        { kind: "high52", label: label("high52"), side: "buy", about: "", count: 520, symbols: 301, n5: 506, avg: [0.18, 0.92, 2.05], hit5: 54.9, excess5: 0.58, verdict: "5일 뒤 지수보다 평균 +0.58%p 앞섰고 오른 비율 55%입니다. 전략으로 만들어 볼 만합니다." },
        { kind: "golden_cross", label: label("golden_cross"), side: "buy", about: "", count: 410, symbols: 355, n5: 398, avg: [0.05, 0.22, 0.61], hit5: 50.8, excess5: 0.04, verdict: "5일 뒤 성과가 지수와 비슷했습니다(+0.04%p). 다른 조건과 묶어야 의미가 생깁니다." },
        { kind: "volume_surge", label: label("volume_surge"), side: "buy", about: "", count: 760, symbols: 498, n5: 741, avg: [0.33, -0.41, -0.95], hit5: 46.2, excess5: -0.62, verdict: "5일 뒤 지수보다 평균 -0.62%p 뒤처졌습니다. 이 신호만 보고 사는 것은 피하세요." },
        { kind: "rsi_rebound", label: label("rsi_rebound"), side: "buy", about: "", count: 290, symbols: 240, n5: 284, avg: [0.44, 0.88, 1.12], hit5: 55.6, excess5: 0.51, verdict: "5일 뒤 지수보다 평균 +0.51%p 앞섰고 오른 비율 56%입니다. 전략으로 만들어 볼 만합니다." },
        { kind: "breakdown20", label: label("breakdown20"), side: "sell", about: "", count: 1610, symbols: 590, n5: 1572, avg: [-0.12, -0.35, -0.48], hit5: 52.1, excess5: 0.33, verdict: "신호 뒤 5일 동안 지수보다 평균 +0.33%p 더 약했습니다. 보유 종목에 뜨면 줄일 근거가 됩니다." },
        { kind: "dead_cross", label: label("dead_cross"), side: "sell", about: "", count: 402, symbols: 350, n5: 391, avg: [0.02, 0.11, 0.3], hit5: 48.9, excess5: -0.08, verdict: "신호 뒤 성과가 지수와 비슷했습니다(-0.08%p). 매도 근거로는 약합니다." },
        { kind: "rsi_overbought", label: label("rsi_overbought"), side: "sell", about: "", count: 455, symbols: 330, n5: 447, avg: [0.08, 0.35, 0.72], hit5: 45.7, excess5: -0.44, verdict: "신호 뒤 오히려 지수보다 강했습니다(-0.44%p). 이 신호로 파는 것은 손해였습니다." },
      ] },
  ],
  recommended: [
    { market: "KR", combos: 40, lastRun: "2026-12-06",
      note: "매주 한 번 장이 닫힌 시간에 신호 5종 × 추세 조건 2종 × 청산 규칙 4종을 종목 묶음에서 시험합니다. 학습·검증 두 구간 모두 수익, 거래 30회 이상, 낙폭 대비 수익이 단순 보유보다 높을 때만 추천하고, 추천 뒤 성과가 나빠지면 자동으로 내립니다. 추천 전략은 스스로 주문하지 않습니다.",
      baskets: [{ label: "코스피 대형 50", symbols: 50, tested: 40, passed: 3 }, { label: "코스닥 대형 30", symbols: 30, tested: 40, passed: 1 }],
      waiting: [],
      active: [
        { name: "[추천] 52주 신고가 · 60일선 위 · 20일선 이탈 시 매도 · 손절 8%", basket: "코스피 대형 50", entry: "52주 신고가", filter: "60일선 위", exit: "20일선 이탈 시 매도 · 손절 8%", promotedAt: "2026-11-15",
          test: { from: "2023-12-04", split: "2025-07-21", to: "2026-12-04", symbols: 50, trades: 214,
            train: { returnPct: 18.4, maxDrawdownPct: -7.9, trades: 131, winRatePct: 47.3 }, validate: { returnPct: 11.2, maxDrawdownPct: -5.1, trades: 83, winRatePct: 49.4 },
            holdTrain: { returnPct: 21.6, maxDrawdownPct: -18.2, trades: 0, winRatePct: null }, holdValidate: { returnPct: 6.3, maxDrawdownPct: -14.7, trades: 0, winRatePct: null },
            ratio: { strategy: 2.2, hold: 0.43 },
            checks: [{ label: "거래 수", pass: true, detail: "전체 214회 · 검증 83회 (30회·10회 이상)" }, { label: "학습 구간", pass: true, detail: "학습 18.4%" },
              { label: "검증 구간", pass: true, detail: "검증 11.2%" }, { label: "단순 보유 대비", pass: true, detail: "낙폭 대비 수익 2.2 vs 보유 0.43 (검증 수익 11.2% · 보유 6.3%)" }],
            curve: curve(1, 0.0021, 0.0019) },
          since: { since: "2026-11-15", trades: 6, winRatePct: 50, returnPct: 1.8, holdPct: 0.9 } },
        { name: "[추천] RSI 과매도 반등 · 5일 보유 · 손절 7%", basket: "코스피 대형 50", entry: "RSI 과매도 반등", filter: "", exit: "5일 보유 · 손절 7%", promotedAt: "2026-11-29",
          test: { from: "2023-12-04", split: "2025-07-21", to: "2026-12-04", symbols: 50, trades: 188,
            train: { returnPct: 9.6, maxDrawdownPct: -4.2, trades: 112, winRatePct: 58.9 }, validate: { returnPct: 6.9, maxDrawdownPct: -3.1, trades: 76, winRatePct: 60.5 },
            holdTrain: { returnPct: 21.6, maxDrawdownPct: -18.2, trades: 0, winRatePct: null }, holdValidate: { returnPct: 6.3, maxDrawdownPct: -14.7, trades: 0, winRatePct: null },
            ratio: { strategy: 1.38, hold: 0.43 },
            checks: [{ label: "거래 수", pass: true, detail: "전체 188회 · 검증 76회 (30회·10회 이상)" }, { label: "학습 구간", pass: true, detail: "학습 9.6%" },
              { label: "검증 구간", pass: true, detail: "검증 6.9%" }, { label: "단순 보유 대비", pass: true, detail: "낙폭 대비 수익 1.38 vs 보유 0.43 (검증 수익 6.9% · 보유 6.3%)" }],
            curve: curve(2, 0.0012, 0.0019) },
          since: { since: "2026-11-29", trades: 2, winRatePct: 50, returnPct: 0.4, holdPct: 0.6 } },
      ],
      demoted: [
        { name: "[추천] 거래량 급증 상승 · 손절 5% · 익절 10% · 최대 10일", basket: "코스닥 대형 30", entry: "거래량 급증 상승", filter: "", exit: "손절 5% · 익절 10% · 최대 10일",
          demotedAt: "2026-11-22", reason: "검증 기준을 2주 연속 통과하지 못했습니다." },
      ] },
  ],
};
