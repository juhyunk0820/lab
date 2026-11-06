// Manual browser QA only. Known synthetic credentials; loopback binding; no live account/DB/logs.
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync } from 'node:crypto';
import { spawn } from 'node:child_process';

const root = fileURLToPath(new URL('../../', import.meta.url));
const folder = await mkdtemp(join(tmpdir(), 'lab-console-preview-'));
const credentials = join(folder, 'owner.json');
const snapshot = join(folder, 'events.json');
const salt = randomBytes(32);
const hash = scryptSync('Synthetic-Lab-2026!', salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
await writeFile(credentials, JSON.stringify({ version: 1, username: 'qa-owner', passwordPolicy: { version: 1, minCodePoints: 10, maxCodePoints: 32 }, password: { algorithm: 'scrypt', salt: salt.toString('hex'), hash: hash.toString('hex') } }), { mode: 0o600 });
async function refresh() {
  const now = Date.now();
  await writeFile(snapshot, JSON.stringify({ version: 1, project: 'lab-prod', service: 'web', collectedAt: new Date(now).toISOString(), events: [
    { at: new Date(now - 70_000).toISOString(), level: 'ERROR', event: 'web.unhealthy' },
    { at: new Date(now - 50_000).toISOString(), level: 'INFO', event: 'web.healthy' },
    { at: new Date(now - 20_000).toISOString(), level: 'INFO', event: 'web.ready' },
  ] }));
}
await refresh();
const timer = setInterval(() => refresh().catch(() => {}), 30_000);
// Copy only the reviewed public aggregate, never its token or the live events file.
try { await writeFile(join(folder, 'github-contributions.json'), await readFile(join(process.env.USERPROFILE, '.lab-server/lab-prod/events/github-contributions.json'))); } catch {}
const child = spawn(process.execPath, [resolve(root, 'web/node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '13291'], {
  cwd: resolve(root, 'web'), env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', LAB_OWNER_CREDENTIALS_FILE: credentials, LAB_OWNER_ORIGIN: 'http://localhost:13291', LAB_LOG_SNAPSHOT: snapshot }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
});
child.stdout.on('data', data => process.stdout.write(data));
child.stderr.on('data', () => {});
async function removeFixture() {
  const target = resolve(folder);
  if (!target.startsWith(resolve(tmpdir()) + sep) || !basename(target).startsWith('lab-console-preview-')) throw new Error('Unexpected QA cleanup target');
  await rm(target, { recursive: true, force: true });
}
async function cleanup() { clearInterval(timer); child.kill(); await removeFixture(); }
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await cleanup(); process.exit(0); });
child.once('exit', async code => { clearInterval(timer); await removeFixture(); process.exitCode = code ?? 0; });
console.log('Synthetic owner-console browser QA at http://localhost:13291/login (qa-owner / Synthetic-Lab-2026!). Not a real account.');
