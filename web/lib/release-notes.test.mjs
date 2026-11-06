import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePublishedReleases, releaseCardSvg } from './release-notes-core.mjs';

const now = Date.parse('2026-11-07T00:00:00Z');
const fixture = () => ({ schemaVersion: 1, repository: 'juhyunk0820/lab', releases: [{ version: 'v0.2.0', commit: 'a'.repeat(40), releasedAt: '2026-11-06T23:00:00.000Z', sourceId: 'owner-menu-release-notes', title: '메뉴와 운영 기록 개선', summary: '공개할 요약만 게시합니다.', changes: [{ type: 'changed', text: '관리 메뉴를 오너에게만 표시합니다.' }], releaseUrl: 'https://github.com/juhyunk0820/lab/releases/tag/v0.2.0' }] });

test('published feed projects public fields and keeps a real successful version', () => {
  const source = fixture(); source.token = 'SECRET'; source.releases[0].internalPath = 'PRIVATE';
  const result = validatePublishedReleases(source, now);
  assert.equal(result[0].version, 'v0.2.0'); assert(!JSON.stringify(result).includes('SECRET')); assert(!JSON.stringify(result).includes('PRIVATE'));
});
test('malformed repository, version, time, URL, duplicate or oversized entries fail closed', () => {
  for (const mutate of [s => s.repository = 'other/repo', s => s.releases[0].version = 'v01.2.3', s => s.releases[0].releasedAt = '2027-01-01T00:00:00Z', s => s.releases[0].releaseUrl = 'https://evil.invalid/', s => s.releases.push(s.releases[0]), s => s.releases[0].changes[0].type = 'internal', s => s.releases[0].summary = 'x'.repeat(701), s => s.releases[0].sourceId = '../private']) {
    const source = fixture(); mutate(source); assert.equal(validatePublishedReleases(source, now), null);
  }
});
test('SVG card escapes content and never includes executable elements', () => {
  const release = validatePublishedReleases(fixture(), now)[0]; release.title = '<script>alert(1)</script> & "quoted"';
  const svg = releaseCardSvg(release);
  assert(svg.includes('&lt;script&gt;')); assert(!/<script|foreignObject|href=/i.test(svg)); assert(svg.includes('v0.2.0'));
});
test('missing successful release is an explicit unavailable state without an invented version', () => {
  const svg = releaseCardSvg(null); assert(svg.includes('준비 중')); assert(!svg.includes('v0.1.0')); assert.equal(validatePublishedReleases({}, now), null);
});
