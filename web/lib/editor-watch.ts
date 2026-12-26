import { listCatalog, listServiceChecks, observeService, readAlertSettings, recordAlert } from "./catalog-editor-db";
import { currentFileSha, importableRepository } from "./readme-import";
import { alertText, sendAlert } from "./service-alert";
import { answers } from "./service-status";

const SERVICE_MS = 60_000;
const README_MS = 12 * 3600_000;

type Watch = { started: boolean; readmes: Map<string, { path: string; sha: string }>; readmeAt: number };
// Shared by the background loop and the request handlers, which are built as separate bundles.
const shared = globalThis as typeof globalThis & { [key: symbol]: Watch | undefined };
const watch = shared[Symbol.for("lab.editor-watch")] ??= { started: false, readmes: new Map(), readmeAt: 0 };

/** Asks every registered service, or only one just saved, and stores the answers for the public site. */
export async function checkServices(only?: string) {
  const targets = (await listServiceChecks()).filter(service => !only || service.id === only);
  await Promise.all(targets.map(async ({ id, url }) => {
    const text = alertText(await observeService(id, url, await answers(url)));
    const settings = text ? await readAlertSettings() : undefined;
    if (text && settings) await recordAlert(await sendAlert(settings.webhook, text));
  }));
}

/** One unauthenticated request per imported project, to see whether its file changed on GitHub since the import. */
export async function checkReadmes() {
  watch.readmeAt = Date.now();
  for (const { id, draft } of await listCatalog()) {
    const source = draft.repository;
    if (!source || importableRepository(draft) !== source.name) continue;
    const sha = await currentFileSha(source.name, source.path);
    if (sha) watch.readmes.set(id, { path: source.path, sha });
    else watch.readmes.delete(id);
  }
}

/** Compared with the draft at the time of asking, so importing again clears the notice at once. */
export function readmeChanged(id: string, source: { path: string; sha: string } | undefined) {
  const current = watch.readmes.get(id);
  return Boolean(source && current && current.path === source.path && current.sha !== source.sha);
}

/** Runs in the editor process only. A failed round waits for the next one; it never stops the loop. */
export function startEditorWatch() {
  if (watch.started) return;
  watch.started = true;
  const round = async () => {
    await checkServices().catch(() => {});
    if (Date.now() - watch.readmeAt > README_MS) await checkReadmes().catch(() => {});
    setTimeout(round, SERVICE_MS).unref();
  };
  setTimeout(round, 3_000).unref();
}
