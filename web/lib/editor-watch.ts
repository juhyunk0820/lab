import { listCatalog, listPendingAlerts, listServiceChecks, observeService, readAlertSettings, recordAlert } from "./catalog-editor-db";
import { currentFileSha, importableRepository, type RepositorySource } from "./readme-import";
import { alertText, sendAlert } from "./service-alert";
import { answers } from "./service-status";

const SERVICE_MS = 60_000;
const ALERT_RETRY_MS = 5 * 60_000;
const README_MS = 3600_000;
const README_FRESH_MS = 12 * 3600_000;

/** `source` names the import that was compared, so a newer import is never judged by an older answer. */
type ReadmeCheck = { source: string; sha: string | null; triedAt: number; ok: boolean };
type Watch = { started: boolean; readmes: Map<string, ReadmeCheck>; checkingReadmes: Promise<number> | null; alertsAt: number };
// Shared by the background loops and the request handlers, which are built as separate bundles.
const shared = globalThis as typeof globalThis & { [key: symbol]: Watch | undefined };
const watch = shared[Symbol.for("lab.editor-watch")] ??= { started: false, readmes: new Map(), checkingReadmes: null, alertsAt: 0 };

/** Asks every registered service, or only one just saved, and stores the answers for the public site. */
export async function checkServices(only?: string) {
  const targets = (await listServiceChecks()).filter(service => !only || service.id === only);
  await Promise.all(targets.map(async ({ id, url }) => observeService(id, url, await answers(url))));
}

/** The database keeps a message until it is delivered. After a failure the rest wait a few minutes for the webhook to recover. */
export async function deliverAlerts() {
  if (Date.now() < watch.alertsAt) return;
  const settings = await readAlertSettings();
  if (!settings) return;
  for (const alert of await listPendingAlerts()) {
    const delivered = await sendAlert(settings.webhook, alertText(alert));
    await recordAlert(settings.webhook, delivered, alert);
    if (!delivered) { watch.alertsAt = Date.now() + ALERT_RETRY_MS; return; }
  }
}

const sourceKey = (source: RepositorySource) => [source.name, source.path, source.sha, source.importedAt].join("\n");

async function compareReadmes(all: boolean) {
  const imported = (await listCatalog()).flatMap(({ id, draft }) =>
    draft.repository && importableRepository(draft) === draft.repository.name ? [{ id, source: draft.repository }] : []);
  for (const id of watch.readmes.keys()) if (!imported.some(item => item.id === id)) watch.readmes.delete(id);
  const due = imported.filter(({ id, source }) => {
    const last = watch.readmes.get(id);
    return all || !last?.ok || last.source !== sourceKey(source) || Date.now() - last.triedAt > README_FRESH_MS;
  }).sort((a, b) => (watch.readmes.get(a.id)?.triedAt ?? 0) - (watch.readmes.get(b.id)?.triedAt ?? 0));
  let failed = 0;
  for (const { id, source } of due) {
    // GitHub is unreachable or refuses more requests; the next round starts with the ones not asked yet.
    if (failed === 3) break;
    const check = { source: sourceKey(source), triedAt: Date.now() };
    try {
      watch.readmes.set(id, { ...check, sha: await currentFileSha(source.name, source.path), ok: true });
    } catch {
      watch.readmes.set(id, { ...check, sha: null, ok: false });
      failed++;
    }
  }
  return failed;
}

/** One unauthenticated request per imported project, to see whether its file changed on GitHub since the import. Returns how many went unanswered. */
export function checkReadmes(all = true) {
  return watch.checkingReadmes ??= compareReadmes(all).finally(() => { watch.checkingReadmes = null; });
}

/** Compared with the draft at the time of asking, so importing again clears the notice at once. */
export function readmeChanged(id: string, source: RepositorySource | undefined) {
  const last = watch.readmes.get(id);
  return Boolean(source && last?.sha && last.source === sourceKey(source) && last.sha !== source.sha);
}

/** Runs in the editor process only. Each loop has its own clock, and a failed round waits for the next one. */
export function startEditorWatch() {
  if (watch.started) return;
  watch.started = true;
  const repeat = (run: () => Promise<unknown>, first: number, every: number) => {
    const round = async () => { await run().catch(() => {}); setTimeout(round, every).unref(); };
    setTimeout(round, first).unref();
  };
  repeat(() => checkServices(), 3_000, SERVICE_MS);
  repeat(deliverAlerts, 10_000, SERVICE_MS);
  repeat(() => checkReadmes(false), 15_000, README_MS);
}
