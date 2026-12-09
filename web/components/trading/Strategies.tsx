import type { KisShowcase, Part, ShowcaseStrategy } from "@/lib/kis-showcase";
import styles from "./Trading.module.css";

const pct = (v: number | null | undefined, sign = true) => v === null || v === undefined ? "-" : `${sign && v > 0 ? "+" : ""}${v.toFixed(2)}%`;
const tone = (v: number | null | undefined) => v === null || v === undefined || v === 0 ? undefined : v > 0 ? "up" : "down";
const dot = (day: string | null) => day ? day.replaceAll("-", ".") : "-";
/** Recommended strategies carry the server's "[추천] " prefix; the section already says they are recommendations. */
const plainName = (name: string) => name.replace(/^\[추천\]\s*/, "");

function Curve({ test }: { test: NonNullable<ShowcaseStrategy["test"]> }) {
  const points = test.curve.filter(p => p.s !== null && p.h !== null) as { day: string; s: number; h: number }[];
  if (points.length < 2) return null;
  const values = points.flatMap(p => [p.s, p.h]);
  const min = Math.min(...values), max = Math.max(...values), span = Math.max(max - min, 1);
  const x = (i: number) => 4 + i / (points.length - 1) * 312;
  const y = (v: number) => 8 + (1 - (v - min) / span) * 104;
  const line = (key: "s" | "h") => points.map((p, i) => `${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const split = points.findIndex(p => p.day >= test.split);
  const sx = split > 0 ? x(split) : null;
  const last = points.at(-1)!;
  return <figure className={styles.curve}>
    <svg viewBox="0 0 320 120" role="img" preserveAspectRatio="none"
      aria-label={`${dot(test.from)}부터 ${dot(test.to)}까지 전략은 100에서 ${last.s.toFixed(1)}, 단순 보유는 100에서 ${last.h.toFixed(1)}이 됐습니다.`}>
      {sx !== null && <rect x={sx} y="0" width={316 - sx} height="120" className={styles.curveValidate} />}
      <polyline points={line("h")} className={styles.curveHold} vectorEffect="non-scaling-stroke" />
      <polyline points={line("s")} className={styles.curveStrategy} vectorEffect="non-scaling-stroke" />
    </svg>
    <figcaption>
      <span><i className={styles.keyStrategy} />전략</span><span><i className={styles.keyHold} />단순 보유</span>
      <span className={styles.curveSpan}>음영은 검증 구간 ({dot(test.split)}부터)</span>
    </figcaption>
  </figure>;
}

function Row({ label, part, hold }: { label: string; part: Part | null; hold: Part | null }) {
  return <tr>
    <th scope="row">{label}</th>
    <td data-tone={tone(part?.returnPct)}>{pct(part?.returnPct)}</td>
    <td>{pct(part?.maxDrawdownPct, false)}</td>
    <td>{part?.winRatePct === null || part?.winRatePct === undefined ? "-" : `${part.winRatePct.toFixed(1)}%`}</td>
    <td>{part?.trades ?? "-"}</td>
    <td data-tone={tone(hold?.returnPct)}>{pct(hold?.returnPct)}</td>
  </tr>;
}

function StrategyCard({ strategy }: { strategy: ShowcaseStrategy }) {
  const t = strategy.test;
  return <article className={styles.strategy}>
    <div className={styles.strategyHead}>
      <span className={styles.basket}>{strategy.basket}</span>
      {strategy.promotedAt && <span className={styles.promoted}>{dot(strategy.promotedAt)} 추천</span>}
    </div>
    <h4>{plainName(strategy.name)}</h4>
    <dl className={styles.rules}>
      <div><dt>사는 때</dt><dd>{strategy.entry}{strategy.filter ? `, ${strategy.filter}일 때만` : ""}</dd></div>
      <div><dt>파는 때</dt><dd>{strategy.exit}</dd></div>
    </dl>
    {t && <>
      <Curve test={t} />
      <p className={styles.scrollHint}>표는 옆으로 밀어서 볼 수 있습니다.</p>
      <div className={styles.tableWrap}>
        <table className={styles.partTable}>
          <thead><tr><th scope="col">구간</th><th scope="col">수익</th><th scope="col">최대 낙폭</th><th scope="col">승률</th><th scope="col">거래</th><th scope="col">보유 수익</th></tr></thead>
          <tbody><Row label="학습" part={t.train} hold={t.holdTrain} /><Row label="검증" part={t.validate} hold={t.holdValidate} /></tbody>
        </table>
      </div>
      <ul className={styles.passList} aria-label="추천 기준">
        {t.checks.map(c => <li key={c.label} data-pass={c.pass}><strong>{c.pass ? "통과" : "미달"}</strong> {c.label}<small>{c.detail}</small></li>)}
      </ul>
    </>}
    <p className={styles.since}>{strategy.since
      ? <>추천 뒤 {strategy.since.trades}번 거래해 <b data-tone={tone(strategy.since.returnPct)}>{pct(strategy.since.returnPct)}</b>를 냈고, 같은 기간 단순 보유는 {pct(strategy.since.holdPct)}였습니다.</>
      : "추천된 뒤 성과는 다음 주 검증부터 쌓입니다."}</p>
  </article>;
}

export function Strategies({ recommended }: { recommended: KisShowcase["recommended"] }) {
  const markets = recommended.filter(m => m.active.length || m.demoted.length || m.baskets.length || m.waiting.length);
  if (!markets.length) return <p className={styles.empty}>아직 추천 검증을 돌리지 않았습니다. 3년치 일봉이 쌓인 종목 묶음부터 매주 검증합니다.</p>;
  return <div className={styles.strategies}>
    {markets.map(m => <div key={m.market} className={styles.marketBlock}>
      <p className={styles.boardMeta}>
        {m.market === "KR" ? "국내" : "미국"} 종목 묶음에서 조합 {m.combos}개를 시험했습니다{m.lastRun ? ` (마지막 검증 ${dot(m.lastRun)})` : ""}.
        {m.baskets.map(b => ` ${b.label}은 ${b.passed}개가 통과했습니다.`).join("")}
        {m.waiting.map(w => ` ${w.label}은 3년치 일봉이 ${w.ready}/${w.need}종목만 쌓여 검증을 기다립니다.`).join("")}
      </p>
      {m.active.length > 0
        ? <div className={styles.strategyGrid}>{m.active.map(s => <StrategyCard key={s.name} strategy={s} />)}</div>
        : <p className={styles.empty}>지금 기준을 통과한 추천 전략이 없습니다.</p>}
      {m.demoted.length > 0 && <div className={styles.demoted}>
        <h4>최근에 내린 전략</h4>
        <ul>{m.demoted.map(d => <li key={d.name}><strong>{plainName(d.name)}</strong><span>{d.basket}, {dot(d.demotedAt)}</span><p>{d.reason ?? "추천에서 내렸습니다."}</p></li>)}</ul>
      </div>}
    </div>)}
  </div>;
}

export function Scorecard({ scorecards }: { scorecards: KisShowcase["scorecards"] }) {
  const cards = scorecards.filter(card => card.kinds.some(k => k.count > 0));
  if (!cards.length) return <p className={styles.empty}>채점할 신호가 아직 쌓이지 않았습니다.</p>;
  return <div className={styles.scorecards}>
    {cards.map(card => <div key={card.market}>
      <p className={styles.boardMeta}>{card.market === "KR" ? "국내" : "미국"} 시장, {dot(card.from)}부터 {dot(card.to)}까지 1년 동안 나온 신호를 채점했습니다.</p>
      <p className={styles.scrollHint}>표는 옆으로 밀어서 볼 수 있습니다.</p>
      <div className={styles.tableWrap}>
        <table className={styles.scoreTable}>
          <thead><tr><th scope="col">신호</th><th scope="col">건수</th><th scope="col">1일 뒤</th><th scope="col">5일 뒤</th><th scope="col">20일 뒤</th><th scope="col">5일 적중률</th><th scope="col">지수 대비</th><th scope="col" className={styles.verdictHead}>판정</th></tr></thead>
          <tbody>{card.kinds.map(k => <tr key={k.kind}>
            <th scope="row"><span className={styles.sideDot} data-side={k.side} aria-label={k.side === "buy" ? "매수" : "매도"} />{k.label}</th>
            <td>{k.count.toLocaleString("ko-KR")}</td>
            {[0, 1, 2].map(i => <td key={i} data-tone={tone(k.avg[i])}>{pct(k.avg[i])}</td>)}
            <td><span className={styles.hit}><span style={{ width: `${Math.min(100, Math.max(0, k.hit5 ?? 0))}%` }} /></span>{k.hit5 === null ? "-" : `${k.hit5.toFixed(1)}%`}</td>
            <td data-tone={tone(k.excess5)}>{k.excess5 === null ? "-" : `${k.excess5 > 0 ? "+" : ""}${k.excess5.toFixed(2)}%p`}</td>
            <td className={styles.verdict}>{k.verdict}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>)}
    {cards[0].note && <p className={styles.note}>{cards[0].note}</p>}
  </div>;
}
