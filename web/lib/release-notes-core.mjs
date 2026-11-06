const repository = 'juhyunk0820/lab';
const kinds = new Set(['added', 'changed', 'fixed', 'security']);
const text = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value);

/** @typedef {{type: 'added'|'changed'|'fixed'|'security', text: string}} ReleaseChange */
/** @typedef {{version: string, commit: string, releasedAt: string, sourceId: string, title: string, summary: string, changes: ReleaseChange[], releaseUrl: string}} PublishedRelease */

/** Project only the explicitly public release fields. No operational object crosses this boundary.
 * @param {unknown} input
 * @param {number} now
 * @returns {PublishedRelease[] | null}
 */
export function validatePublishedReleases(input, now = Date.now()) {
  if (!input || typeof input !== 'object') return null;
  const source = /** @type {any} */ (input);
  if (source.schemaVersion !== 1 || source.repository !== repository || !Array.isArray(source.releases) || source.releases.length > 20) return null;
  const versions = new Set(); const commits = new Set(); const result = [];
  let lastTime = Infinity;
  for (const item of source.releases) {
    if (!item || !/^v(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(item.version) || !/^[0-9a-f]{40}$/.test(item.commit) || versions.has(item.version) || commits.has(item.commit)) return null;
    const time = Date.parse(item.releasedAt);
    if (typeof item.releasedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?Z$/.test(item.releasedAt) || !Number.isFinite(time) || new Date(time).toISOString().slice(0,19) !== item.releasedAt.slice(0,19) || time > now + 300_000 || time > lastTime) return null;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.sourceId) || item.sourceId.length > 64 || !text(item.title, 160) || !text(item.summary, 700) || !Array.isArray(item.changes) || item.changes.length < 1 || item.changes.length > 30) return null;
    if (item.releaseUrl !== `https://github.com/${repository}/releases/tag/${item.version}`) return null;
    const changes = [];
    for (const change of item.changes) {
      if (!change || !kinds.has(change.type) || !text(change.text, 500)) return null;
      changes.push({ type: change.type, text: change.text });
    }
    versions.add(item.version); commits.add(item.commit); lastTime = time;
    result.push({ version: item.version, commit: item.commit, releasedAt: item.releasedAt, sourceId: item.sourceId, title: item.title, summary: item.summary, changes, releaseUrl: item.releaseUrl });
  }
  return result;
}

const escapeXml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const lines = (value, size = 45) => {
  const chars = Array.from(value); const result = [];
  for (let i = 0; i < chars.length; i += size) result.push(chars.slice(i, i + size).join(''));
  return result;
};

/** Same successful record as the web page; no scripts, foreignObject, links, or external assets.
 * @param {PublishedRelease | null} release
 */
export function releaseCardSvg(release) {
  const body = release ? [release.title, ...release.changes.slice(0, 4).map(change => `• ${change.text}`)].flatMap(value => lines(value)).slice(0, 12) : ['성공한 운영 배포 기록을 아직 확인할 수 없습니다.', '최신 소스 변경 기록은 Lab 업데이트 페이지에서 볼 수 있습니다.'];
  const height = 128 + body.length * 27;
  const heading = release ? `Juhkang Lab · ${release.version}` : 'Juhkang Lab · 배포 기록 준비 중';
  const date = release ? `운영 반영 ${release.releasedAt.slice(0, 10)} (UTC)` : '운영 배포 성공 후 자동으로 갱신됩니다.';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${height}" viewBox="0 0 760 ${height}" role="img" aria-labelledby="title desc"><title id="title">${escapeXml(heading)}</title><desc id="desc">${escapeXml(body.join(' '))}</desc><rect x="1" y="1" width="758" height="${height - 2}" rx="12" fill="#fafbfc" stroke="#c9cdd3"/><g font-family="system-ui,Apple SD Gothic Neo,Malgun Gothic,sans-serif" fill="#25272b"><text x="28" y="43" font-size="23" font-weight="650">${escapeXml(heading)}</text><text x="28" y="71" font-size="13" fill="#616872">${escapeXml(date)}</text>${body.map((line, index) => `<text x="28" y="${110 + index * 27}" font-size="15">${escapeXml(line)}</text>`).join('')}</g></svg>`;
}
