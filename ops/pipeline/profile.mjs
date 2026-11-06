import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const projectIdPattern = /^[a-z][a-z0-9-]{0,31}$/;
const namePattern = /^[a-z][a-z0-9-]{0,63}$/;
export const shaPattern = /^[0-9a-f]{40}$/;
function keys(value, expected) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), 'Expected an object');
  assert.deepEqual(Object.keys(value).sort(), [...expected].sort(), 'Unsupported profile fields');
}
function branch(value) {
  assert.equal(typeof value, 'string');
  assert.match(value, /^[A-Za-z0-9][A-Za-z0-9_/-]{0,99}$/);
  assert.ok(!value.includes('..') && !value.includes('//') && !value.endsWith('/') && !value.endsWith('.') && !value.split('/').some(part => part.endsWith('.lock')), 'Unsafe branch');
}
export function validateProfile(value) {
  keys(value, ['version', 'id', 'repository', 'branches', 'workflow', 'artifactPrefix', 'image', 'platform', 'context', 'adapter']);
  assert.equal(value.version, 1, 'Unsupported profile version');
  assert.match(value.id, projectIdPattern);
  assert.match(value.repository, /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/);
  keys(value.branches, ['development', 'production']);
  branch(value.branches.development); branch(value.branches.production);
  assert.notEqual(value.branches.development, value.branches.production);
  assert.match(value.workflow, /^[a-z0-9][a-z0-9-]*\.ya?ml$/);
  assert.match(value.artifactPrefix, namePattern); assert.match(value.image, namePattern);
  assert.equal(value.platform, 'linux/amd64', 'Only the implemented platform is supported');
  assert.match(value.context, /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/);
  assert.equal(value.adapter, 'lab-desktop', 'No adapter is implemented for this profile');
  return value;
}
export function loadProfile(id, root = process.cwd()) {
  assert.match(id, projectIdPattern);
  const value = validateProfile(JSON.parse(readFileSync(resolve(root, 'ops/pipeline/projects', `${id}.json`), 'utf8')));
  assert.equal(value.id, id, 'Profile file and id differ');
  return value;
}

// A fixed, validated tab-delimited interface for the Bash adapter; no shell eval.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  assert.equal(process.argv.length, 3, 'usage: node profile.mjs PROJECT');
  const p = loadProfile(process.argv[2]);
  console.log([p.id, p.image, p.platform, p.context, p.artifactPrefix, p.repository, p.branches.development, p.branches.production, p.adapter].join('\t'));
}
