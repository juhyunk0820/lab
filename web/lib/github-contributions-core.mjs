// Pure, bounded public-calendar contract. No repository names or credential state is exported.
export const CONTRIBUTION_LOGIN = 'juhyunk0820';
export const CONTRIBUTION_PROFILE = 'https://github.com/juhyunk0820';
export const CONTRIBUTION_STALE_MS = 2 * 60 * 60_000;
const DAY_MS = 86_400_000;
const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const dateNumber = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value ? Date.parse(value + 'T00:00:00Z') : NaN;
const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 10_000_000;

export function contributionWindow(now = Date.now()) {
  const end = new Date(now).toISOString().slice(0, 10);
  const start = new Date(Date.parse(end + 'T00:00:00Z') - 364 * DAY_MS).toISOString().slice(0, 10);
  return { start, end };
}

export function validateContributionSnapshot(input, now = Date.now()) {
  try {
    if (input?.version !== 1 || input.login !== CONTRIBUTION_LOGIN || typeof input.includesRestricted !== 'boolean' || !Array.isArray(input.days) || input.days.length !== 365) return null;
    const restricted = input.restricted ?? 0;
    if (!count(restricted) || input.includesRestricted !== (restricted > 0)) return null;
    const collected = Date.parse(input.collectedAt);
    const start = dateNumber(input.start), end = dateNumber(input.end);
    if (!Number.isFinite(collected) || collected > now + 60_000 || now - collected > 7 * DAY_MS || !Number.isFinite(start) || end - start !== 364 * DAY_MS || input.end !== new Date(collected).toISOString().slice(0, 10)) return null;
    const days = [];
    for (const [index, item] of input.days.entries()) {
      if (dateNumber(item?.date) !== start + index * DAY_MS || !count(item.count) || !Number.isInteger(item.level) || item.level < 0 || item.level > 4 || (item.count === 0) !== (item.level === 0)) return null;
      days.push({ date: item.date, count: item.count, level: item.level });
    }
    const total = days.reduce((sum, day) => sum + day.count, 0);
    if (!count(input.total) || total !== input.total || restricted > total) return null;
    return { version: 1, login: CONTRIBUTION_LOGIN, includesRestricted: restricted > 0, restricted, start: input.start, end: input.end, collectedAt: new Date(collected).toISOString(), total, days };
  } catch { return null; }
}

async function limitedJson(response) {
  if (!/application\/(?:[\w.+-]*\+)?json/i.test(response.headers.get('content-type') ?? '') || !response.body || Number(response.headers.get('content-length') ?? 0) > 160_000) throw new Error('Calendar unavailable');
  const reader = response.body.getReader();
  let length = 0; const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 160_000) { await reader.cancel(); throw new Error('Calendar unavailable'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const part of chunks) { bytes.set(part, offset); offset += part.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Called only by the host collector, with a dedicated public-only fine-grained token. */
export async function fetchContributionCalendar(token, fetcher = fetch, now = Date.now(), includeRestricted = false) {
  if (typeof token !== 'string' || !/^github_pat_[A-Za-z0-9_]{10,240}$/.test(token)) throw new Error('Calendar unavailable');
  const { start, end } = contributionWindow(now);
  const query = 'query PublicLabCalendar($from: DateTime!, $to: DateTime!) { user(login: "juhyunk0820") { login contributionsCollection(from: $from, to: $to) { restrictedContributionsCount contributionCalendar { totalContributions weeks { contributionDays { date contributionCount contributionLevel } } } } } }';
  const controller = new AbortController(); let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetcher('https://api.github.com/graphql', {
          method: 'POST', redirect: 'error', credentials: 'omit', cache: 'no-store', signal: controller.signal,
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'JuhkangLabPublicCalendar' },
          body: JSON.stringify({ query, variables: { from: start + 'T00:00:00Z', to: new Date(now).toISOString() } }),
        });
        if (!response.ok) throw new Error('Calendar unavailable');
        const data = await limitedJson(response);
        const collection = data?.data?.user?.contributionsCollection;
        const restricted = collection?.restrictedContributionsCount;
        if (data.errors?.length || data?.data?.user?.login !== CONTRIBUTION_LOGIN || !count(restricted) || (!includeRestricted && restricted !== 0)) throw new Error('Calendar unavailable');
        const calendar = collection.contributionCalendar;
        if (!Array.isArray(calendar?.weeks) || calendar.weeks.length < 52 || calendar.weeks.length > 54) throw new Error('Calendar unavailable');
        const days = calendar.weeks.flatMap(week => {
          if (!Array.isArray(week?.contributionDays) || week.contributionDays.length > 7) throw new Error('Calendar unavailable');
          return week.contributionDays.map(day => ({ date: day.date, count: day.contributionCount, level: levels.indexOf(day.contributionLevel) }));
        });
        const snapshot = validateContributionSnapshot({ version: 1, login: CONTRIBUTION_LOGIN, includesRestricted: restricted > 0, restricted, start, end, collectedAt: new Date(now).toISOString(), total: calendar.totalContributions, days }, now);
        if (!snapshot) throw new Error('Calendar unavailable');
        return snapshot;
      })(),
      new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('Calendar unavailable')); }, 8000); }),
    ]);
  } finally { clearTimeout(timer); }
}
