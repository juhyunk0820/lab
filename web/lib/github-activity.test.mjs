import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    return next(specifier, context);
  },
});
const { fetchGitHubActivity, createGitHubActivityLoader, ACTIVITY_CACHE_MS, ACTIVITY_FAILURE_CACHE_MS } = await import("./github-activity-core.ts");
hook.deregister();

const now = Date.parse("2026-11-06T08:00:00Z");
const json = (data, status = 200) => Response.json(data, { status });
function commit(options = {}) {
  return {
    sha: "a".repeat(40),
    author: { login: "juhyunk0820" },
    repository: { full_name: "juhyunk0820/public-project", private: false, visibility: "public", url: "https://untrusted.invalid/" },
    html_url: "https://untrusted.invalid/commit/forged",
    commit: { author: { name: "Not rendered", email: "hidden@example.test", date: "2026-11-05T07:00:00Z" }, committer: { email: "also-hidden@example.test", date: "2026-11-06T07:00:00Z" }, message: "Improve public documentation\nBody is not displayed" },
    ...options,
  };
}

function fixture(items = [commit()], metadata = { full_name: "juhyunk0820/public-project", private: false, visibility: "public" }) {
  const calls = [];
  return {
    calls,
    fetcher: async (url, init) => {
      calls.push({ url, init });
      const path = new URL(url).pathname;
      if (path === "/search/commits") return json({ incomplete_results: false, items });
      assert.equal(path, "/repos/juhyunk0820/public-project");
      return typeof metadata === "number" ? json({}, metadata) : json(metadata);
    },
  };
}

test("anonymous search uses authored dates/default-branch public scope and projects only safe public fields", async () => {
  const source = fixture();
  const result = await fetchGitHubActivity(source.fetcher, now);
  assert.equal(result.status, "ready");
  assert.deepEqual(result.items, [{ repository: "juhyunk0820/public-project", title: "Improve public documentation", authoredAt: "2026-11-05T07:00:00.000Z", url: `https://github.com/juhyunk0820/public-project/commit/${"a".repeat(40)}` }]);
  assert(!JSON.stringify(result).includes("email") && !JSON.stringify(result).includes("example.test"));
  const query = new URL(source.calls[0].url);
  assert.equal(query.hostname, "api.github.com");
  assert.match(query.searchParams.get("q"), /^author:juhyunk0820 is:public author-date:>=/);
  assert.equal(query.searchParams.get("sort"), "author-date");
  assert.equal(query.searchParams.get("per_page"), "5");
  assert.equal(source.calls.length, 2);
  for (const { url, init } of source.calls) {
    assert.equal(new URL(url).origin, "https://api.github.com");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert(init.signal instanceof AbortSignal);
    assert(!Object.keys(init.headers).some(key => /authorization|cookie/i.test(key)));
  }
});

test("other authors, private/unverified repositories, excluded project and unsafe SHAs are never queried or returned", async () => {
  const items = [
    commit({ author: { login: "someone-else" } }),
    commit({ author: null }),
    commit({ repository: { full_name: "owner/private-project", private: true } }),
    commit({ repository: { full_name: "owner/unverified-project" } }),
    commit({ repository: { full_name: "juhyunk0820/lab", private: false } }),
    commit({ repository: { full_name: "juhyunk0820/AI_PetDoctor", private: false, visibility: "public" } }),
    commit({ repository: { full_name: "../../internal", private: false } }),
    commit({ sha: "../../forged" }),
  ];
  const source = fixture(items);
  const result = await fetchGitHubActivity(source.fetcher, now);
  assert.equal(result.status, "empty");
  assert.deepEqual(result.items, []);
  assert.equal(source.calls.length, 1);
  assert(!JSON.stringify(result).includes("private-project"));
});

test("email/token-like titles, controls and excluded references do not reach the view; old/future dates are omitted", async () => {
  for (const message of ["Contact person@example.test", `Update ${"ghp_"}${"x".repeat(40)}`, `Set ${"github_pat_"}${"x".repeat(50)}`, "secret=synthetic-placeholder", "Update juhyunk0820/lab deployment"]) {
    const item = commit(); item.commit.message = message;
    assert.equal((await fetchGitHubActivity(fixture([item]).fetcher, now)).status, "empty");
  }
  for (const date of ["2024-01-01T00:00:00Z", "2027-01-01T00:00:00Z", "invalid"]) {
    const item = commit(); item.commit.author.date = date;
    assert.equal((await fetchGitHubActivity(fixture([item]).fetcher, now)).status, "empty");
  }
  const safe = commit(); safe.commit.message = "Visible\u202E title\nnot shown";
  const result = await fetchGitHubActivity(fixture([safe]).fetcher, now);
  assert.equal(result.items[0].title, "Visible  title");
});

test("ordinary public Lab words and design-lab repository names remain visible", async () => {
  const item = commit();
  item.repository.full_name = "juhyunk0820/design-lab";
  item.commit.message = "Lab 소개와 공개 디자인 정리";
  const result = await fetchGitHubActivity(async (url) => new URL(url).pathname === "/search/commits"
    ? json({ incomplete_results: false, items: [item] })
    : json({ full_name: "juhyunk0820/design-lab", private: false, visibility: "public" }), now);
  assert.equal(result.status, "ready");
  assert.equal(result.items[0].repository, "juhyunk0820/design-lab");
  assert.equal(result.items[0].title, "Lab 소개와 공개 디자인 정리");
});

test("sorts by authored time, deduplicates SHAs, bounds to five, checks each repository once", async () => {
  const items = Array.from({ length: 8 }, (_, index) => {
    const item = commit({ sha: String(index + 1).repeat(40) });
    item.commit.author.date = `2026-11-0${index % 5 + 1}T00:00:00Z`;
    return item;
  });
  items.push(items[0]);
  const source = fixture(items);
  const result = await fetchGitHubActivity(source.fetcher, now);
  assert.equal(result.items.length, 5);
  assert.equal(new Set(result.items.map(item => item.url)).size, 5);
  assert(result.items.every((item, i) => i === 0 || item.authoredAt <= result.items[i - 1].authoredAt));
  assert.equal(source.calls.length, 2);
});

test("current repository checks remove private/deleted/index-stale records without exposing names", async () => {
  for (const metadata of [404, 410, { full_name: "juhyunk0820/public-project", private: true }, { full_name: "juhyunk0820/public-project", private: false, visibility: "private" }, { full_name: "other/repository", private: false }]) {
    const result = await fetchGitHubActivity(fixture(undefined, metadata).fetcher, now);
    assert.equal(result.status, "empty");
    assert.deepEqual(result.items, []);
  }
});

test("successful empty data is different from rate limit, incomplete, malformed and failed data", async () => {
  assert.equal((await fetchGitHubActivity(fixture([]).fetcher, now)).status, "empty");
  for (const fetcher of [
    async () => json({}, 403),
    async () => json({}, 429),
    async () => json({ incomplete_results: true, items: [] }),
    async () => json({ unexpected: [] }),
    async () => new Response("not json", { headers: { "Content-Type": "application/json" } }),
    async () => { throw new Error("internal detail that must not appear"); },
    fixture(undefined, 500).fetcher,
  ]) {
    const result = await fetchGitHubActivity(fetcher, now);
    assert.deepEqual(result, { status: "unavailable", items: [], checkedAt: "2026-11-06T08:00:00.000Z" });
  }
});

test("response size and request/body timeout bound failures even if the fetcher ignores abort", { timeout: 2000 }, async () => {
  const oversized = async () => new Response("{}", { headers: { "Content-Type": "application/json", "Content-Length": "800000" } });
  assert.equal((await fetchGitHubActivity(oversized, now)).status, "unavailable");
  const chunked = async () => new Response(" ".repeat(800000), { headers: { "Content-Type": "application/json" } });
  assert.equal((await fetchGitHubActivity(chunked, now)).status, "unavailable");
  let signal;
  const hanging = async (_url, init) => { signal = init.signal; return new Promise(() => {}); };
  assert.equal((await fetchGitHubActivity(hanging, now, 20)).status, "unavailable");
  assert(signal.aborted);
  const stalledBody = async () => new Response(new ReadableStream({ start() {} }), { headers: { "Content-Type": "application/json" } });
  assert.equal((await fetchGitHubActivity(stalledBody, now, 20)).status, "unavailable");
});

test("single-flight fresh cache expires before refresh; privacy changes and failures never serve stale commits", async () => {
  let time = now;
  let mode = "public";
  let requests = 0;
  const source = fixture();
  const load = createGitHubActivityLoader({ now: () => time, fetcher: async (url, init) => {
    requests++;
    if (mode === "failed") return json({}, 403);
    if (new URL(url).pathname.startsWith("/repos/") && mode === "private") return json({}, 404);
    return source.fetcher(url, init);
  } });
  const first = await Promise.all([load(), load(), load()]);
  assert(first.every(result => result.status === "ready"));
  assert.equal(requests, 2);
  time += ACTIVITY_CACHE_MS - 1;
  assert.equal((await load()).status, "ready");
  assert.equal(requests, 2);
  mode = "private"; time++;
  assert.equal((await load()).status, "empty");
  assert.equal(requests, 4);
  mode = "failed"; time += ACTIVITY_CACHE_MS;
  assert.equal((await load()).status, "unavailable");
  assert.equal(requests, 5);
  assert.equal((await load()).items.length, 0);
  assert.equal(requests, 5);
  mode = "public"; time += ACTIVITY_FAILURE_CACHE_MS;
  assert.equal((await load()).status, "ready");
  assert.equal(requests, 7);
});
