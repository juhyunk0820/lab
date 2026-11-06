// Trusted deployment verifier. No login submission, credential reads or writes.
import assert from 'node:assert/strict';
const base = new URL(process.argv[2]);
const mode = process.argv[3] ?? 'candidate';
assert.equal(base.protocol, 'http:');
assert.equal(base.hostname, '127.0.0.1');
assert.equal(base.pathname, '/');
assert(!base.username && !base.password && !base.search && !base.hash);
assert(['candidate', 'production', 'not-ready'].includes(mode));

async function request(path, options = {}) {
  return fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(8000), ...options });
}
const live = await request('/health/live');
assert.equal(live.status, 200);
assert.match(live.headers.get('cache-control') ?? '', /no-store/);
assert.deepEqual(await live.json(), { status: 'ok', service: 'lab-web' });
const ready = await request('/health/ready');
assert.equal(ready.status, mode === 'not-ready' ? 503 : 200);
assert.deepEqual(await ready.json(), { status: mode === 'not-ready' ? 'not-ready' : 'ready', service: 'lab-web' });
assert.match(ready.headers.get('cache-control') ?? '', /no-store/);

const canaries = ['PRIVATE_PROJECT_CANARY_7E64', 'PRIVATE_NOTE_CANARY_7E64', 'PRIVATE_RELATION_CANARY_7E64'];
const details = new Set();
for (const path of ['/', '/projects', '/blog']) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  const body = await response.text();
  assert(/<main\b/.test(body) && /<h1\b/.test(body), `${path}: expected public content`);
  for (const marker of canaries) assert(!body.includes(marker), `${path}: unpublished fixture leaked`);
  if (path === '/') {
    assert(!body.includes('data-owner-home="true"') && !body.includes('href="/admin"'), 'anonymous home exposes no admin navigation');
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  }
  // This verifier also runs after rollback to the previous image. Layout-specific
  // checks (including category anchors) belong in the release image's CI smoke.
  if (path !== '/') for (const match of body.matchAll(/<a\b[^>]*\bhref="(\/(?:projects|blog)\/[a-z0-9-]+)"/g)) details.add(match[1]);
}
assert([...details].some(path => path.startsWith('/projects/')) && [...details].some(path => path.startsWith('/blog/')), 'published project and story navigation exists');
for (const path of [...details].slice(0, 16)) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  const body = await response.text();
  assert(/<h1\b/.test(body), `${path}: expected detail`);
  for (const marker of canaries) assert(!body.includes(marker), `${path}: unpublished fixture leaked`);
}
for (const path of ['/projects/not-published', '/blog/not-published', '/projects/private-fixture-project', '/blog/private-fixture-note', '/blog/private-project-note', '/missing-page']) {
  assert.equal((await request(path)).status, 404, path);
}
for (const path of ['/admin', '/admin/logs', '/admin/posts/private-draft/preview']) {
  for (const headers of [{}, { 'X-Role': 'owner', Cookie: 'lab_owner_session=unverified-viewer' }]) {
    const response = await request(path, { headers });
    assert([401, 503].includes(response.status), `${path}: must deny anonymous/forged identity`);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    const body = await response.json();
    assert(['OWNER_AUTH_REQUIRED', 'OWNER_AUTH_NOT_CONFIGURED'].includes(body.code));
    assert.deepEqual(Object.keys(body).sort(), ['code', 'login', 'message']);
  }
}
console.log(JSON.stringify({ result: 'passed', mode, checks: 'liveness/readiness/public/404/anonymous/forged-identity' }));
