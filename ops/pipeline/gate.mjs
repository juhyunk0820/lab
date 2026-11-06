import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function assertGate(validation, results) {
  assert.ok(['docs', 'source', 'full'].includes(validation), 'Missing or invalid CI plan');
  for (const job of ['plan', 'source']) assert.equal(results[job]?.result, 'success', `${job} did not succeed`);
  for (const job of ['windows', 'containers']) {
    assert.equal(results[job]?.result, validation === 'full' ? 'success' : 'skipped', `${job} does not match the plan`);
  }
  return true;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const results = JSON.parse(process.env.LAB_CI_RESULTS);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Required CI jobs\n\n${Object.entries(results).map(([key, value]) => `- ${key}: ${value.result}`).join('\n')}\n`);
  assertGate(process.env.LAB_CI_VALIDATION, results);
  console.log('PASS: every required job succeeded; skips match the plan.');
}
