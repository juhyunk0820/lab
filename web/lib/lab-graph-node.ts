import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import facts from "@/content/graph-facts.json";
import { buildGraph, nodeText, pickable, retrieve, type AskResult, type GraphFact, type LabGraph } from "./lab-graph";
import { vectorIndex } from "./lab-graph-index";
import { layoutGraph, type GraphMap } from "./lab-graph-layout";
import { shownSections } from "./lab-graph-text";
import { getOwnerSession, requireOwner } from "./access";
import { ANSWER_MODEL, answer, embed, pickStarts, type Call } from "./lab-graph-openai";
import { AskBudget } from "./lab-graph-budget";
import type { CallKind, Spent } from "./lab-usage";
import { noteCall, noteQuestion } from "./lab-usage-node";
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

/** The gateway gives up after 20 seconds, so a whole question has to finish before that, counted from when the request arrived. */
const DEADLINE_MS = 18_000;
/** Picking starting points is a help, not a must: past this the question goes on without it. */
const PICK_MS = 5_000;
const hash = (text: string) => createHash("sha256").update(text).digest("base64url");

/** Exactly the content the public pages show right now. Unpublished drafts are never read here. */
export async function graphInput() {
  const { projects, notes, services, available } = await getPublicCatalog();
  if (!available) return null;
  // A markdown body is read the way its page shows it; older publications have sections only.
  const shown = <T extends { sections: { heading: string; paragraphs: string[] }[]; bodyMarkdown?: string }>({ bodyMarkdown, ...item }: T) =>
    ({ ...item, sections: bodyMarkdown ? shownSections(bodyMarkdown) : item.sections });
  return { projects: projects.map(shown), notes: notes.map(shown), services, releases: sourceReleases(), facts: facts.facts as GraphFact[] };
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

/** Runs one OpenAI call and counts it, with the tokens OpenAI reported for it. Only numbers are kept. */
async function metered<T>(kind: CallKind, call: Call, run: (call: Call) => Promise<T>): Promise<T> {
  let spent: Spent | null = null;
  let ok = false;
  try {
    const result = await run({ ...call, spent: use => { spent = use; } });
    ok = true;
    return result;
  } finally { noteCall(kind, spent, ok); }
}

const vectorsOf = vectorIndex((texts: string[], call: Call) => metered("index", call, counted => embed(texts, counted)));
async function indexGraph(graph: LabGraph, key: string, signal: AbortSignal) {
  const ids = new Map([...graph.nodes.values()].map(node => [node.id, hash(nodeText(node))]));
  const vectors = await vectorsOf(new Map([...graph.nodes.values()].map(node => [ids.get(node.id)!, nodeText(node)])), { key, signal });
  return new Map([...ids].map(([node, text]) => [node, vectors.get(text)!]));
}

// The usage page is built into another bundle and has to read the same counts.
const host = globalThis as typeof globalThis & { [key: symbol]: AskBudget | undefined };
const budget = host[Symbol.for("lab.ask-budget")] ??= new AskBudget();
/** For the owner's usage page: whether GPT is on, which model answers and how much of the limits is in use. */
export const askStatus = async () => ({ enabled: await apiKey() !== null, model: process.env.LAB_GRAPH_MODEL || ANSWER_MODEL, ...budget.usage() });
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
export async function askLab(question: string, external = true, arrivedAt = Date.now()): Promise<AskResult | null> {
  const current = await currentGraph();
  if (!current) return null;
  const { graph, version } = current;
  const cacheKey = `${version} ${question.toLowerCase()}`;
  const before = answered.get(cacheKey);
  if (before) { noteQuestion("repeated"); return before; }
  const found = (notice: string, trail = retrieve(graph, question), byMeaning = false): AskResult => ({ ...trail, sentences: [], answered: false, byMeaning, notice });

  // The form says whether the question goes to OpenAI. One opened while GPT was off keeps that promise.
  const key = external ? await apiKey() : null;
  if (!key) { noteQuestion("off"); return found("지금은 GPT 답변이 꺼져 있어 그래프에서 찾은 근거만 보여 드립니다."); }
  const release = budget.enter();
  if (!release) noteQuestion("busy");
  if (!release) return found("지금은 질문이 많아 GPT 답변을 쉬고 있습니다. 그래프에서 찾은 근거만 보여 드립니다.");
  try {
    // Reading the catalog and waiting for a turn came out of the same 18 seconds.
    const left = Math.max(1, DEADLINE_MS - (Date.now() - arrivedAt));
    const signal = AbortSignal.timeout(left);
    const model = process.env.LAB_GRAPH_MODEL || undefined;
    const picking = metered("pick", { key, signal: AbortSignal.timeout(Math.min(PICK_MS, left)) }, call => pickStarts(question, pickable(graph), call, model)).catch(error => { failed("starts", error); return []; });
    let trail = null;
    try {
      const [nodes, [query]] = await Promise.all([indexGraph(graph, key, signal), metered("ask", { key, signal }, call => embed([question], call))]);
      trail = retrieve(graph, question, { query, nodes }, await picking);
    } catch (error) { failed("embedding", error); }
    const byMeaning = trail !== null;
    trail ??= retrieve(graph, question, undefined, await picking);
    if (!trail.sources.length) { noteQuestion("nothing"); return found("Lab의 공개 내용에서 관련된 것을 찾지 못했습니다.", trail, byMeaning); }
    let sentences;
    const sources = trail.sources;
    try { sentences = await metered("answer", { key, signal }, call => answer(question, sources, call, model)); }
    catch (error) { failed("answer", error); noteQuestion("failed", Date.now() - arrivedAt); return found("GPT가 답하지 못했습니다. 그래프에서 찾은 근거만 보여 드립니다.", trail, byMeaning); }
    const result: AskResult = { ...trail, sentences, answered: true, byMeaning, ...(sentences.length ? {} : { notice: "Lab의 공개 내용만으로는 답할 수 없는 질문입니다. 가까운 내용을 아래에 모았습니다." }) };
    noteQuestion(sentences.length ? "answered" : "unanswerable", Date.now() - arrivedAt);
    if (byMeaning) {
      if (answered.size >= 200) answered.delete(answered.keys().next().value!);
      answered.set(cacheKey, result);
    }
    return result;
  } finally { release(); }
}
