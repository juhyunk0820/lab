export type ServiceState = "healthy" | "stopped" | "unknown";
export type ServiceCheck = { state: ServiceState; checkedAt: string | null; lastHealthyAt: string | null };

const TTL_MS = 60_000;
const FIRST_WAIT_MS = 1_500;

/**
 * Asks each registered service itself, at most once a minute however many people visit.
 * Results live in this process only: after a restart a service is "unknown" until its first answer.
 */
export function createServiceChecker(get: typeof fetch = fetch, now: () => number = Date.now) {
  type Entry = { state: ServiceState; at: number; healthyAt: number | null; running: Promise<void> | null };
  const entries = new Map<string, Entry>();

  function run(url: string, entry: Entry) {
    entry.running ??= (async () => {
      let healthy = false;
      try {
        const response = await get(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(4_000), headers: { "User-Agent": "lab-web-health" } });
        void response.body?.cancel().catch(() => {});
        healthy = response.status >= 200 && response.status < 400;
      } catch {}
      entry.at = now();
      entry.state = healthy ? "healthy" : "stopped";
      if (healthy) entry.healthyAt = entry.at;
      entry.running = null;
    })();
    return entry.running;
  }

  return async function check(url: string | null): Promise<ServiceCheck> {
    if (!url) return { state: "unknown", checkedAt: null, lastHealthyAt: null };
    let entry = entries.get(url);
    if (!entry) {
      if (entries.size >= 40) entries.clear();
      entry = { state: "unknown", at: 0, healthyAt: null, running: null };
      entries.set(url, entry);
    }
    if (!entry.at || now() - entry.at > TTL_MS) {
      const running = run(url, entry);
      // Only a first check, or one after a long quiet period, holds the page. Otherwise the last result is shown with its time.
      if (!entry.at || now() - entry.at > TTL_MS * 5) {
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([running, new Promise<void>(done => { timer = setTimeout(done, FIRST_WAIT_MS); })]);
        clearTimeout(timer);
      }
    }
    return { state: entry.state, checkedAt: entry.at ? new Date(entry.at).toISOString() : null,
      lastHealthyAt: entry.healthyAt ? new Date(entry.healthyAt).toISOString() : null };
  };
}
