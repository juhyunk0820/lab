"use client";

import { useState } from "react";
import { signalCheckShown, type KisShowcase, type Market, type Side } from "@/lib/kis-showcase";
import styles from "./Trading.module.css";

const marketLabels: Record<Market, string> = { KR: "국내", US: "미국" };
const sideLabels: Record<Side, string> = { buy: "매수 신호", sell: "매도 신호" };
type Filter = "all" | Side;

export function formatNumber(value: number | null, market: Market) {
  if (value === null) return "-";
  return new Intl.NumberFormat("ko-KR", { maximumFractionDigits: market === "US" || Math.abs(value) < 100 ? 2 : 0 }).format(value);
}
const dayLabel = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;

export function SignalBoard({ signals }: { signals: KisShowcase["signals"] }) {
  const markets = signals.filter(m => m.day !== null || m.items.length > 0);
  const [market, setMarket] = useState<Market>(markets[0]?.market ?? "KR");
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState(false);
  const current = markets.find(m => m.market === market) ?? markets[0];
  if (!current) return <p className={styles.empty}>아직 계산한 신호가 없습니다. 일봉이 60거래일 넘게 쌓인 종목부터 계산합니다.</p>;
  const total = current.counts.reduce((sum, c) => sum + c.n, 0);
  const bySide = (side: Side) => current.counts.filter(c => c.side === side).reduce((sum, c) => sum + c.n, 0);
  const items = current.items.filter(i => filter === "all" || i.side === filter);
  const filters: { key: Filter; label: string; n: number }[] = [
    { key: "all", label: "전체", n: total }, { key: "buy", label: "매수 신호", n: bySide("buy") }, { key: "sell", label: "매도 신호", n: bySide("sell") },
  ];

  return <div className={styles.board}>
    <div className={styles.controls}>
      {markets.length > 1 && <div className={styles.segment} role="group" aria-label="시장">
        {markets.map(m => <button key={m.market} type="button" aria-pressed={m.market === current.market}
          onClick={() => { setMarket(m.market); setFilter("all"); setExpanded(false); }}>{marketLabels[m.market]}</button>)}
      </div>}
      <div className={styles.chips} role="group" aria-label="신호 방향">
        {filters.map(f => <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setExpanded(false); }}>
          {f.label}<span>{f.n}</span></button>)}
      </div>
    </div>
    <p className={styles.boardMeta}>{current.day ? `${dayLabel(current.day)} 장 마감 기준으로 ${marketLabels[current.market]} 종목 ${total}건이 신호 조건을 채웠습니다. 시가총액이 큰 종목부터 ${current.items.length}건을 보여 드립니다.` : "아직 계산한 신호가 없습니다."}</p>
    <ul className={styles.kindStrip} aria-label="신호 종류별 개수">
      {current.counts.map(c => <li key={c.kind} data-side={c.side}><span>{c.label}</span><strong>{c.n}</strong></li>)}
    </ul>
    {items.length === 0
      ? <p className={styles.empty}>이 방향의 신호는 오늘 없습니다.</p>
      : <><ul id="signal-list" className={styles.signalGrid} data-collapsed={!expanded && items.length > 6}>
        {items.map(item => <li key={`${item.symbol}-${item.kind}`} className={styles.signal}>
          <div className={styles.signalHead}>
            <span className={styles.sideBadge} data-side={item.side}>{sideLabels[item.side]}</span>
            <span className={styles.symbol}>{item.symbol}</span>
          </div>
          <h4>{item.name}</h4>
          <p className={styles.signalKind}>{item.label}</p>
          <p className={styles.close}><span>종가</span><strong>{formatNumber(item.close, current.market)}{current.market === "US" ? " 달러" : "원"}</strong></p>
          <ul className={styles.checks} aria-label="신호 근거">
            {item.checks.map(c => {
              const shown = signalCheckShown(c);
              return <li key={c.label} data-met={shown.met}><span>{c.label}</span><span className={styles.checkValue}>{formatNumber(c.value, current.market)} {shown.op} {formatNumber(c.ref, current.market)}</span>
                <small>{shown.met ? `${c.refLabel} 대비` : `${c.refLabel}에 못 미쳤습니다. 참고로 보여 드리는 값이고 이 신호의 조건은 아닙니다.`}</small></li>;
            })}
          </ul>
        </li>)}
      </ul>
      {!expanded && items.length > 6 && <p className={styles.moreSignals}>
        <button type="button" className={styles.secondary} aria-controls="signal-list" aria-expanded={false} onClick={() => setExpanded(true)}>나머지 신호 {items.length - 6}개 더 보기</button>
      </p>}</>}
  </div>;
}
