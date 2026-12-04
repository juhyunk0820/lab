"use client";

import { useEffect, useRef, useState } from "react";
import { parseTradingPublication, TRADING_PUBLICATION_PATH, type TradingPublication } from "@/lib/trading-publication";
import styles from "./TradingDashboard.module.css";

type Report = NonNullable<TradingPublication["report"]>;
type Point = Report["series"][number];
type Fill = Report["fills"][number];

const POLL_MS = 30_000;
const PAGE_SIZE = 25;
const HORIZON_LABELS = { "short-term": "단기", "mid-long-term": "중장기" };
const ORIGIN_LABELS = { automatic: "자동", manual: "앱 수동", unknown: "미확인" };
const REASON_LABELS: Readonly<Record<string, string>> = {
  PAPER_AUTO_AI_BUY: "시장 탐색 AI의 매수 판단으로 체결됐습니다.",
  PAPER_AUTO_AI_SELL: "시장 탐색 AI의 매도 판단으로 체결됐습니다.",
  PAPER_AUTO_DEFENSIVE_EXIT: "위험 방어 조건을 충족해 매도했습니다.",
  SIGNAL_EVENT_TREND: "기업 사건과 가격 추세가 매수 기준을 충족했습니다.",
  SIGNAL_STOP_LOSS: "손실 제한 기준에 도달해 매도했습니다.",
  SIGNAL_TAKE_PROFIT: "수익 실현 기준에 도달해 매도했습니다.",
};
const STRATEGY_LABELS = {
  kr_market_ai_v1: "시장 탐색 AI",
  kr_confirmed_event_trend_v1: "기업 사건·가격 추세",
};

const displayNumber = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
const displayInstant = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function dateLabel(day: string) {
  return day.replaceAll("-", ".");
}

function amount(value: string) {
  const [whole, fraction] = value.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? `.${fraction}` : "");
}

function percent(value: string | number, { signed = true, suffix = "%" } = {}) {
  const number = Number(value);
  const sign = number < 0 ? "−" : signed && number > 0 ? "+" : "";
  return `${sign}${displayNumber.format(Math.abs(number))}${suffix}`;
}

function tone(value: string | number) {
  return Number(value) < 0 ? styles.negative : Number(value) > 0 ? styles.positive : undefined;
}

function Timestamp({ value }: { value: string }) {
  return <time dateTime={value}>{displayInstant.format(new Date(value))} KST</time>;
}

function Instrument({ symbol, name }: { symbol: string; name?: string }) {
  return name ? <span className={styles.instrument}>{name}<small>{symbol}</small></span> : symbol;
}

function HorizonSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label>운용 기간<select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">전체</option>
    <option value="short-term">단기</option>
    <option value="mid-long-term">중장기</option>
    <option value="unclassified">미분류</option>
  </select></label>;
}

function Chart({ points, drawdown = false }: { points: Point[]; drawdown?: boolean }) {
  const primary = points.map(point => Number(drawdown ? -Number(point.drawdownPercent) : point.returnPercent));
  const benchmark = drawdown ? [] : points.map(point => Number(point.benchmarkReturnPercent));
  const low = Math.min(0, ...primary, ...benchmark);
  const high = Math.max(0, ...primary, ...benchmark);
  const lower = high === low ? -1 : low;
  const upper = high === low && !drawdown ? 1 : high;
  const y = (value: number) => 12 + ((upper - value) / (upper - lower)) * 104;
  const x = (index: number) => primary.length === 1 ? 160 : 4 + index / (primary.length - 1) * 312;
  const coordinates = (values: number[]) => values.map((value, index) => `${x(index).toFixed(2)},${y(value).toFixed(2)}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  const label = drawdown ? "기간 중 일별 고점 대비 낙폭" : "계좌와 코스피의 일별 누적 수익률";

  return <figure className={styles.chart} aria-label={label}>
    <div className={styles.plot}>
      <div className={styles.yAxis} aria-hidden="true"><span>{percent(upper)}</span><span>{percent((upper + lower) / 2)}</span><span>{percent(lower)}</span></div>
      <svg viewBox="0 0 320 128" preserveAspectRatio="none" aria-hidden="true">
        <path className={styles.gridLines} d="M0 12 H320 M0 64 H320 M0 116 H320" />
        <path className={styles.zeroLine} d={`M0 ${y(0)} H320`} />
        {benchmark.length > 0 && (benchmark.length === 1
          ? <circle className={styles.indexPoint} cx={x(0)} cy={y(benchmark[0])} r="3.5" />
          : <polyline className={styles.indexLine} points={coordinates(benchmark)} />)}
        {primary.length === 1 ? <circle className={drawdown ? styles.drawdownPoint : styles.accountPoint} cx={x(0)} cy={y(primary[0])} r="3.5" /> : <>
          {drawdown && <polygon className={styles.drawdownFill} points={`4,${y(0)} ${coordinates(primary)} 316,${y(0)}`} />}
          <polyline className={drawdown ? styles.drawdownLine : styles.accountLine} points={coordinates(primary)} />
        </>}
      </svg>
    </div>
    <div className={styles.xAxis}><time dateTime={first.date}>{dateLabel(first.date)}</time>
      {last.date !== first.date && <time dateTime={last.date}>{dateLabel(last.date)}</time>}</div>
    {drawdown ? <figcaption>표시 구간 최대 {percent(-Math.max(...points.map(point => Number(point.drawdownPercent))))}</figcaption>
      : <figcaption className={styles.legend}>
        <span><i className={styles.accountKey} aria-hidden="true" />계좌 {percent(last.returnPercent)}</span>
        <span><i className={styles.indexKey} aria-hidden="true" />코스피 가격지수 {percent(last.benchmarkReturnPercent)}</span>
      </figcaption>}
  </figure>;
}

function TradeReason({ fill }: { fill: Fill }) {
  const strategy = fill.strategyId ? STRATEGY_LABELS[fill.strategyId] : null;
  const reason = fill.reasonCode ? REASON_LABELS[fill.reasonCode] : null;
  return strategy && reason ? <details><summary>{strategy}</summary><p>{reason}</p></details> : strategy || "—";
}

export function TradingDashboard({ initial, refresh, previewEndpoint }: {
  initial: TradingPublication | null; refresh: boolean; previewEndpoint?: string;
}) {
  const [current, setCurrent] = useState(initial);
  const active = useRef(initial);
  const [period, setPeriod] = useState("all");
  const [holdingHorizon, setHoldingHorizon] = useState("");
  const [tradeHorizon, setTradeHorizon] = useState("");
  const [symbol, setSymbol] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    active.current = initial;
    setCurrent(initial);
    if (!refresh) return;

    let inFlight: AbortController | null = null;
    let flash: number | undefined;
    function replace(next: TradingPublication | null) {
      const previous = active.current;
      if ((!previous && !next) || (previous && next && previous.revision === next.revision
          && previous.portfolioId === next.portfolioId && previous.status === next.status)) return;
      active.current = next;
      setCurrent(next);
      window.clearTimeout(flash);
      if (next?.status === "verified") {
        setUpdated(true);
        flash = window.setTimeout(() => setUpdated(false), 1800);
      } else {
        setUpdated(false);
      }
    }

    async function check() {
      if (inFlight || document.visibilityState === "hidden") return;
      const request = new AbortController();
      inFlight = request;
      const known = active.current;
      const query = known?.status === "verified" ? `?revision=${known.revision}&portfolio=${known.portfolioId}` : "";
      const timeout = window.setTimeout(() => {
        if (!request.signal.aborted) {
          replace(null);
          request.abort();
        }
      }, 10_000);
      try {
        const response = await fetch(previewEndpoint ?? TRADING_PUBLICATION_PATH + query, {
          cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json" }, signal: request.signal,
        });
        if (request.signal.aborted || response.status === 204) return;
        if (!response.ok) {
          replace(null);
          return;
        }
        const text = await response.text();
        if (!request.signal.aborted) replace(text === "null" ? null : parseTradingPublication(text));
      } catch {
        if (!request.signal.aborted) replace(null);
      } finally {
        window.clearTimeout(timeout);
        inFlight = null;
      }
    }

    void check();
    const interval = window.setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      inFlight?.abort();
      window.clearTimeout(flash);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
    };
  }, [initial, refresh, previewEndpoint]);

  const report = current?.status === "verified" ? current.report : null;
  const chartPoints = period === "all" ? report?.series : report?.series.slice(-Number(period));
  const statusText = current?.status === "revoked" ? "성과 공개가 중단됐습니다." : "검증이 끝난 성과를 기다리고 있습니다.";
  const matchesHorizon = (horizon: string | null, filter: string) => !filter || (horizon ?? "unclassified") === filter;

  return <section className={styles.dashboard} aria-labelledby="trading-title">
    <header className={styles.heading}>
      <div><span className={styles.environment}>KIS 모의 운용</span><h2 id="trading-title">모의 계좌 성과</h2></div>
      {report && <p className={updated ? styles.updated : undefined}>성과 기준일 <time dateTime={report.throughDate}>{dateLabel(report.throughDate)}</time></p>}
      <span className="sr-only" role="status">{updated ? "검증 성과를 갱신했습니다." : report ? "" : statusText}</span>
    </header>
    {report && chartPoints && current?.status === "verified" ? <>
      <nav className={styles.nav} aria-label="모의 계좌 성과 탐색">
        <a href="#trading-performance">성과</a><a href="#trading-holdings">보유 종목</a>
        <a href="#trading-trades">체결과 판단</a><a href="#trading-method">계산 기준</a>
      </nav>
      <dl className={styles.timestamps}>
        <div><dt>검증 기간</dt><dd>{dateLabel(report.fromDate)} ~ {dateLabel(report.throughDate)}</dd></div>
        <div><dt>계산 시각</dt><dd><Timestamp value={current.calculatedAt} /></dd></div>
        <div><dt>게시 시각</dt><dd><Timestamp value={current.publishedAt} /></dd></div>
        <div><dt>발행 일정</dt><dd>국내 거래일 18:00 KST</dd></div>
      </dl>
      <div className={styles.overview} id="trading-performance">
        <dl className={styles.metrics}>
          <div className={`${styles.metric} ${styles.returnMetric}`}><dt>비용 차감 수익률</dt>
            <dd><strong className={tone(report.metrics.returnPercent)}>{percent(report.metrics.returnPercent)}</strong>
              <span>코스피 대비 <span className={tone(report.metrics.excessReturnPercent)}>{percent(report.metrics.excessReturnPercent, { suffix: "%p" })}</span></span></dd></div>
          <div className={styles.metric}><dt>일별 최대 낙폭</dt><dd><strong className={tone(-Number(report.metrics.maxDrawdownPercent))}>{percent(-Number(report.metrics.maxDrawdownPercent))}</strong><span>일별 순자산 고점 대비</span></dd></div>
          <div className={styles.metric}><dt>기초 모의 투자금</dt><dd><strong>{amount(report.metrics.openingEquity)}<small>원</small></strong><span>기초 현금 {amount(report.metrics.openingCash)}원 포함</span></dd></div>
          <div className={styles.metric}><dt>기준일 순자산</dt><dd><strong>{amount(report.metrics.equity)}<small>원</small></strong><span>현금 {amount(report.metrics.cash)}원 포함</span></dd></div>
        </dl>
        <section className={styles.card} aria-labelledby="trading-return-title">
          <div className={styles.cardHeading}><h3 id="trading-return-title">누적 성과</h3>
            <label>표시 기간<select value={period} onChange={event => setPeriod(event.target.value)}>
              <option value="all">전체</option><option value="90">최근 90거래일</option><option value="30">최근 30거래일</option>
            </select></label>
          </div>
          <Chart points={chartPoints} />
        </section>
      </div>
      <div className={styles.secondary}>
        <section className={styles.card} id="trading-holdings" aria-labelledby="trading-holdings-title">
          <div className={styles.cardHeading}><h3 id="trading-holdings-title">보유 종목</h3>
            <HorizonSelect value={holdingHorizon} onChange={setHoldingHorizon} />
          </div>
          {report.holdings.some(item => matchesHorizon(item.horizon, holdingHorizon)) ?
            <div className={styles.tableScroll} tabIndex={0} role="region" aria-labelledby="trading-holdings-title"><table>
              <thead><tr><th scope="col">종목</th><th scope="col">운용 기간</th><th scope="col">수량</th><th scope="col">매입원가</th><th scope="col">평가액</th><th scope="col">비중</th></tr></thead>
              <tbody>{report.holdings.filter(item => matchesHorizon(item.horizon, holdingHorizon)).map(item => <tr key={item.symbol}>
                <th scope="row"><Instrument symbol={item.symbol} name={report.names[item.symbol]} /></th>
                <td>{item.horizon ? HORIZON_LABELS[item.horizon] : "미분류"}</td><td>{amount(item.quantity)}주</td>
                <td>{item.acquisitionCost === null ? "—" : `${amount(item.acquisitionCost)}원`}</td><td>{amount(item.marketValue)}원</td>
                <td>{item.weightPercent === null ? "—" : percent(item.weightPercent, { signed: false })}</td>
              </tr>)}</tbody>
            </table></div> : <p className={styles.empty}>{report.holdings.length ? "선택한 운용 기간에 해당하는 보유 종목이 없습니다." : "기준일에 보유한 종목이 없습니다."}</p>}
        </section>
        <section className={styles.card} aria-labelledby="trading-drawdown-title">
          <div className={styles.cardHeading}><h3 id="trading-drawdown-title">고점 대비 낙폭</h3></div>
          <Chart points={chartPoints} drawdown />
        </section>
      </div>
      <section className={styles.card} id="trading-trades" aria-labelledby="trading-trades-title">
        <div className={styles.cardHeading}><h3 id="trading-trades-title">체결과 판단</h3>
          <p>대조한 체결 {amount(String(report.metrics.fillCount))}건 · 체결 발생 주문 {amount(String(report.metrics.filledOrderCount))}건</p>
        </div>
        {report.activityStatus === "complete_zero_fills" ? <p className={styles.empty}>검증 기간에 체결된 거래가 없습니다.</p> : <>
          {report.detailCoverage.fillCount < report.detailCoverage.totalFillCount && <p className={styles.detailLimit}>
            최근 체결 {amount(String(report.detailCoverage.fillCount))}건의 상세를 표시합니다.
          </p>}
          <div className={styles.filters}>
            <label>종목<input type="search" maxLength={50} placeholder="종목명 또는 코드" value={symbol}
              onChange={event => { setSymbol(event.target.value); setVisible(PAGE_SIZE); }} /></label>
            <HorizonSelect value={tradeHorizon} onChange={value => { setTradeHorizon(value); setVisible(PAGE_SIZE); }} />
            <label>시작일<input type="date" value={startDate} max={endDate || report.throughDate}
              onChange={event => { setStartDate(event.target.value); setVisible(PAGE_SIZE); }} /></label>
            <label>종료일<input type="date" value={endDate} min={startDate || report.fromDate} max={report.throughDate}
              onChange={event => { setEndDate(event.target.value); setVisible(PAGE_SIZE); }} /></label>
          </div>
          <TradeTable names={report.names} fills={report.fills.filter(item =>
            (item.symbol.includes(symbol.trim()) || report.names[item.symbol]?.includes(symbol.trim())) && matchesHorizon(item.horizon, tradeHorizon)
            && (!startDate || startDate <= item.date) && (!endDate || item.date <= endDate)).reverse()}
            visible={visible} showMore={() => setVisible(value => value + PAGE_SIZE)} />
          <TradeGroups groups={report.groups} />
        </>}
      </section>
      <section className={`${styles.card} ${styles.method}`} id="trading-method" aria-labelledby="trading-method-title">
        <h3 id="trading-method-title">계산과 공개 기준</h3>
        <p>기초 현금과 보유, 개별 체결·비용, 종가를 대조해 모의 계좌 전체 순자산을 계산합니다. 입출금 전후 평가 자료가 빠진 구간은 게시를 보류합니다.</p>
        <p>코스피 비교는 같은 검증 기간의 가격지수 등락률입니다. 거래일 18시에는 그 시각까지 준비한 검증 결과만 게시합니다.</p>
      </section>
    </> : <div className={`${styles.card} ${styles.pending}`}>
      <h3>{statusText}</h3>
      {!current || current.status === "awaiting" ? <p>체결과 비용 대조가 끝난 결과를 국내 거래일 18:00 KST에 게시합니다.</p> : null}
    </div>}
  </section>;
}

function TradeGroups({ groups }: { groups: Report["groups"] }) {
  return <details className={styles.groups}>
    <summary>전략·운용 기간별 체결 집계</summary>
    <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="전략·운용 기간별 체결 집계"><table>
      <thead><tr><th scope="col">운용</th><th scope="col">전략</th><th scope="col">기간</th><th scope="col">체결</th><th scope="col">체결 순현금흐름</th></tr></thead>
      <tbody>{groups.map(group => <tr key={[group.origin, group.strategyId, group.horizon].join(":")}>
        <th scope="row">{ORIGIN_LABELS[group.origin]}</th><td>{group.strategyId ? STRATEGY_LABELS[group.strategyId] : "—"}</td>
        <td>{group.horizon ? HORIZON_LABELS[group.horizon] : "미분류"}</td><td>{amount(String(group.fillCount))}건</td>
        <td>{amount(group.netTradedCashFlow)}원</td>
      </tr>)}</tbody>
    </table></div>
  </details>;
}

function TradeTable({ fills, names, visible, showMore }: { fills: Fill[]; names: Report["names"]; visible: number; showMore: () => void }) {
  if (!fills.length) return <p className={styles.empty}>이 조건에 맞는 공개 체결이 없습니다.</p>;
  return <>
    <div className={styles.tableScroll} tabIndex={0} role="region" aria-labelledby="trading-trades-title"><table>
      <thead><tr><th scope="col">체결 시각</th><th scope="col">종목</th><th scope="col">방향</th><th scope="col">수량</th>
        <th scope="col">체결 금액</th><th scope="col">비용</th><th scope="col">운용</th><th scope="col">판단 근거</th></tr></thead>
      <tbody>{fills.slice(0, visible).map(fill => <tr key={fill.id}>
        <td><Timestamp value={fill.executedAt} /></td><th scope="row"><Instrument symbol={fill.symbol} name={names[fill.symbol]} /></th>
        <td className={fill.side === "buy" ? styles.positive : styles.negative}>{fill.side === "buy" ? "매수" : "매도"}</td>
        <td>{amount(fill.quantity)}주</td><td>{amount(fill.amount)}원</td><td title={`수수료 ${amount(fill.fee)}원, 세금 ${amount(fill.tax)}원`}>{amount(fill.costs)}원</td>
        <td>{ORIGIN_LABELS[fill.origin]}{fill.horizon && <> · {HORIZON_LABELS[fill.horizon]}</>}</td><td><TradeReason fill={fill} /></td>
      </tr>)}</tbody>
    </table></div>
    {visible < fills.length && <button type="button" className={styles.more} onClick={showMore}>체결 더 보기 <span>({visible}/{fills.length})</span></button>}
  </>;
}
