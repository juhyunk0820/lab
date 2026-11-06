import { readFile, stat, mkdir, open, rename, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { fetchContributionCalendar } from '../../web/lib/github-contributions-core.mjs';

export async function collectCalendar(tokenPath, outputPath, includeRestricted = false) {
  if (!isAbsolute(tokenPath) || !isAbsolute(outputPath) || resolve(tokenPath) === resolve(outputPath)) throw new Error('Invalid collector paths');
  const tokenStat = await stat(tokenPath);
  if (!tokenStat.isFile() || tokenStat.size > 260 || tokenStat.size < 20) throw new Error('Public credential unavailable');
  const token = (await readFile(tokenPath, 'utf8')).trim();
  const snapshot = await fetchContributionCalendar(token, fetch, Date.now(), includeRestricted);
  const temporary = outputPath + '.' + randomUUID() + '.tmp';
  await mkdir(dirname(outputPath), { recursive: true });
  let file;
  try {
    file = await open(temporary, 'wx', 0o644);
    await file.writeFile(JSON.stringify(snapshot) + '\n', 'utf8'); await file.sync();
    await file.close(); file = null;
    await rename(temporary, outputPath);
  } finally { if (file) await file.close(); await unlink(temporary).catch(() => {}); }
  return { status: 'collected', days: snapshot.days.length, total: snapshot.total };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tokenPath, outputPath, ...extra] = process.argv.slice(2);
  try {
    if (extra.length > 1 || (extra.length === 1 && extra[0] !== '--include-restricted-counts')) throw new Error('Unexpected argument');
    const result = await collectCalendar(tokenPath, outputPath, extra[0] === '--include-restricted-counts');
    console.log(JSON.stringify(result));
  } catch { console.error('Public contribution collection failed; prior snapshot retained.'); process.exitCode = 1; }
}
