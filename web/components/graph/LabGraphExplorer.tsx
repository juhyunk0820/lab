"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { MAX_QUESTION, NODE_TYPES, type AskResult, type FoundBy, type NodeType } from "@/lib/lab-graph";
import { MAP_HEIGHT, MAP_WIDTH, roomForNames, shortName, type GraphMap } from "@/lib/lab-graph-layout";
import styles from "./LabGraph.module.css";

const EXAMPLES = ["React Native로 만든 프로젝트는 무엇인가요?", "집 데스크탑에는 새 버전을 어떻게 배포하나요?", "대모산개발단과 어떤 일을 했나요?"];
const FOUND_BY: Record<FoundBy, string> = { name: "질문에 적힌 이름", picked: "GPT가 고름", meaning: "뜻이 가까움", words: "낱말이 겹침" };
const FAILED = "질문을 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.";

function Badge({ type }: { type: NodeType }) {
  return <span className={styles.badge} data-type={type}>{NODE_TYPES[type]}</span>;
}

export function LabGraphExplorer({ map, answers, canAsk }: { map: GraphMap; answers: boolean; canAsk: boolean }) {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AskResult | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [cited, setCited] = useState<number | null>(null);
  const latest = useRef(0);
  const byId = useMemo(() => new Map(map.nodes.map(node => [node.id, node])), [map]);

  async function ask(text: string) {
    const value = text.trim();
    if (!value || pending) return;
    const turn = ++latest.current;
    setQuestion(value); setAsked(value); setPending(true); setError(""); setResult(null); setPicked(null); setCited(null);
    try {
      const response = await fetch("/projects/lab-graph/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: value, external: answers }), signal: AbortSignal.timeout(25_000) });
      const body = await response.json().catch(() => null) as (AskResult & { message?: string }) | null;
      if (turn !== latest.current) return;
      if (response.ok && body?.sources) setResult(body);
      else setError(body?.message ?? FAILED);
    } catch { if (turn === latest.current) setError(FAILED); }
    finally { if (turn === latest.current) setPending(false); }
  }
  const submit = (event: FormEvent) => { event.preventDefault(); void ask(question); };
  function showSource(n: number) {
    setCited(n);
    const target = document.getElementById(`source-${n}`);
    target?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    target?.focus({ preventScroll: true });
  }

  const starts = new Set(result?.starts.map(item => item.id));
  const used = new Set(result?.sentences.flatMap(sentence => sentence.sources));
  // Projects added only for the overview light up when the answer uses them.
  const found = new Set(result?.sources.filter(item => !item.overview || used.has(item.n)).map(item => item.id));
  const walked = new Set(result?.steps.map(step => [step.from, step.to].sort().join(" ")));
  const current = picked ? byId.get(picked) : undefined;
  const near = new Set(current?.relations.flatMap(group => group.items.map(item => item.id)));
  const lit = (id: string) => current ? id === current.id || near.has(id) : result ? found.has(id) || starts.has(id) : true;
  const edgeLit = (from: string, to: string) => current ? from === current.id || to === current.id : walked.has([from, to].sort().join(" "));
  const sources = result ? [...result.sources].sort((a, b) => Number(used.has(b.n)) - Number(used.has(a.n)) || a.n - b.n) : [];
  // Every source the answer cites stays in view; the rest is folded away.
  const shown = used.size || 6;
  const sourceItem = (source: AskResult["sources"][number]) => <li key={source.id} id={`source-${source.n}`} tabIndex={-1} data-used={used.has(source.n)} data-cited={cited === source.n}>
    <div className={styles.sourceHead}><span className={styles.number}>{source.n}</span><Badge type={source.type} />{source.href ? <a href={source.href}>{source.name}</a> : <strong>{source.name}</strong>}</div>
    {source.text && <p>{source.text}</p>}
  </li>;
  const always = (node: GraphMap["nodes"][number]) => node.type === "project" || node.id === picked || starts.has(node.id);
  const named = roomForNames(map.nodes.filter(node => always(node) || ((current || result) && lit(node.id)))
    .map(node => ({ ...node, always: always(node) })).sort((a, b) => Number(b.always) - Number(a.always) || b.r - a.r));
  const types = [...new Set(map.nodes.map(node => node.type))];
  const choose = (id: string) => setPicked(old => old === id ? null : id);

  return <>
    {canAsk && <section className={styles.askCard} aria-label="질문하기">
      <form onSubmit={submit} className={styles.form}>
        <label htmlFor="lab-question">궁금한 것을 적어 주세요</label>
        <div className={styles.inputRow}>
          <input id="lab-question" type="text" value={question} maxLength={MAX_QUESTION} minLength={2} required autoComplete="off" enterKeyHint="send"
            placeholder="예: 앱을 출시한 경험이 있나요?" onChange={event => setQuestion(event.target.value)} />
          <button className="primary" type="submit" disabled={pending}>{pending ? "찾는 중" : "물어보기"}</button>
        </div>
      </form>
      <div className={styles.examples} role="group" aria-label="질문 예시">{EXAMPLES.map(text => <button key={text} type="button" disabled={pending} onClick={() => void ask(text)}>{text}</button>)}</div>
      <p className={styles.caption}>{answers ? "질문은 답을 만들기 위해 OpenAI로 보냅니다. Lab에는 저장하지 않으니 개인정보는 적지 말아 주세요."
        : "지금은 GPT 답변이 꺼져 있습니다. 질문하면 그래프에서 찾은 근거만 보여 드립니다. 질문은 저장하지 않습니다."}</p>
      <div aria-live="polite" className={styles.live}>
        {pending && <p className={styles.waiting}>그래프에서 근거를 찾고 있습니다.</p>}
        {error && <p className={styles.notice} role="alert">{error}</p>}
        {result && <div className={styles.answer}>
          <h2>{asked}</h2>
          {result.notice && <p className={styles.notice}>{result.notice}</p>}
          {result.sentences.length > 0 && <p className={styles.sentences}>{result.sentences.map((sentence, i) => <span key={i}>{sentence.text}{sentence.sources.map(n =>
            <button key={n} type="button" className={styles.cite} aria-label={`근거 ${n} 보기`} onClick={() => showSource(n)}>{n}</button>)} </span>)}</p>}
          {!result.sources.length && !result.notice && <p>Lab의 공개 내용에서 관련된 것을 찾지 못했습니다.</p>}
        </div>}
      </div>
    </section>}

    <section className={styles.section} aria-labelledby="map-title">
      <div className={styles.heading}><h2 id="map-title">Lab의 지식 그래프</h2>
        <p>{result && !current ? "이번 질문에서 지나간 곳만 밝게 표시했습니다. 점을 누르면 그 항목의 관계를 볼 수 있습니다." : "점 하나가 프로젝트, 기술, 기록 하나입니다. 점을 누르면 무엇과 이어져 있는지 볼 수 있습니다."}</p></div>
      <div className={styles.mapCard}>
        <ul className={styles.legend} aria-label="점의 종류">{types.map(type => <li key={type} data-type={type}>{NODE_TYPES[type]}</li>)}</ul>
        <div className={styles.mapBody}>
          <svg className={styles.map} viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} role="group" aria-label={`항목 ${map.nodes.length}개와 관계 ${map.edges.length}개`} data-focus={Boolean(current || result)}>
            <g>{map.edges.map(edge => { const a = byId.get(edge.from)!, b = byId.get(edge.to)!; return <line key={`${edge.from} ${edge.to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-lit={edgeLit(edge.from, edge.to)} />; })}</g>
            {map.nodes.map(node => <g key={node.id} className={styles.node} data-type={node.type} data-lit={lit(node.id)} data-start={starts.has(node.id)} data-picked={picked === node.id}
              data-named={named.has(node.id)} transform={`translate(${node.x} ${node.y})`}
              role="button" tabIndex={0} aria-pressed={picked === node.id} aria-label={`${NODE_TYPES[node.type]} ${node.name}`}
              onClick={() => choose(node.id)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(node.id); } }}>
              <circle className={styles.target} r="22" /><circle className={styles.dot} r={node.r} /><text y={node.r + 18}>{shortName(node.name)}</text>
            </g>)}
          </svg>
          <div className={styles.detail} aria-live="polite">{current ? <>
            <Badge type={current.type} /><h3>{current.name}</h3>
            {current.text && <p>{current.text}</p>}
            {current.relations.map(group => <div key={group.label}><h4>{group.label}</h4><div className={styles.chips}>{group.items.map(item => <button key={item.id} type="button" onClick={() => setPicked(item.id)}>{item.name}</button>)}</div></div>)}
            {current.href && <a className="section-link" href={current.href}>자세히 보기</a>}
          </> : <p>그래프에서 점을 하나 골라 보세요.</p>}</div>
        </div>
      </div>
    </section>

    {result && result.sources.length > 0 && <section className={styles.section} aria-labelledby="trail-title">
      <div className={styles.heading}><h2 id="trail-title">이렇게 찾았습니다</h2></div>
      <div className={styles.trail}>
        <div className={styles.path}>
          <h3>출발점</h3>
          <ul className={styles.starts}>{result.starts.map(item => <li key={item.id}><Badge type={item.type} /><strong>{item.name}</strong><small>{FOUND_BY[item.by]}</small></li>)}</ul>
          {result.steps.length > 0 && <><h3>따라간 관계</h3>
            <ol className={styles.walk}>{result.steps.map(step => <li key={step.to} data-hop={step.hop}><span>{step.fromName}</span><em>{step.label}</em><strong>{step.toName}</strong></li>)}</ol></>}
        </div>
        <div>
          <h3>근거 {result.sources.length}개{used.size > 0 && ` 가운데 ${used.size}개를 답에 썼습니다`}</h3>
          <ol className={styles.sources}>{sources.slice(0, shown).map(sourceItem)}</ol>
          {sources.length > shown && <details className={styles.more}><summary>{used.size > 0 ? "답에 쓰지 않은 근거" : "나머지 근거"} {sources.length - shown}개 더 보기</summary><ol className={styles.sources}>{sources.slice(shown).map(sourceItem)}</ol></details>}
        </div>
      </div>
    </section>}
  </>;
}
