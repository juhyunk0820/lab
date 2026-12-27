import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import facts from "@/content/graph-facts.json";
import { buildGraph, nodeText, pickable, retrieve, type AskResult, type GraphFact, type LabGraph } from "./lab-graph";
import { layoutGraph, type GraphMap } from "./lab-graph-layout";
import { getOwnerSession, requireOwner } from "./access";
import { answer, embed, pickStarts } from "./lab-graph-openai";
import { AskBudget } from "./lab-graph-budget";
import { getPublicCatalog } from "./public-catalog";
import { sourceReleases } from "./release-notes";

/** Who may ask. Everyone sees the graph; a question costs money. Change this one word to "everyone" to open it. */
const ASK_AUDIENCE: "owner" | "everyone" = "owner";
export const mayAsk = async (cookie: string | null) => (ASK_AUDIENCE as string) === "everyone" || await getOwnerSession(cookie) !== null;
/** The refusal, or null when this request may ask. Checked on the server before anything is read or sent to OpenAI. */
export async function refuseAsk(request: Request): Promise<Response | null> {
  if ((ASK_AUDIENCE as string) === "everyone") return null;
  const owner = await requireOwner(request);
  return owner instanceof Response ? owner : null;
}

/** The gateway gives up after 20 seconds, so a whole question has to finish before that. */
const DEADLINE_MS = 18_000;
/** Picking starting points is a help, not a must: past this the question goes on without it. */
const PICK_MS = 5_000;
const hash = (text: string) => createHash("sha256").update(text).digest("base64url");

/** Exactly the content the public pages show right now. Unpublished drafts are never read here. */
export async function graphInput() {
  const { projects, notes, services, available } = await getPublicCatalog();
  if (!available) return null;
  return { projects, notes, services, releases: sourceReleases(), facts: facts.facts as GraphFact[] };
}

let built: { version: string; graph: LabGraph; map: GraphMap } | null = null;
export async function currentGraph() {
  const input = await graphInput();
  if (!input) return null;
  const version = hash(JSON.stringify([input.projects, input.notes, input.services.map(({ id, name, description, projectSlug }) => [id, name, description, projectSlug])]));
  if (built?.version !== version) { const graph = buildGraph(input); built = { version, graph, map: layoutGraph(graph) }; }
  return built;
}

async function apiKey(): Promise<string | null> {
  try {
    const key = (await readFile(/* turbopackIgnore: true */ process.env.LAB_OPENAI_KEY_FILE ?? "/run/secrets/openai_key", "utf8")).trim();
    return /^sk-[A-Za-z0-9_-]{20,300}$/.test(key) ? key : null;
  } catch { return null; }
}
export const answersEnabled = async () => await apiKey() !== null;

// Vectors live in memory only and are looked up by the text they were made from. After a publication
// only the changed texts are sent again; after a restart all of them, which costs well under a cent.
const vectors = new Map<string, Float32Array>();
let indexing: Promise<void> | null = null;
async function indexGraph(graph: LabGraph, key: string, signal: AbortSignal) {
  const texts = new Map([...graph.nodes.values()].map(node => { const text = nodeText(node); return [hash(text), text]; }));
  const missing = [...texts].filter(([id]) => !vectors.has(id));
  if (missing.length) await (indexing ??= (async () => {
    for (let at = 0; at < missing.length; at += 200) {
      const part = missing.slice(at, at + 200);
      (await embed(part.map(([, text]) => text), { key, signal })).forEach((vector, i) => vectors.set(part[i][0], Float32Array.from(vector)));
    }
    for (const id of vectors.keys()) if (!texts.has(id)) vectors.delete(id);
  })().finally(() => { indexing = null; }));
  return new Map([...graph.nodes.values()].flatMap(node => { const vector = vectors.get(hash(nodeText(node))); return vector ? [[node.id, vector] as const] : []; }));
}

const budget = new AskBudget();
const answered = new Map<string, AskResult>();
let lastFailure = "";
/** The reason only. A question, an answer or the key never reaches the log. */
function failed(step: string, error: unknown) {
  const { message, name } = error as { message?: string; name?: string };
  const reason = `${step}: ${message?.startsWith("OpenAI ") ? message : name ?? "unknown"}`;
  if (reason !== lastFailure) console.warn(`Lab graph question: ${reason}`);
  lastFailure = reason;
}

/** Without a key, over the limit or during an outage a visitor still gets what the graph itself finds. */
export async function askLab(question: string): Promise<AskResult | null> {
  const current = await currentGraph();
  if (!current) return null;
  const { graph, version } = current;
  const cacheKey = `${version} ${question.toLowerCase()}`;
  const before = answered.get(cacheKey);
  if (before) return before;
  const found = (notice: string, trail = retrieve(graph, question), byMeaning = false): AskResult => ({ ...trail, sentences: [], answered: false, byMeaning, notice });

  const key = await apiKey();
  if (!key) return found("지금은 GPT 답변이 꺼져 있어 그래프에서 찾은 근거만 보여 드립니다.");
  const release = budget.enter();
  if (!release) return found("지금은 질문이 많아 GPT 답변을 쉬고 있습니다. 그래프에서 찾은 근거만 보여 드립니다.");
  try {
    const signal = AbortSignal.timeout(DEADLINE_MS);
    const model = process.env.LAB_GRAPH_MODEL || undefined;
    const picking = pickStarts(question, pickable(graph), { key, signal: AbortSignal.timeout(PICK_MS) }, model).catch(error => { failed("starts", error); return []; });
    let trail = null;
    try {
      const [nodes, [query]] = await Promise.all([indexGraph(graph, key, signal), embed([question], { key, signal })]);
      trail = retrieve(graph, question, { query, nodes }, await picking);
    } catch (error) { failed("embedding", error); }
    const byMeaning = trail !== null;
    trail ??= retrieve(graph, question, undefined, await picking);
    if (!trail.sources.length) return found("Lab의 공개 내용에서 관련된 것을 찾지 못했습니다.", trail, byMeaning);
    let sentences;
    try { sentences = await answer(question, trail.sources, { key, signal }, model); }
    catch (error) { failed("answer", error); return found("GPT가 답하지 못했습니다. 그래프에서 찾은 근거만 보여 드립니다.", trail, byMeaning); }
    const result: AskResult = { ...trail, sentences, answered: true, byMeaning, ...(sentences.length ? {} : { notice: "Lab의 공개 내용만으로는 답할 수 없는 질문입니다. 가까운 내용을 아래에 모았습니다." }) };
    if (byMeaning) {
      if (answered.size >= 200) answered.delete(answered.keys().next().value!);
      answered.set(cacheKey, result);
    }
    return result;
  } finally { release(); }
}
