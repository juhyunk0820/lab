import 'server-only';
import { lstat, readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import source from '@/content/releases.json';
import { validatePublishedReleases, type PublishedRelease } from './release-notes-core.mjs';

export const releaseChangeNames = { added: '추가', changed: '개선', fixed: '수정', security: '보호' } as const;
export type SourceRelease = { id: string; date: string; title: string; summary: string; changes: { type: keyof typeof releaseChangeNames; text: string }[] };
export function sourceReleases(): SourceRelease[] { return source.releases as SourceRelease[]; }

export async function publishedReleases(): Promise<{ status: 'ready' | 'unavailable'; releases: PublishedRelease[] }> {
  const logPath = process.env.LAB_LOG_SNAPSHOT;
  if (!logPath || !isAbsolute(logPath)) return { status: 'unavailable', releases: [] };
  const path = join(dirname(logPath), 'lab-releases.json');
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 256 * 1024) throw new Error('Invalid snapshot');
    const raw = await readFile(path, 'utf8');
    if (Buffer.byteLength(raw) > 256 * 1024) throw new Error('Oversized snapshot');
    const releases = validatePublishedReleases(JSON.parse(raw));
    return releases ? { status: 'ready', releases } : { status: 'unavailable', releases: [] };
  } catch { return { status: 'unavailable', releases: [] }; }
}

export function releaseDate(date: string): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(date));
}
