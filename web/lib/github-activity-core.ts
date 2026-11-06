import "server-only";

export const GITHUB_ACCOUNT = "juhyunk0820";
export const GITHUB_PROFILE_URL = `https://github.com/${GITHUB_ACCOUNT}`;
export const ACTIVITY_CACHE_MS = 5 * 60_000;
export const ACTIVITY_FAILURE_CACHE_MS = 60_000;
export const GITHUB_REQUEST_TIMEOUT_MS = 1400;
const WINDOW_MS = 365 * 24 * 60 * 60_000;
const MAX_ITEMS = 5;
const MAX_BODY_BYTES = 768_000;
// Public availability does not grant permission to feature client-related repositories.
const EXCLUDED_REPOSITORIES = new Set([`${GITHUB_ACCOUNT}/lab`, `${GITHUB_ACCOUNT}/ai_petdoctor`]);

export type GitHubCommitSummary = Readonly<{
  repository: string;
  title: string;
  authoredAt: string;
  url: string;
}>;
export type GitHubActivityResult = Readonly<{
  status: "ready" | "empty" | "unavailable";
  items: readonly GitHubCommitSummary[];
  checkedAt: string;
}>;
type PublicFetch = (url: string, init: RequestInit) => Promise<Response>;
type Candidate = GitHubCommitSummary & { sha: string };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function repositoryName(value: unknown): string | null {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/.test(value)) return null;
  const [owner, name] = value.split("/");
  if (name === "." || name === ".." || EXCLUDED_REPOSITORIES.has(`${owner}/${name}`.toLowerCase())) return null;
  if (sensitiveText(value)) return null;
  return value;
}

function sensitiveText(value: string) {
  return /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(value)
    || /(?:github_pat_|gh[pousr]_)[A-Za-z0-9_]+/i.test(value)
    || /\b(?:bearer\s+\S+|(?:token|password|secret|api[_-]?key)\s*[:=]\s*\S+)/i.test(value)
    || /\bjuhyunk0820\/(?:lab|ai_petdoctor)(?![A-Za-z0-9_.-])/i.test(value);
}

function candidate(value: unknown, now: number): Candidate | null {
  const item = record(value);
  const repository = record(item?.repository);
  const author = record(item?.author);
  const commit = record(item?.commit);
  const commitAuthor = record(commit?.author);
  const name = repositoryName(repository?.full_name);
  const sha = item?.sha;
  const authoredAt = commitAuthor?.date;
  const message = commit?.message;
  if (!name || repository?.private !== false || (repository.visibility !== undefined && repository.visibility !== "public")) return null;
  if (typeof author?.login !== "string" || author.login.toLowerCase() !== GITHUB_ACCOUNT) return null;
  if (typeof sha !== "string" || !/^[a-f0-9]{40}$/i.test(sha) || typeof authoredAt !== "string" || typeof message !== "string") return null;
  const timestamp = Date.parse(authoredAt);
  if (!Number.isFinite(timestamp) || timestamp > now || timestamp < now - WINDOW_MS) return null;
  const firstLine = message.split(/\r?\n/, 1)[0].normalize("NFKC").replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, " ").trim();
  if (!firstLine || sensitiveText(firstLine)) return null;
  const title = Array.from(firstLine).slice(0, 120).join("");
  return { repository: name, sha: sha.toLowerCase(), title, authoredAt: new Date(timestamp).toISOString(), url: `https://github.com/${name}/commit/${sha.toLowerCase()}` };
}

async function limitedJson(response: Response) {
  const length = response.headers.get("content-length");
  if (length && Number(length) > MAX_BODY_BYTES) throw new Error("Oversized public response");
  if (!/application\/(?:[a-z0-9.+-]*\+)?json/i.test(response.headers.get("content-type") ?? "")) throw new Error("Unexpected public response");
  if (!response.body) throw new Error("Missing public response");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new Error("Oversized public response"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

async function publicRequest(url: string, fetcher: PublicFetch, timeoutMs: number) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetcher(url, {
          method: "GET", cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal,
          headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2026-03-10", "User-Agent": "PublicActivityWidget", "Cache-Control": "no-cache" },
        });
        return { status: response.status, data: response.status === 200 ? await limitedJson(response) : null };
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error("Public request timed out")); }, timeoutMs);
      }),
    ]);
  } finally { if (timer) clearTimeout(timer); }
}

/** No credentials, private API, response body logging, or caller-supplied URLs. */
export async function fetchGitHubActivity(
  fetcher: PublicFetch = fetch,
  now = Date.now(),
  timeoutMs = GITHUB_REQUEST_TIMEOUT_MS,
): Promise<GitHubActivityResult> {
  const checkedAt = new Date(now).toISOString();
  try {
    const search = new URL("https://api.github.com/search/commits");
    const start = new Date(now - WINDOW_MS).toISOString().slice(0, 10);
    search.searchParams.set("q", `author:${GITHUB_ACCOUNT} is:public author-date:>=${start}`);
    search.searchParams.set("sort", "author-date");
    search.searchParams.set("order", "desc");
    search.searchParams.set("per_page", String(MAX_ITEMS));
    const response = await publicRequest(search.href, fetcher, timeoutMs);
    const data = record(response.data);
    if (response.status !== 200 || !data || !Array.isArray(data.items) || data.incomplete_results !== false) throw new Error("Public search unavailable");
    const seen = new Set<string>();
    const candidates = data.items.map((item) => candidate(item, now)).filter((item): item is Candidate => item !== null)
      .sort((a, b) => b.authoredAt.localeCompare(a.authoredAt) || a.url.localeCompare(b.url))
      .filter((item) => { if (seen.has(item.sha)) return false; seen.add(item.sha); return true; }).slice(0, MAX_ITEMS);
    // Do not trust an old search index for a repository's present visibility.
    const repositories = [...new Set(candidates.map((item) => item.repository))];
    const visibility = await Promise.all(repositories.map(async (name) => {
      const result = await publicRequest(`https://api.github.com/repos/${name}`, fetcher, timeoutMs);
      if (result.status === 404 || result.status === 410) return [name, false] as const;
      const metadata = record(result.data);
      if (result.status !== 200 || !metadata) throw new Error("Public visibility check unavailable");
      return [name, metadata.private === false && (metadata.visibility === undefined || metadata.visibility === "public") && repositoryName(metadata.full_name)?.toLowerCase() === name.toLowerCase()] as const;
    }));
    const publicRepositories = new Map(visibility);
    const items = candidates.filter((item) => publicRepositories.get(item.repository)).map(({ repository, title, authoredAt, url }) => ({ repository, title, authoredAt, url }));
    return { status: items.length ? "ready" : "empty", items, checkedAt };
  } catch {
    return { status: "unavailable", items: [], checkedAt };
  }
}

/** Fresh cache only. Expired results are discarded before refresh, never served stale. */
export function createGitHubActivityLoader(options: { fetcher?: PublicFetch; now?: () => number; timeoutMs?: number } = {}) {
  const clock = options.now ?? Date.now;
  let cached: { value: GitHubActivityResult; startedAt: number; expiresAt: number } | undefined;
  let pending: Promise<GitHubActivityResult> | undefined;
  return async function load(): Promise<GitHubActivityResult> {
    const current = clock();
    if (cached && current >= cached.startedAt && current < cached.expiresAt) return cached.value;
    if (pending) return pending;
    cached = undefined;
    pending = fetchGitHubActivity(options.fetcher ?? fetch, current, options.timeoutMs).then((value) => {
      cached = { value, startedAt: current, expiresAt: current + (value.status === "unavailable" ? ACTIVITY_FAILURE_CACHE_MS : ACTIVITY_CACHE_MS) };
      return value;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}
