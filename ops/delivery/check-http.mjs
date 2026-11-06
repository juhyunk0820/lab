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

for (const [path, expected] of [['/', '최근 작업 기록'], ['/projects', '개인 홈랩'], ['/projects/home-lab', '지금까지 확인한 결과'], ['/blog', 'Docker에서 HTTP 응답 확인']]) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  const body = await response.text();
  assert(body.includes(expected), `${path}: expected public content`);
  assert(!body.includes('비공개 초안') && !body.includes('password_hash'), `${path}: private fields`);
}
for (const path of ['/projects/not-published', '/blog/not-published', '/missing-page']) {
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
