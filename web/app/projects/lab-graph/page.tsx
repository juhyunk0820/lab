import { headers } from "next/headers";
import { CatalogLink as Link } from "@/components/CatalogLink";
import { LabGraphExplorer } from "@/components/graph/LabGraphExplorer";
import styles from "@/components/graph/LabGraph.module.css";
import { NODE_TYPES, RELATIONS } from "@/lib/lab-graph";
import { answersEnabled, currentGraph, mayAsk } from "@/lib/lab-graph-node";
import { shareMeta, toMetadata } from "@/lib/page-meta";

export const generateMetadata = () => toMetadata(shareMeta("/projects/lab-graph", {
  title: "지식 그래프", summary: "Lab의 프로젝트, 기술, 작업 기록이 서로 어떻게 이어져 있는지 보여 주는 지식 그래프입니다.",
}));
export const dynamic = "force-dynamic";

const STEPS = [
  { title: "출발점 찾기", text: "질문에 적힌 이름, GPT가 목록에서 고른 항목, 벡터로 뜻이 가까운 내용을 찾습니다." },
  { title: "관계 따라가기", text: "출발점에서 이어진 프로젝트, 기술, 기록을 두 단계까지 따라갑니다." },
  { title: "근거 모으기", text: "찾은 항목과 설명 문단에 번호를 붙이고, 나머지 프로젝트의 요약도 더합니다." },
  { title: "답 쓰기", text: "GPT가 그 근거만 읽고 답합니다. 근거 번호가 없는 문장은 버립니다." },
];

export default async function LabGraphPage() {
  const [current, answers, canAsk] = await Promise.all([currentGraph(), answersEnabled(), headers().then(sent => mayAsk(sent.get("cookie")))]);
  const types = current ? [...new Set([...current.graph.nodes.values()].map(node => node.type))] : [];
  const used = current ? [...new Set(current.graph.edges.map(edge => edge.type))] : [];
  return <div className={styles.page}>
    <header className={styles.intro}>
      <nav className="crumb" aria-label="현재 위치"><Link href="/">홈</Link> / 지식 그래프</nav>
      <h1>{canAsk ? "Lab에 물어보세요" : "지식 그래프로 보는 Lab"}</h1>
      <p>이 사이트의 프로젝트, 기술, 작업 기록을 하나의 지식 그래프로 이었습니다. {canAsk ? "질문하면 그래프에서 근거를 찾고, 어디를 거쳐 찾았는지도 함께 보여 드립니다." : "점을 눌러 무엇이 무엇과 이어져 있는지 둘러보세요."}</p>
    </header>
    {current ? <LabGraphExplorer map={current.map} answers={answers} canAsk={canAsk} />
      : <p className={styles.empty} role="status">공개 내용을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>}
    <section className={styles.section} aria-labelledby="how-title">
      <div className={styles.heading}><h2 id="how-title">답을 찾는 순서</h2><p>관련 글을 먼저 찾아 GPT에 읽히는 방식이 RAG이고, 그 근거를 지식 그래프에서 가져오면 GraphRAG입니다.{!canAsk && " 질문 기능은 지금 오너만 쓸 수 있습니다."}</p></div>
      <ol className={styles.steps}>{STEPS.map(step => <li key={step.title}><h3>{step.title}</h3><p>{step.text}</p></li>)}</ol>
    </section>
    {current && <section className={styles.section} aria-labelledby="ontology-title">
      <div className={styles.heading}><h2 id="ontology-title">이 그래프의 온톨로지</h2><p>무엇이 있고 서로 어떻게 이어질 수 있는지 먼저 정했습니다. 여기에 없는 관계는 그래프에 들어가지 않습니다.</p></div>
      <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="관계 종류 표"><table className={styles.table}>
        <thead><tr><th scope="col">시작</th><th scope="col">관계</th><th scope="col">끝</th><th scope="col">지금 개수</th></tr></thead>
        <tbody>{used.map(type => { const rule = RELATIONS[type]; return <tr key={type}><td>{NODE_TYPES[rule.from]}</td><th scope="row">{rule.label}</th><td>{rule.to ? NODE_TYPES[rule.to] : "프로젝트 또는 글"}</td><td>{current.graph.edges.filter(edge => edge.type === type).length}</td></tr>; })}</tbody>
      </table></div>
      <p className={styles.caption}>{types.map(type => `${NODE_TYPES[type]} ${[...current.graph.nodes.values()].filter(node => node.type === type).length}개`).join(", ")}를 담고 있습니다. 프로젝트나 글을 새로 발행하면 그래프도 바뀝니다.</p>
    </section>}
  </div>;
}
