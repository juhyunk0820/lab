// The Lab knowledge graph: ontology, graph building and retrieval. Pure code, no network and no server state.
// Everything here comes from content that is already public. See docs/graphrag.md.

/** Ontology, part 1: what exists. */
export const NODE_TYPES = {
  project: "프로젝트", technology: "기술", organization: "함께한 곳", topic: "문제·결정·기능",
  service: "서비스", note: "글", release: "업데이트", passage: "설명 문단",
} as const;
export type NodeType = keyof typeof NODE_TYPES;

/** Ontology, part 2: which relation may connect which types. `label` reads from → to, `back` reads to → from. */
export const RELATIONS = {
  uses: { from: "project", to: "technology", label: "사용한 기술", back: "이 기술을 쓴 프로젝트" },
  workedWith: { from: "project", to: "organization", label: "함께한 곳", back: "함께한 프로젝트" },
  solved: { from: "project", to: "topic", label: "해결한 문제", back: "이 문제를 푼 프로젝트" },
  decided: { from: "project", to: "topic", label: "내린 결정", back: "이 결정을 한 프로젝트" },
  provides: { from: "project", to: "topic", label: "제공하는 기능", back: "이 기능이 있는 프로젝트" },
  appliedTo: { from: "technology", to: "topic", label: "쓰인 곳", back: "여기에 쓴 기술" },
  runs: { from: "service", to: "project", label: "돌리는 프로젝트", back: "돌아가는 서비스" },
  about: { from: "note", to: "project", label: "다루는 프로젝트", back: "이 프로젝트의 글" },
  changed: { from: "release", to: "project", label: "바꾼 프로젝트", back: "변경 기록" },
  partOf: { from: "passage", to: null, label: "들어 있는 곳", back: "설명" },
} as const satisfies Record<string, { from: NodeType; to: NodeType | null; label: string; back: string }>;
export type RelationType = keyof typeof RELATIONS;

export type GraphNode = { id: string; type: NodeType; name: string; text: string; href?: string };
export type GraphEdge = { from: string; to: string; type: RelationType };
export type LabGraph = { nodes: Map<string, GraphNode>; edges: GraphEdge[]; links: Map<string, GraphEdge[]> };

type Section = { heading: string; paragraphs: string[] };
export type GraphInput = {
  projects: { id: string; slug: string; title: string; summary: string; tags: string[]; sections: Section[]; bodyMarkdown?: string;
    role?: string; organization?: string; engagement?: string; period?: string; outcome?: string; progress?: string }[];
  notes: { id: string; slug: string; title: string; summary: string; publishedAt: string; projectId: string | null; sections: Section[]; bodyMarkdown?: string }[];
  services: { id: string; name: string; description: string; projectSlug: string | null }[];
  releases: { id: string; date: string; title: string; summary: string; changes: { text: string }[] }[];
  facts: GraphFact[];
};
/** One thing GPT read out of a project's own text. `quote` is the sentence it came from. */
export type GraphFact = { project: string; relation: "solved" | "decided" | "provides"; name: string; summary: string; technologies: string[]; quote: string };

const LAB_SLUG = "home-lab";
const MAX_PASSAGE = 900;
const squash = (value: string) => value.replace(/\s+/g, " ").trim();
/** Letters and digits only, so "React Native로" still contains "react native". */
const plain = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, "");

/** Keeps the words of a markdown line and drops its marks, images and link addresses. */
function lineText(line: string) {
  return line.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[^>]*>/g, "")
    .replace(/^\s*(?:[-*+>]\s+|\d+\.\s+)+/, "").replace(/\|/g, " ").replace(/[*`]+/g, "").replace(/^[\s:-]+$/, "");
}

/** Sections become passages of at most MAX_PASSAGE characters, cut between paragraphs where possible. */
export function passages(item: { sections: Section[]; bodyMarkdown?: string }): { heading: string; text: string }[] {
  const sections: Section[] = [];
  if (item.bodyMarkdown) {
    let current: Section = { heading: "소개", paragraphs: [] };
    let fenced = false;
    for (const line of item.bodyMarkdown.split(/\r?\n/)) {
      if (/^\s*(?:```|~~~)/.test(line)) { fenced = !fenced; continue; }
      if (fenced) continue;
      const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
      if (heading) { sections.push(current); current = { heading: squash(lineText(heading[1])), paragraphs: [] }; }
      else { const text = squash(lineText(line)); if (text) current.paragraphs.push(text); }
    }
    sections.push(current);
  } else sections.push(...item.sections);
  const result: { heading: string; text: string }[] = [];
  for (const { heading, paragraphs } of sections) {
    let text = "";
    const push = () => { if (text) result.push({ heading, text }); text = ""; };
    for (const paragraph of paragraphs.map(squash)) {
      for (let at = 0; at < paragraph.length; at += MAX_PASSAGE) {
        const part = paragraph.slice(at, at + MAX_PASSAGE);
        if (text.length + part.length + 1 > MAX_PASSAGE) push();
        text = text ? `${text} ${part}` : part;
      }
    }
    push();
  }
  return result;
}

/** A fact stays only while its quote is still in the text the site publishes today. */
export function factHolds(fact: GraphFact, project: GraphInput["projects"][number]) {
  const quote = plain(fact.quote);
  return quote.length >= 8 && plain([project.summary, ...passages(project).map(part => part.text)].join(" ")).includes(quote);
}

export function buildGraph(input: GraphInput): LabGraph {
  const graph: LabGraph = { nodes: new Map(), edges: [], links: new Map() };
  const seen = new Set<string>();
  const add = (node: GraphNode) => { if (!graph.nodes.has(node.id)) { graph.nodes.set(node.id, node); graph.links.set(node.id, []); } return node.id; };
  const connect = (from: string, type: RelationType, to: string) => {
    const [source, target] = [graph.nodes.get(from), graph.nodes.get(to)];
    const rule = RELATIONS[type];
    // The schema check: a relation between the wrong types is a bug, never data.
    if (!source || !target || source.type !== rule.from || (rule.to && target.type !== rule.to)) throw new Error(`Relation ${type} does not fit ${from} and ${to}`);
    const key = `${from} ${type} ${to}`;
    if (seen.has(key)) return;
    seen.add(key);
    const edge = { from, to, type };
    graph.edges.push(edge);
    graph.links.get(from)!.push(edge);
    graph.links.get(to)!.push(edge);
  };
  const technology = (name: string) => add({ id: `technology:${plain(name)}`, type: "technology", name: squash(name), text: "" });
  const attach = (owner: string, name: string, href: string, item: { sections: Section[]; bodyMarkdown?: string }) =>
    passages(item).forEach((part, index) => connect(add({ id: `passage:${owner}:${index}`, type: "passage", name: `${name}, ${part.heading}`, text: part.text, href }), "partOf", owner));

  const projectIds = new Map<string, string>();
  for (const project of input.projects) {
    const id = `project:${project.id}`;
    const href = `/projects/${project.slug}`;
    projectIds.set(project.id, id);
    const details = [project.summary, project.role && `맡은 일: ${project.role}`, project.engagement && `계약: ${project.engagement}`, project.period && `기간: ${project.period}`,
      project.outcome && `결과: ${project.outcome}`, project.progress === "complete" ? "상태: 완료" : project.progress === "in-progress" ? "상태: 진행 중" : ""];
    add({ id, type: "project", name: project.title, text: details.filter(Boolean).join(" / "), href });
    for (const tag of project.tags) if (plain(tag)) connect(id, "uses", technology(tag));
    if (project.organization) connect(id, "workedWith", add({ id: `organization:${plain(project.organization)}`, type: "organization", name: project.organization, text: "" }));
    attach(id, project.title, href, project);
  }
  const bySlug = new Map(input.projects.map(project => [project.slug, project]));
  const byId = new Map(input.projects.map(project => [project.id, project]));
  for (const fact of input.facts) {
    const project = byId.get(fact.project);
    if (!project || !factHolds(fact, project)) continue;
    const topic = add({ id: `topic:${plain(fact.name)}`, type: "topic", name: fact.name, text: fact.summary, href: `/projects/${project.slug}` });
    connect(projectIds.get(project.id)!, fact.relation, topic);
    for (const name of fact.technologies) if (project.tags.some(tag => plain(tag) === plain(name))) connect(technology(name), "appliedTo", topic);
  }
  for (const service of input.services) {
    const id = add({ id: `service:${service.id}`, type: "service", name: service.name, text: service.description });
    const project = service.projectSlug ? bySlug.get(service.projectSlug) : undefined;
    if (project) connect(id, "runs", projectIds.get(project.id)!);
  }
  for (const note of input.notes) {
    const href = `/blog/${note.slug}`;
    const id = add({ id: `note:${note.id}`, type: "note", name: note.title, text: `${note.publishedAt} / ${note.summary}`, href });
    if (note.projectId && projectIds.has(note.projectId)) connect(id, "about", projectIds.get(note.projectId)!);
    attach(id, note.title, href, note);
  }
  const lab = bySlug.get(LAB_SLUG);
  for (const release of input.releases) {
    const id = add({ id: `release:${release.id}`, type: "release", name: release.title, href: "/blog/lab-updates",
      text: `${release.date} / ${release.summary} ${release.changes.map(change => change.text).join(" ")}` });
    if (lab) connect(id, "changed", projectIds.get(lab.id)!);
  }
  return graph;
}

/** The words a vector is made from. */
export const nodeText = (node: GraphNode) => squash(`${NODE_TYPES[node.type]} ${node.name}. ${node.text}`);

// ---------- retrieval ----------

const MAX_STARTS = 5;
export const MAX_PICKED = 3;
const MAX_ENTITIES = 16;
const MAX_PASSAGES = 7;
/** With more projects than this the overview would crowd out what the search found. */
const MAX_OVERVIEW = 20;
const bigrams = (value: string) => { const text = plain(value); return new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2))); };

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>) {
  let dot = 0, left = 0, right = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; left += a[i] ** 2; right += b[i] ** 2; }
  return left && right ? dot / Math.sqrt(left * right) : 0;
}

export type FoundBy = "name" | "picked" | "meaning" | "words";
export type Source = { n: number; id: string; type: NodeType; name: string; text: string; href?: string; /** Not found by the search, only added so that every project is in view. */ overview?: true };
export type Trail = {
  starts: { id: string; name: string; type: NodeType; by: FoundBy }[];
  steps: { from: string; to: string; fromName: string; toName: string; label: string; hop: number }[];
  sources: Source[];
};

/**
 * 1. Find starting nodes: names written in the question, then names GPT picked for it (`picked`), then nodes
 *    close in meaning (vectors) or in words.
 * 2. Follow relations for two hops. Going on through a busy node counts for less, so one shared
 *    technology does not pull in every project.
 * 3. Add the passages that fit the question best, preferring those that belong to a node already reached.
 * 4. Add the projects not found so far. "Which ones are still running?" needs all of them, not the closest few.
 */
export function retrieve(graph: LabGraph, question: string, vectors?: { query: ArrayLike<number>; nodes: Map<string, ArrayLike<number>> }, picked: string[] = []): Trail {
  const all = [...graph.nodes.values()];
  const asked = plain(question);
  let named = all.filter(node => node.type !== "passage" && plain(node.name).length >= 2 && asked.includes(plain(node.name)));
  // "React Native" also contains "React"; keep the longer name only.
  named = named.filter(node => !named.some(other => other !== node && plain(other.name).length > plain(node.name).length && plain(other.name).includes(plain(node.name))));

  // Pairs of letters found in many nodes ("프로", "젝트") say little; weigh each pair by how rare it is.
  const words = bigrams(question);
  const grams = new Map(all.map(node => [node.id, bigrams(`${node.name} ${node.text}`)]));
  const weight = new Map([...words].map(gram => { const count = all.filter(node => grams.get(node.id)!.has(gram)).length; return [gram, Math.log(1 + all.length / Math.max(1, count))]; }));
  const total = [...weight.values()].reduce((sum, value) => sum + value, 0) || 1;
  const byWords = new Map(all.map(node => [node.id, [...words].reduce((sum, gram) => sum + (grams.get(node.id)!.has(gram) ? weight.get(gram)! : 0), 0) / total]));
  const byMeaning = new Map(vectors ? all.filter(node => vectors.nodes.has(node.id)).map(node => [node.id, cosine(vectors.query, vectors.nodes.get(node.id)!)]) : []);

  // Ranks, not raw scores, are combined: cosine and word overlap are on different scales.
  const relevance = new Map<string, number>();
  const rank = (scores: Map<string, number>, least: number) => [...scores].filter(([, score]) => score >= least).sort((a, b) => b[1] - a[1])
    .forEach(([id], place) => relevance.set(id, (relevance.get(id) ?? 0) + 10 / (10 + place)));
  rank(byWords, 0.15);
  rank(byMeaning, 0.2);
  const ranked = [...relevance].sort((a, b) => b[1] - a[1]).map(([id]) => graph.nodes.get(id)!);

  const reached = new Map<string, { score: number; hop: number; edge?: GraphEdge }>();
  const starts: Trail["starts"] = [];
  const start = (node: GraphNode, by: FoundBy, score: number) => {
    if (starts.length >= MAX_STARTS || starts.some(item => item.id === node.id)) return;
    starts.push({ id: node.id, name: node.name, type: node.type, by });
    reached.set(node.id, { score, hop: 0 });
  };
  for (const node of named) start(node, "name", 1);
  for (const id of picked.slice(0, MAX_PICKED)) { const node = graph.nodes.get(id); if (node) start(node, "picked", 0.9); }
  const sure = starts.length > 0;
  for (const node of ranked.slice(0, MAX_STARTS)) start(node, (byMeaning.get(node.id) ?? 0) >= 0.2 ? "meaning" : "words", (sure ? 0.45 : 0.9) - starts.length * 0.04);

  // Two technologies in one question usually ask for what has both. That is counted here, not left to GPT.
  const shared = new Map<string, string>();
  for (const type of ["technology", "organization", "project"] as const) {
    const group = named.filter(node => node.type === type && reached.has(node.id));
    if (group.length < 2) continue;
    const around = group.map(node => new Set(graph.links.get(node.id)!.map(edge => edge.from === node.id ? edge.to : edge.from)));
    const both = [...around[0]].filter(id => graph.nodes.get(id)!.type !== "passage" && around.every(ids => ids.has(id)));
    for (const id of both) if (!reached.has(id)) reached.set(id, { score: 0.95, hop: 1, edge: graph.links.get(group[0].id)!.find(edge => edge.from === id || edge.to === id) });
    const names = both.map(id => `${NODE_TYPES[graph.nodes.get(id)!.type]} ${graph.nodes.get(id)!.name}`);
    shared.set(group[0].id, `${group.map(node => node.name).join(", ")} 모두와 이어진 것 ${both.length}개${names.length ? `: ${names.join(", ")}` : ""}`);
  }

  let frontier = [...reached.keys()];
  for (let hop = 1; hop <= 2; hop++) {
    const next = new Set<string>();
    for (const id of frontier) {
      const from = reached.get(id)!;
      const links = graph.links.get(id)!;
      const score = from.score * 0.6 / (hop > 1 ? Math.log2(2 + links.length) : 1);
      for (const edge of links) {
        const other = edge.from === id ? edge.to : edge.from;
        if (graph.nodes.get(other)!.type === "passage") continue;
        const known = reached.get(other);
        if (known && (known.hop < hop || known.score >= score)) continue;
        reached.set(other, { score, hop, edge });
        next.add(other);
      }
    }
    frontier = [...next];
  }

  const entities = [...reached].filter(([id]) => graph.nodes.get(id)!.type !== "passage")
    .sort((a, b) => b[1].score + (relevance.get(b[0]) ?? 0) * 0.1 - a[1].score - (relevance.get(a[0]) ?? 0) * 0.1).slice(0, MAX_ENTITIES).map(([id]) => id);
  const chosen = new Set(entities);
  const owner = (id: string) => graph.links.get(id)!.find(edge => edge.type === "partOf")!.to;
  const texts = all.filter(node => node.type === "passage").map(node => ({ node, score: (relevance.get(node.id) ?? 0) + (chosen.has(owner(node.id)) ? (reached.get(owner(node.id))!.score) : 0) }))
    .filter(item => item.score > 0.3).sort((a, b) => b.score - a.score).slice(0, MAX_PASSAGES).map(item => item.node);

  const steps: Trail["steps"] = [];
  for (const id of entities) {
    const { edge, hop } = reached.get(id)!;
    if (!edge) continue;
    const from = edge.from === id ? edge.to : edge.from;
    steps.push({ from, to: id, fromName: graph.nodes.get(from)!.name, toName: graph.nodes.get(id)!.name, label: edge.from === from ? RELATIONS[edge.type].label : RELATIONS[edge.type].back, hop });
  }
  steps.sort((a, b) => a.hop - b.hop);
  const nodes = [...entities.map(id => graph.nodes.get(id)!), ...texts];
  const others = nodes.length ? all.filter(node => node.type === "project" && !chosen.has(node.id)).slice(0, MAX_OVERVIEW) : [];
  return { starts, steps, sources: [...nodes, ...others].map((node, index) => ({ n: index + 1, id: node.id, type: node.type, name: node.name, text: [shared.get(node.id), sourceText(graph, node)].filter(Boolean).join(" / "), href: node.href, ...(index >= nodes.length ? { overview: true as const } : {}) })) };
}

/** The names GPT may pick starting points from. Releases and passages are left to the vectors. */
export const pickable = (graph: LabGraph) => [...graph.nodes.values()].filter(node => node.type !== "passage" && node.type !== "release").slice(0, 300);

/** A project's own problems, decisions and features carry their sentence, or GPT would see only a short name. */
function described(graph: LabGraph, node: GraphNode, item: { id: string; name: string }) {
  const other = graph.nodes.get(item.id)!;
  return node.type === "project" && other.type === "topic" ? `${item.name}(${other.text})` : item.name;
}

/** What a node says, together with its relations written as words. A list is complete or says how many are missing. */
export function sourceText(graph: LabGraph, node: GraphNode) {
  if (node.type === "passage") return node.text;
  return [node.text, ...relationsOf(graph, node.id).map(({ label, items }) =>
    `${label} ${items.length}개: ${items.slice(0, 20).map(item => described(graph, node, item)).join(", ")}${items.length > 20 ? ` 외 ${items.length - 20}개` : ""}`)].filter(Boolean).join(" / ");
}

export function relationsOf(graph: LabGraph, id: string) {
  const groups = new Map<string, { id: string; name: string }[]>();
  for (const edge of graph.links.get(id) ?? []) {
    if (edge.type === "partOf") continue;
    const outward = edge.from === id;
    const label = outward ? RELATIONS[edge.type].label : RELATIONS[edge.type].back;
    const other = graph.nodes.get(outward ? edge.to : edge.from)!;
    groups.set(label, [...groups.get(label) ?? [], { id: other.id, name: other.name }]);
  }
  return [...groups].map(([label, items]) => ({ label, items }));
}

export type Sentence = { text: string; sources: number[] };
export type AskResult = Trail & { sentences: Sentence[]; answered: boolean; byMeaning: boolean; notice?: string };
export const MIN_QUESTION = 2;
export const MAX_QUESTION = 200;
export function cleanQuestion(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 1000) return null;
  const text = squash(value.normalize("NFKC").replace(/\p{C}/gu, " "));
  return text.length >= MIN_QUESTION && text.length <= MAX_QUESTION ? text : null;
}
