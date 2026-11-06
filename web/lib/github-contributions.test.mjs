import assert from 'node:assert/strict';
import test from 'node:test';
import { contributionWindow, validateContributionSnapshot, fetchContributionCalendar } from './github-contributions-core.mjs';

const now = Date.parse('2026-11-06T12:00:00Z');
const token = 'github_pat_' + 'SyntheticPublicOnly'.repeat(3);
function fixture() {
  const { start, end } = contributionWindow(now);
  const days = Array.from({ length: 365 }, (_, index) => ({ date: new Date(Date.parse(start) + index * 86_400_000).toISOString().slice(0, 10), count: index % 9 === 0 ? 2 : 0, level: index % 9 === 0 ? 2 : 0 }));
  return { version: 1, login: 'juhyunk0820', includesRestricted: false, start, end, collectedAt: new Date(now).toISOString(), total: days.reduce((sum, day) => sum + day.count, 0), days };
}
function upstream(snapshot = fixture()) {
  const weeks = []; const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
  for (let index = 0; index < snapshot.days.length; index += 7) weeks.push({ contributionDays: snapshot.days.slice(index, index + 7).map(day => ({ date: day.date, contributionCount: day.count, contributionLevel: levels[day.level] })) });
  return { data: { user: { login: 'juhyunk0820', contributionsCollection: { restrictedContributionsCount: 0, contributionCalendar: { totalContributions: snapshot.total, weeks } } } } };
}

test('public calendar normalizes 365 ordered UTC days and strips all unrelated data', () => {
  const source = fixture(); source.password = token; source.days[0].repository = 'private/client';
  const result = validateContributionSnapshot(source, now);
  assert.equal(result.days.length, 365); assert.equal(result.start, '2025-11-07'); assert.equal(result.end, '2026-11-06');
  assert(!JSON.stringify(result).includes(token)); assert(!JSON.stringify(result).includes('private/client'));
});

test('invalid dates, duplicate days, mismatched totals, private counts and future exports are rejected', () => {
  for (const mutate of [s => s.days[0].date = '2025-02-31', s => s.days[1].date = s.days[0].date, s => s.total++, s => s.includesRestricted = true, s => s.collectedAt = '2026-11-07T12:00:00Z', s => s.days[2].count = -1, s => s.days[2].level = 4, s => s.days.pop(), s => s.login = 'other']) {
    const source = fixture(); mutate(source); assert.equal(validateContributionSnapshot(source, now), null);
  }
  assert.equal(validateContributionSnapshot(fixture(), now + 8 * 86_400_000), null);
});

test('a verified empty calendar remains distinct from failure and UTC leap-day windows stay contiguous', () => {
  const empty = fixture(); empty.total = 0; empty.days.forEach(day => { day.count = 0; day.level = 0; });
  assert.equal(validateContributionSnapshot(empty, now).total, 0);
  assert.equal(contributionWindow(Date.parse('2024-03-01T00:01:00Z')).start, '2023-03-03');
});

test('official API receives only fixed account, fixed endpoint and the dedicated server credential', async () => {
  const result = await fetchContributionCalendar(token, async (url, init) => {
    assert.equal(url, 'https://api.github.com/graphql'); assert.equal(init.method, 'POST'); assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Bearer ' + token);
    const body = JSON.parse(init.body); assert(body.query.includes('user(login: "juhyunk0820")')); assert(!body.query.includes('repositories('));
    assert(!init.body.includes(token)); assert.equal(body.variables.from, '2025-11-07T00:00:00Z');
    return Response.json(upstream());
  }, now);
  assert.equal(result.total, fixture().total); assert(!JSON.stringify(result).includes(token));
});

test('HTTP/API failures and private/restricted aggregates never become a fake zero calendar', async () => {
  for (const make of [() => Response.json({}, { status: 401 }), () => Response.json({ errors: [{ message: token }] }), () => { const data = upstream(); data.data.user.contributionsCollection.restrictedContributionsCount = 1; return Response.json(data); }, () => { const data = upstream(); data.data.user.login = 'wrong'; return Response.json(data); }, () => new Response('<html>unavailable</html>')]) {
    await assert.rejects(fetchContributionCalendar(token, async () => make(), now), /Calendar unavailable/);
  }
  let calls = 0;
  await assert.rejects(fetchContributionCalendar('ghp_deployment_token', async () => { calls++; return Response.json(upstream()); }, now));
  assert.equal(calls, 0);
});

test('oversized streamed upstream data is bounded before parsing', async () => {
  await assert.rejects(fetchContributionCalendar(token, async () => new Response(' '.repeat(160_001), { headers: { 'Content-Type': 'application/json' } }), now), /Calendar unavailable/);
});

test('owner-approved anonymous restricted counts require an explicit collector opt-in', async () => {
  const data = upstream(); data.data.user.contributionsCollection.restrictedContributionsCount = 10;
  const result = await fetchContributionCalendar(token, async () => Response.json(data), now, true);
  assert.equal(result.includesRestricted, true); assert.equal(result.restricted, 10);
  assert.equal(validateContributionSnapshot(result, now).total, fixture().total);
  assert(!JSON.stringify(result).includes('repository'));
  const invalid = { ...result, restricted: result.total + 1 };
  assert.equal(validateContributionSnapshot(invalid, now), null);
});
