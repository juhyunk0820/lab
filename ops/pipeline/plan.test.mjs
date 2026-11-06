import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { assertGate } from './gate.mjs';
import { classifyPaths, collectChanges, createPlan } from './plan.mjs';
import { loadProfile, validateProfile } from './profile.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const profile = loadProfile('lab', root);
const sha = 'a'.repeat(40);
const metadata = { commit: sha, runId: '12345678901', runAttempt: '2', repository: 'juhyunk0820/lab', event: 'push', ref: 'refs/heads/main' };
const plan = (kind, overrides = {}, force = false) => createPlan(profile, { ...metadata, ...overrides }, { kind }, force);

test('one profile provides the exact shared CI/CD identity and rejects unsupported or unsafe configuration', () => {
  assert.equal(profile.workflow, 'lab-ci.yml');
  assert.equal(profile.context, 'web');
  assert.equal(profile.adapter, 'lab-desktop');
  for (const change of [{ version: 2 }, { id: '../lab' }, { context: '../web' }, { image: 'image; command' }, { workflow: '../ci.yml' }, { platform: 'linux/arm64' }, { adapter: 'unknown' }, { extra: true }, { branches: { development: 'main', production: 'main' } }]) {
    assert.throws(() => validateProfile({ ...profile, ...change }));
  }
  assert.throws(() => loadProfile('../lab', root));
});

test('only the shared documentation/capture allowlist skips application and native/container checks', () => {
  const docs = ['README.md', 'web/README.md', 'ops/README.md', 'ops/db/README.md', 'docs/guide.md', 'docs/design/screen.png', 'docs/demo.html', 'docs/demo.css', '.github/ISSUE_TEMPLATE/bug.yml', '.github/PULL_REQUEST_TEMPLATE.md', '.github/pull_request_template.md', '.github/PULL_REQUEST_TEMPLATE/change.md'];
  assert.equal(classifyPaths(docs, profile), 'docs');
  for (const code of ['web/app/page.tsx', 'web/content/public.json', 'ops/ci/run.sh', 'ops/pipeline/documentation-paths.json', '.github/workflows/lab-ci.yml', '.github/ISSUE_TEMPLATE/nested/code.js', 'compose.dev.yaml', 'AGENTS.md']) {
    assert.equal(classifyPaths([...docs, code], profile), 'code', code);
  }
  for (const unknown of ['docs/tool.sh', 'docs/script.mjs', 'docs/data.json', 'README.txt', 'unknown/app.ts', 'docs/UPPER.PNG', '../README.md', '/docs/readme.md', 'docs//x.md', 'docs/./x.md', 'docs/../x.md', 'docs\\x.md', 'docs/a\nb.md', '', null]) {
    assert.equal(classifyPaths([...docs, unknown], profile), 'unknown', String(unknown));
  }
  assert.equal(classifyPaths([], profile), 'unknown');
  assert.equal(classifyPaths(null, profile), 'unknown');
  assert.equal(classifyPaths(Array(50_001).fill('README.md'), profile), 'unknown');
});

test('main documentation plan is a run-bound boolean no-deploy decision, not a missing image', () => {
  assert.deepEqual(plan('docs'), {
    version: 1, project: 'lab', repository: 'juhyunk0820/lab', workflow: '.github/workflows/lab-ci.yml',
    commit: sha, runId: metadata.runId, runAttempt: '2', event: 'push', ref: 'refs/heads/main',
    changeKind: 'docs', validation: 'docs', deploy: false, imageArtifact: null, reason: 'documentation-only',
  });
  assert.equal(typeof JSON.parse(JSON.stringify(plan('docs'))).deploy, 'boolean');
});

test('code and uncertain main changes require the full exact-SHA image; feature pushes can remain light', () => {
  for (const kind of ['code', 'unknown', undefined, 'unrecognized']) {
    const value = plan(kind);
    assert.equal(value.validation, 'full');
    assert.equal(value.deploy, true);
    assert.equal(value.imageArtifact, `lab-web-${sha}`);
  }
  assert.equal(plan('code', { ref: 'refs/heads/feat/ui' }).validation, 'source');
  assert.equal(plan('code', { ref: 'refs/heads/feat/ui' }).imageArtifact, null);
  assert.equal(plan('unknown', { ref: 'refs/heads/feat/ui' }).validation, 'full');
  assert.equal(plan('docs', {}, true).validation, 'full');
  assert.equal(plan('docs', {}, true).deploy, true);
});

test('develop candidate, pull request, fork and dispatch never become an automatic production deployment', () => {
  const candidate = plan('code', { ref: 'refs/heads/develop' });
  assert.equal(candidate.validation, 'full'); assert.equal(candidate.deploy, false);
  assert.equal(candidate.imageArtifact, `lab-web-${sha}`);
  for (const overrides of [{ event: 'pull_request', ref: 'refs/pull/2/merge' }, { event: 'workflow_dispatch' }, { repository: 'someone/fork' }, { ref: 'refs/heads/release' }]) {
    const value = plan('code', overrides);
    assert.equal(value.validation, 'full'); assert.equal(value.deploy, false); assert.equal(value.imageArtifact, null);
  }
  for (const overrides of [{ commit: 'ABC' }, { runId: '0' }, { runAttempt: '2\noutput=evil' }, { event: 'pull_request_target' }, { ref: 'refs/heads/../../main' }]) assert.throws(() => plan('docs', overrides));
  assert.throws(() => plan('docs', {}, 'false'));
});

test('aggregate gate rejects failures, cancellations, missing results and unplanned skips', () => {
  const full = Object.fromEntries(['plan', 'source', 'windows', 'containers'].map(job => [job, { result: 'success' }]));
  assert.equal(assertGate('full', full), true);
  for (const job of Object.keys(full)) for (const result of ['failure', 'cancelled', 'skipped', undefined]) assert.throws(() => assertGate('full', { ...full, [job]: { result } }));
  for (const mode of ['docs', 'source']) {
    const light = { ...full, windows: { result: 'skipped' }, containers: { result: 'skipped' } };
    assert.equal(assertGate(mode, light), true);
    assert.throws(() => assertGate(mode, { ...light, source: { result: 'failure' } }));
    assert.throws(() => assertGate(mode, { ...light, windows: { result: 'success' } }));
  }
  assert.throws(() => assertGate('', full));
  assert.throws(() => assertGate('full', {}));
});

test('real local Git graph covers push, first feature push, merge effect, renamed source and uncertain history', async () => {
  // Synthetic commit objects live only in this disposable fixture repository.
  // No commit, fetch, remote or production operation touches the Lab checkout.
  const directory = await mkdtemp(join(tmpdir(), 'lab-pipeline-git-'));
  const fixtureEnv = { ...process.env, GIT_AUTHOR_NAME: 'CI fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'CI fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' };
  const git = (args, input) => execFileSync('git', args, { cwd: directory, env: fixtureEnv, input, windowsHide: true, maxBuffer: 16 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
  const text = args => git(args).toString('utf8').trim();
  const head = commit => git(['update-ref', 'HEAD', commit]);
  async function put(path, value) { await mkdir(dirname(join(directory, path)), { recursive: true }); await writeFile(join(directory, path), value); }
  function commit(parents = []) {
    git(['add', '--all']);
    const tree = text(['write-tree']);
    const value = git(['commit-tree', tree, ...parents.flatMap(parent => ['-p', parent])], 'Synthetic CI graph fixture\n').toString('utf8').trim();
    head(value); return value;
  }
  function detect(value, before, overrides = {}, payloadOverrides = {}) {
    head(value);
    const meta = { ...metadata, commit: value, ...overrides };
    const payload = { before, after: value, ref: meta.ref, repository: { full_name: meta.repository }, ...payloadOverrides };
    return collectChanges(profile, meta, payload, git);
  }
  try {
    git(['init', '-q', '--initial-branch=main']); git(['config', 'core.autocrlf', 'false']);
    await put('README.md', 'base\n'); await put('web/app/page.tsx', 'source\n');
    const base = commit();
    await put('docs/capture.png', 'synthetic filename fixture');
    const docs = commit([base]);
    assert.equal(detect(docs, base).kind, 'docs');
    assert.equal(detect(docs, base, {}, { forced: true }).kind, 'unknown');
    await put('README.md', 'documentation PR\n');
    const prHead = commit([docs]);
    await put('web/app/page.tsx', 'merge resolution also changed source\n');
    const merged = commit([docs, prHead]);
    const prMeta = { ...metadata, commit: merged, event: 'pull_request', ref: 'refs/pull/2/merge' };
    const prPayload = { pull_request: { base: { sha: docs }, head: { sha: prHead } } };
    assert.equal(collectChanges(profile, prMeta, prPayload, git).kind, 'code', 'classify tested merge effect, not just PR head paths');
    assert.equal(collectChanges(profile, prMeta, { pull_request: { base: { sha: base }, head: { sha: prHead } } }, git).kind, 'unknown');
    git(['update-ref', 'refs/remotes/origin/develop', docs]);
    assert.equal(detect(merged, '0'.repeat(40), { ref: 'refs/heads/feat/new' }).kind, 'code');
    assert.equal(detect(merged, '0'.repeat(40)).kind, 'unknown', 'new production history is never assumed documentation-only');
    await rm(join(directory, 'web/app/page.tsx')); await put('docs/moved-page.md', 'merge resolution also changed source\n');
    const renamed = commit([merged]);
    assert.equal(detect(renamed, merged).kind, 'code', 'deleted source still counts when moved into docs');
    assert.equal(detect(docs, renamed).kind, 'unknown', 'nonancestor force push falls back to full');
    assert.equal(detect(docs, docs).kind, 'unknown', 'empty diff is not an affirmative documentation decision');
    assert.equal(detect(docs, base, {}, { after: renamed }).kind, 'unknown');
    assert.equal(collectChanges(profile, metadata, {}, git).kind, 'unknown', 'checkout mismatch');
    assert.equal(collectChanges(profile, { ...metadata, commit: docs }, {}, () => { throw Error('git unavailable'); }).kind, 'unknown');
    const malformed = args => args[0] === 'diff' ? Buffer.from('docs/x.md') : git(args);
    assert.equal(collectChanges(profile, { ...metadata, commit: docs }, { before: base, after: docs, ref: metadata.ref, repository: { full_name: metadata.repository } }, malformed).kind, 'unknown');
  } finally {
    const cleanup = resolve(directory);
    assert.equal(dirname(cleanup), resolve(tmpdir())); assert.ok(basename(cleanup).startsWith('lab-pipeline-git-'));
    await rm(cleanup, { recursive: true, force: true });
  }
});

test('workflow entry keeps the always-present gate, cancellation policy and parallel OS dependencies', async () => {
  const entry = await readFile(join(root, '.github/workflows/lab-ci.yml'), 'utf8');
  const shared = await readFile(join(root, '.github/workflows/project-ci.yml'), 'utf8');
  assert.match(entry, /name: Lab CI gate/); assert.match(entry, /cancel-in-progress: true/);
  assert.match(entry, /uses: \.\/\.github\/workflows\/project-ci\.yml/);
  assert.ok(!/^\s*(?:paths|paths-ignore):/m.test(entry), 'path filters would omit required checks');
  assert.match(shared, /workflow_call:/);
  const windows = shared.split('\n  windows:\n')[1].split('\n  containers:\n')[0];
  const source = shared.split('\n  source:\n')[1].split('\n  windows:\n')[0];
  assert.match(windows, /needs: plan/); assert.match(source, /needs: plan/);
  assert.ok(!windows.includes('needs: source') && !source.includes('needs: windows'));
  assert.match(windows, /ops\/release\/tests\/Test-DeliveryPolicy\.ps1/);
  assert.ok(!/self-hosted|secrets: inherit|pull_request_target/.test(entry + shared));
});
