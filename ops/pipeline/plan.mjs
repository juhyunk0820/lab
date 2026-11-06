import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadProfile, shaPattern, validateProfile } from './profile.mjs';

const zero = '0'.repeat(40);
// Case-sensitive regular expressions, shared with the host's independent diff check.
const documentationPolicy = JSON.parse(readFileSync(new URL('./documentation-paths.json', import.meta.url), 'utf8'));
assert.equal(documentationPolicy.version, 1);
const documentationPaths = documentationPolicy.patterns.map(pattern => new RegExp(pattern));
export function classifyPaths(paths, profile) {
  if (!Array.isArray(paths) || paths.length === 0 || paths.length > 50_000) return 'unknown';
  let code = false;
  for (const path of paths) {
    if (typeof path !== 'string' || !path || path.length > 4096 || /[\\:\x00-\x1f\x7f]/.test(path) || path.startsWith('/') || path.split('/').some(part => !part || part === '.' || part === '..')) return 'unknown';
    if (documentationPaths.some(pattern => pattern.test(path))) continue;
    if (path.startsWith(`${profile.context}/`) || path.startsWith('ops/') || path.startsWith('.github/') || ['AGENTS.md', '.gitignore', '.gitattributes', '.dockerignore'].includes(path) || /^compose(?:\.[a-z0-9-]+)?\.ya?ml$/.test(path)) code = true;
    else return 'unknown';
  }
  return code ? 'code' : 'docs';
}

function defaultGit(args) {
  return execFileSync('git', args, { timeout: 30_000, maxBuffer: 16 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
}
export function collectChanges(profile, meta, payload, git = defaultGit) {
  const text = args => new TextDecoder('utf-8', { fatal: true }).decode(git(args)).trim();
  try {
    if (text(['rev-parse', 'HEAD']) !== meta.commit) return { kind: 'unknown' };
    let base;
    if (meta.event === 'pull_request') {
      base = payload?.pull_request?.base?.sha;
      const head = payload?.pull_request?.head?.sha;
      if (!shaPattern.test(base ?? '') || !shaPattern.test(head ?? '')) return { kind: 'unknown' };
      // Classify the actual merge effect, including resolutions, not a truncated API file list.
      if (text(['show', '-s', '--format=%P', meta.commit]) !== `${base} ${head}`) return { kind: 'unknown' };
    } else if (meta.event === 'push') {
      if (payload?.after !== meta.commit || payload?.ref !== meta.ref || payload?.repository?.full_name !== meta.repository || payload?.deleted || payload?.forced) return { kind: 'unknown' };
      base = payload.before;
      if (base === zero && meta.ref.startsWith('refs/heads/feat/')) {
        // A first feature push compares every feature change to the known development base.
        base = text(['merge-base', `refs/remotes/origin/${profile.branches.development}`, meta.commit]);
      }
      if (!shaPattern.test(base ?? '') || base === zero) return { kind: 'unknown' };
      git(['merge-base', '--is-ancestor', base, meta.commit]);
    } else return { kind: 'unknown' };
    const bytes = git(['diff', '--name-only', '--no-renames', '--no-ext-diff', '--no-textconv', '-z', base, meta.commit, '--']);
    const names = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (names && !names.endsWith('\0')) return { kind: 'unknown' };
    return { kind: classifyPaths(names ? names.slice(0, -1).split('\0') : [], profile) };
  } catch { return { kind: 'unknown' }; }
}

export function createPlan(profile, meta, changes, forceFull = false) {
  validateProfile(profile);
  assert.match(meta.commit, shaPattern);
  assert.match(meta.runId, /^[1-9][0-9]*$/); assert.match(meta.runAttempt, /^[1-9][0-9]*$/);
  assert.match(meta.repository, /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/);
  assert.match(meta.ref, /^refs\/(?:heads|pull)\/[A-Za-z0-9._/-]+$/);
  assert.ok(!meta.ref.includes('..') && !meta.ref.includes('//'));
  assert.ok(['push', 'pull_request', 'workflow_dispatch'].includes(meta.event), 'Unsupported event');
  assert.equal(typeof forceFull, 'boolean');
  const changeKind = ['docs', 'code'].includes(changes?.kind) ? changes.kind : 'unknown';
  const validation = forceFull ? 'full' : changeKind === 'docs' ? 'docs'
    : changeKind === 'code' && meta.event === 'push' && meta.ref.startsWith('refs/heads/feat/') ? 'source' : 'full';
  const publish = validation === 'full' && meta.repository === profile.repository && meta.event === 'push'
    && [profile.branches.development, profile.branches.production].some(branch => meta.ref === `refs/heads/${branch}`);
  const deploy = publish && meta.ref === `refs/heads/${profile.branches.production}`;
  return {
    version: 1, project: profile.id, repository: meta.repository, workflow: `.github/workflows/${profile.workflow}`,
    commit: meta.commit, runId: meta.runId, runAttempt: meta.runAttempt, event: meta.event, ref: meta.ref,
    changeKind, validation, deploy,
    imageArtifact: publish ? `${profile.artifactPrefix}-${meta.commit}` : null,
    reason: validation === 'docs' ? 'documentation-only' : changeKind === 'unknown' ? 'uncertain-changes'
      : forceFull ? 'full-validation-requested' : validation === 'source' ? 'feature-source-checks' : 'code-change',
  };
}

export function runPlanner(env = process.env) {
  assert.ok(env.GITHUB_ACTIONS === 'true' && env.RUNNER_ENVIRONMENT === 'github-hosted' && env.RUNNER_OS === 'Linux' && env.RUNNER_ARCH === 'X64', 'Only GitHub-hosted Linux x64 is supported');
  const profile = loadProfile(env.LAB_CI_PROJECT);
  const meta = { commit: env.GITHUB_SHA, runId: env.GITHUB_RUN_ID, runAttempt: env.GITHUB_RUN_ATTEMPT, repository: env.GITHUB_REPOSITORY, event: env.GITHUB_EVENT_NAME, ref: env.GITHUB_REF };
  let payload;
  try { payload = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')); } catch { /* Failed detection means full validation. */ }
  assert.ok(['true', 'false'].includes(env.LAB_CI_FORCE_FULL), 'Invalid full-check input');
  const plan = createPlan(profile, meta, collectChanges(profile, meta, payload), env.LAB_CI_FORCE_FULL === 'true');
  const directory = join(env.RUNNER_TEMP, `lab-ci-plan-${meta.runId}-${meta.runAttempt}`);
  mkdirSync(directory, { mode: 0o700 });
  writeFileSync(join(directory, 'plan.json'), `${JSON.stringify(plan, null, 2)}\n`, { flag: 'wx', mode: 0o644 });
  const outputs = { project: profile.id, validation: plan.validation, deploy: String(plan.deploy), publish: String(plan.imageArtifact !== null),
    image_artifact: plan.imageArtifact ?? '', plan_artifact: `${profile.artifactPrefix}-plan-${meta.commit}` };
  appendFileSync(env.GITHUB_OUTPUT, Object.entries(outputs).map(([key, value]) => `${key}=${value}\n`).join(''));
  appendFileSync(env.GITHUB_STEP_SUMMARY, `### ${profile.id} CI plan\n\nValidation: **${plan.validation}**; change kind: **${plan.changeKind}**.\n\nProduction deployment: **${plan.deploy ? 'image required after all checks pass' : 'not required'}** (${plan.reason}).\n`);
  console.log(`CI plan: ${plan.validation}; deploy=${plan.deploy}; reason=${plan.reason}`);
  return plan;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) runPlanner();
