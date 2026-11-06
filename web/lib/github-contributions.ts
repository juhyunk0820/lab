import 'server-only';
import { readFile, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { validateContributionSnapshot, CONTRIBUTION_STALE_MS, type ContributionSnapshot } from './github-contributions-core.mjs';

export type ContributionResult = { status: 'ready' | 'stale'; calendar: ContributionSnapshot } | { status: 'unavailable' };

// The host uses its own public-only credential. The web reads only an aggregate export
// beside the already mounted events snapshot, never the credential or Docker socket.
export async function getGitHubContributions(): Promise<ContributionResult> {
  const eventsPath = process.env.LAB_LOG_SNAPSHOT;
  if (!eventsPath || !isAbsolute(eventsPath)) return { status: 'unavailable' };
  const path = join(dirname(eventsPath), 'github-contributions.json');
  try {
    if ((await stat(path)).size > 64 * 1024) return { status: 'unavailable' };
    const raw = await readFile(path, 'utf8');
    if (Buffer.byteLength(raw) > 64 * 1024) return { status: 'unavailable' };
    const calendar = validateContributionSnapshot(JSON.parse(raw));
    if (!calendar) return { status: 'unavailable' };
    return { status: Date.now() - Date.parse(calendar.collectedAt) > CONTRIBUTION_STALE_MS ? 'stale' : 'ready', calendar };
  } catch { return { status: 'unavailable' }; }
}
