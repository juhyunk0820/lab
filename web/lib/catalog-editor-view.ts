import { randomUUID } from "node:crypto";
import { escapeHtml as esc } from "./access-html";
import { MAX_MARKDOWN, renderMarkdown, sectionsToMarkdown } from "./markdown";
import { importableRepository, type DiffLine, type ReadmeFile } from "./readme-import";
import { CATALOG_PATH, covers, hostingOptions } from "./catalog-editor-form";
import { getPortfolioSourceUrl, projectKindLabels } from "./content";
import { getProjectLinkUrl, projectLinkLabels, type ProjectLinkKind } from "./project-links";
import type { CatalogItem, EditorPhotos, PastPublication, Target } from "./catalog-editor-db";
import type { ProjectPhoto } from "./catalog-media";
import { PERSONAL_TRADING_SLUG, renderTradingDashboard } from "./trading-dashboard";
import type { TradingPublication } from "./trading-publication";
import { isTradingSnapshotStale, type TradingSnapshot } from "./trading-snapshot";

export const checkbox = (key: string, label: string, checked = false, required = false) =>
  `<label class="catalog-choice"><input type="checkbox" name="${key}" value="1"${checked ? " checked" : ""}${required ? " required" : ""}><span>${label}</span></label>`;
export const input = (key: string, label: string, value = "", limit = 200, type = "text", required = false) =>
  `<label class="field"><span>${label}</span><input type="${type}" name="${key}" value="${esc(value)}" maxlength="${limit}"${required ? " required" : ""}></label>`;
export const select = (key: string, label: string, options: [string, string][], selected: string) =>
  `<label class="field"><span>${label}</span><select name="${key}">${options.map(([value, text]) =>
    `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(text)}</option>`).join("")}</select></label>`;
export const textarea = (key: string, label: string, value: string, limit: number, rows: number, required = false) =>
  `<label class="field"><span>${label}</span><textarea name="${key}" maxlength="${limit}" rows="${rows}"${required ? " required" : ""}>${esc(value)}</textarea></label>`;
export const command = (csrf: string, action: string) => `<input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="action" value="${action}">
    <input type="hidden" name="command" value="${randomUUID()}">`;
const formStart = (csrf: string, action: string, item?: CatalogItem) =>
  `<form method="post" class="ops-form" action="${CATALOG_PATH}${item ? "/" + item.id : ""}">
    ${command(csrf, action)}${item ? `<input type="hidden" name="revision" value="${item.revision}">` : ""}`;

export const heading = (title: string, description: string, action = "") =>
  `<header class="owner-heading"><div><h1>${esc(title)}</h1><p>${description}</p></div>${action}</header>`;
export const listLink = `<a class="button" href="${CATALOG_PATH}">카탈로그 목록</a>`;
const archiveLink = `<a class="button" href="${CATALOG_PATH}/archive">보관함</a>`;
const back = (item: CatalogItem) => `<a class="button" href="${CATALOG_PATH}/${item.id}">편집으로 돌아가기</a>`;
const previewLink = (item: CatalogItem, primary = false) =>
  `<a class="button${primary ? " primary" : ""}" href="${CATALOG_PATH}/${item.id}?view=preview">발행 미리보기</a>`;
const publicUrl = (slug: string) => {
  const origin = process.env.LAB_CATALOG_PUBLIC_ORIGIN ?? "";
  return `${/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin) ? origin : ""}/projects/${encodeURIComponent(slug)}`;
};

const publicBadge = (item: { published: boolean; pending: boolean }) =>
  `${item.pending ? '<span class="owner-badge" data-tone="warn">발행 안 한 변경</span> ' : ""}<span class="owner-badge">${item.published ? "공개 중" : "비공개"}</span>`;
export { publicBadge };

export function renderCatalogList(csrf: string, items: CatalogItem[], changed: (item: CatalogItem) => boolean, message = "") {
  return heading("프로젝트 카탈로그", "홈과 상세에 공개할 프로젝트를 관리합니다.",
    `<div class="owner-actions">${archiveLink}<a class="button primary" href="${CATALOG_PATH}/new">새 프로젝트</a></div>`)
    + `<nav class="owner-actions catalog-areas" aria-label="편집할 내용"><a class="button" href="${CATALOG_PATH}/notes">작업 기록</a><a class="button" href="${CATALOG_PATH}/services">서버의 서비스</a><a class="button" href="${CATALOG_PATH}/site">홈 구성</a><a class="button" href="${CATALOG_PATH}/stats">방문 통계</a></nav>`
    + (message ? `<p role="status" class="owner-notice">${esc(message)}</p>` : "")
    + `<section class="owner-card" aria-label="프로젝트 목록"><ul class="owner-registry">${items.map(item =>
      `<li><div><a href="${CATALOG_PATH}/${item.id}"><strong>${esc(item.draft.title)}</strong></a>
      <p>${esc(item.slug)}${item.publishedTitle && item.publishedTitle !== item.draft.title ? ` · 공개 제목: ${esc(item.publishedTitle)}` : ""}</p></div>
      <span class="catalog-badges">${changed(item) ? `<a class="owner-badge" data-tone="warn" href="${CATALOG_PATH}/${item.id}#catalog-import">README 바뀜</a> ` : ""}${publicBadge(item)}</span></li>`).join("")}</ul>
      ${items.some(item => item.draft.repository) ? `${formStart(csrf, "checkReadmes")}<div class="owner-actions"><button type="submit">README 변경 확인</button>
        <span class="owner-caption">가져온 뒤 GitHub에서 바뀐 README를 찾습니다. 12시간마다 자동으로도 확인합니다.</span></div></form>` : ""}</section>`;
}

/** Earlier publications stay in the database; this only copies one back into the draft. */
function revertForm(csrf: string, item: CatalogItem, publications: PastPublication[]) {
  if (!publications.length) return "";
  return `<details class="owner-card ops-registration"><summary>이전 발행본</summary>
    <p class="owner-caption">고른 발행본의 글과 설정을 초안으로 되돌립니다. 사진 배치와 지금 공개된 페이지는 그대로이고, 다시 발행해야 바뀝니다.</p>
    ${formStart(csrf, "revert", item)}${select("publication", "발행본", publications.map(entry =>
      [String(entry.revision), `${entry.publishedAt} · ${entry.title}${entry.current ? " (공개 중)" : ""}`]), String((publications.find(entry => !entry.current) ?? publications[0]).revision))}
    ${checkbox("confirm", "지금 초안을 이 발행본의 내용으로 바꿉니다.", false, true)}<button type="submit">초안으로 되돌리기</button></form></details>`;
}

export function renderCatalogArchive(items: { id: string; slug: string; title: string }[], page: number, hasNext: boolean) {
  const path = `${CATALOG_PATH}/archive`;
  return heading("프로젝트 보관함", "보관한 프로젝트를 열어 초안으로 복원할 수 있습니다.",
    `<div class="owner-actions">${listLink}</div>`)
    + `<section class="owner-card" aria-label="보관한 프로젝트">
      ${items.length ? `<ul class="owner-registry">${items.map(item =>
        `<li><div><a href="${CATALOG_PATH}/${item.id}"><strong>${esc(item.title)}</strong></a>
        <p>${esc(item.slug)}</p></div><span class="owner-badge">보관됨</span></li>`).join("")}</ul>`
        : "<p>이 페이지에 보관한 프로젝트가 없습니다.</p>"}
      ${page > 1 || hasNext ? `<nav class="owner-actions" aria-label="보관함 페이지">
        ${page > 1 ? `<a class="button" href="${path}?page=${page - 1}">이전</a>` : ""}
        <span class="owner-caption">${page} 페이지</span>
        ${hasNext ? `<a class="button" href="${path}?page=${page + 1}">다음</a>` : ""}
      </nav>` : ""}</section>`;
}

function editForm(csrf: string, item?: CatalogItem) {
  const draft = item?.draft;
  const body = draft ? draft.bodyMarkdown ?? sectionsToMarkdown(draft.sections) : "";
  return formStart(csrf, item ? "save" : "create", item) + `<div class="ops-fields">
      ${item ? "" : input("slug", "공개 주소 이름 (영문 소문자·숫자·하이픈)", "", 64, "text", true)}
      ${input("title", "프로젝트 이름", draft?.title, 200, "text", true)}
      ${input("cardSummary", "홈 카드 한 줄 소개", draft?.cardSummary)}
      ${input("updatedAt", "기록 기준일", draft?.updatedAt ?? new Date().toISOString().slice(0, 10), 10, "date", true)}
      ${select("kind", "프로젝트 유형", Object.entries(projectKindLabels), draft?.kind ?? "personal")}
      ${select("progress", "진행 상황", [["in-progress","진행 중"],["complete","완료"]], draft?.progress ?? "in-progress")}
      ${select("art", "표지", Object.entries(covers), draft?.art ?? "host")}</div>
    ${textarea("summary", "상세 소개 (필수)", draft?.summary ?? "", 2000, 3).replace("<textarea ", "<textarea required ")}
    <p class="owner-caption" id="catalog-body-hint">마크다운으로 씁니다. 제목(##), 목록, 표, 코드, 링크와 이 프로젝트에 올린 사진을 넣을 수 있습니다. HTML은 표시하지 않습니다.</p>
    ${textarea("body", "본문", body, MAX_MARKDOWN, 18).replace("<textarea ", '<textarea aria-describedby="catalog-body-hint" ')}
    ${input("tags", "사용 기술 (쉼표로 구분)", draft?.tags.join(", "), 480)}
    <details class="ops-registration"><summary>역할·공개 링크·소스 공개 설정</summary><div class="ops-fields">
      ${input("role", "맡은 역할", draft?.role, 1000)}
      ${input("organization", "진행 조직", draft?.organization)}
      ${input("engagement", "계약 형태", draft?.engagement)}
      ${input("period", "참여 기간", draft?.period)}
      ${input("outcome", "결과", draft?.outcome)}
      ${input("sourceUrl", "포트폴리오 원문", draft?.sourceUrl, 512, "url")}
      ${select("sourceVisibility", "소스 공개 범위", [["","미지정"],["public","공개"],["private","비공개"]], draft?.sourceVisibility ?? "")}
      ${Object.entries(projectLinkLabels).map(([kind, label]) =>
        input(kind, label, draft?.links?.find(link => link.kind === kind)?.url, 512, "url")).join("")}
      </div>${checkbox("clientOwnedCode", "클라이언트 소유 소스 (GitHub 링크 비공개)", draft?.clientOwnedCode)}</details>
    <div class="owner-actions"><button type="submit" class="primary">초안 저장</button>${item ? previewLink(item) : ""}</div></form>`;
}

function hostingForm(csrf: string, item: CatalogItem, targets: Target[]) {
  const selected = new Set(item.checks.map(check => check.binding));
  const candidates: [string, string][] = [["", "선택 안 함"], ...targets.map(target => [target.id, `${target.name} (${target.key})`] as [string, string])];
  if (item.target && !targets.some(target => target.id === item.target)) candidates.push([item.target, "현재 연결 (선택 불가)"]);
  return `<section class="owner-card" aria-labelledby="catalog-hosting"><h2 id="catalog-hosting">서버 연결 및 공개</h2>
    <p class="owner-caption">연결할 서버는 프로젝트 운영에서 등록한 대상 중 고릅니다. 연결한 뒤에도 두 공개 옵션은 꺼둘 수 있습니다.</p>
    ${formStart(csrf, "hosting", item)}
    <div class="ops-fields">${select("hosting", "호스팅 분류", Object.entries(hostingOptions), item.hosting)}
    ${select("target", "연결할 프로젝트", candidates, item.target ?? "")}</div>
    ${checkbox("showHosting", "호스팅 분류를 방문자에게 공개", item.showHosting)}
    ${checkbox("showStatus", "로컬 운영 상태를 방문자에게 공개", item.showStatus)}
    <p class="owner-caption">상태 공개에는 운영 환경 하나의 필수 검사가 필요합니다. 이후 상태 변화도 공개됩니다.</p>
    ${targets.some(target => target.checks.length) ? `<fieldset class="catalog-checks"><legend>공개 상태에 사용할 필수 검사</legend>
      ${targets.flatMap(target => target.checks.map(check => `<label class="catalog-choice"><input type="checkbox" name="check"
       value="${esc([check.environment,check.binding,check.code,check.checkKey].join("/"))}"${selected.has(check.binding) ? " checked" : ""}>
       <span>${esc(target.name + " / " + check.label + " / " + check.checkKey)}</span></label>`)).join("")}</fieldset>`
      : '<p class="owner-caption">지금 선택할 수 있는 운영 환경 검사가 없습니다.</p>'}
    <div class="owner-actions"><button type="submit">서버 설정 저장</button></div></form></section>`;
}

const previewPhoto = (item: CatalogItem, photo: ProjectPhoto) =>
  `<img src="${CATALOG_PATH}/${item.id}/media/${photo.id}" alt="${esc(photo.alt)}" width="${photo.width}" height="${photo.height}" loading="lazy">`;

const photoMarkdown = (photo: ProjectPhoto) => `![${photo.alt.replace(/[[\]\\]/g, "\\$&")}](/project-media/${photo.id})`;

function importForm(csrf: string, item: CatalogItem, changed: boolean) {
  const name = importableRepository(item.draft);
  const saved = item.draft.repository;
  return `<section class="owner-card" aria-labelledby="catalog-import"><h2 id="catalog-import">README 가져오기</h2>
    ${name ? `<p class="owner-caption">공개 저장소 ${esc(name)}의 docs/lab.md를 가져옵니다. 이 파일이 없으면 README를 가져옵니다. 바뀌는 내용을 확인한 뒤 초안에 저장합니다.${saved
      ? ` 마지막으로 ${esc(saved.importedAt.slice(0, 10))}에 ${esc(saved.path)}를 가져왔습니다.` : ""}</p>
      ${changed ? '<p class="owner-notice">그 뒤로 GitHub의 파일이 바뀌었습니다. 가져와서 바뀐 곳을 확인하세요.</p>' : ""}
      ${formStart(csrf,"import",item)}<div class="owner-actions"><button type="submit">가져와서 비교</button></div></form>`
      : '<p class="owner-caption">GitHub 링크를 저장한 공개 프로젝트에서 쓸 수 있습니다. 비공개와 클라이언트 소유 프로젝트는 가져오지 않습니다.</p>'}</section>`;
}

/** Long unchanged runs collapse, so the review shows what actually differs. */
function renderDiff(lines: DiffLine[]) {
  const near = lines.map((_, i) => lines.slice(Math.max(0, i - 2), i + 3).some(line => line.kind !== "same"));
  let skipped = false;
  return `<pre class="catalog-diff" tabindex="0">${lines.map((line, i) => {
    if (!near[i]) { const first = !skipped; skipped = true; return first ? '<span data-kind="skip">⋯</span>' : ""; }
    skipped = false;
    return `<span data-kind="${line.kind}">${line.kind === "add" ? "+ " : line.kind === "remove" ? "- " : "  "}${esc(line.text)}</span>`;
  }).join("")}</pre>`;
}

export function renderCatalogImport(csrf: string, item: CatalogItem, file: ReadmeFile, body: string, lines: DiffLine[], images: number) {
  const changed = lines.some(line => line.kind !== "same");
  const count = (kind: DiffLine["kind"]) => lines.filter(line => line.kind === kind).length;
  return heading("가져온 내용 확인", `${esc(file.repository)}의 ${esc(file.path)}입니다. 아직 저장하지 않았습니다.`, `<div class="owner-actions">${back(item)}</div>`)
    + `<div class="owner-stack"><section class="owner-card"><h2>지금 초안과 비교</h2>
      <p class="owner-caption">${changed ? `추가 ${count("add")}줄, 삭제 ${count("remove")}줄입니다.` : "초안과 같습니다."}</p>${changed ? renderDiff(lines) : ""}</section>
      <section class="owner-card"><h2>초안에 저장</h2>${formStart(csrf,"importSave",item)}
        <input type="hidden" name="path" value="${esc(file.path)}"><input type="hidden" name="sha" value="${file.sha}">
        ${textarea("body","저장할 본문 (수정할 수 있습니다)",body,MAX_MARKDOWN,20,true)}
        ${images ? checkbox("images",`본문 사진 ${images}장을 Lab에 복사합니다. 복사하지 않은 사진은 링크로 표시됩니다.`,true) : ""}
        <div class="owner-actions"><button type="submit" class="primary">초안에 저장</button></div></form></section></div>`;
}

function photosForm(csrf: string, item: CatalogItem, photos: EditorPhotos) {
  const choices: [string,string][] = [["","선택 안 함"],...photos.assets.map((photo,i)=>[photo.id,`${i+1}. ${photo.alt}`] as [string,string])];
  return `<section class="owner-card" id="catalog-photos" aria-labelledby="catalog-photos-title">
    <h2 id="catalog-photos-title">프로젝트 사진</h2>
    <p class="owner-caption">대표 사진은 홈과 프로젝트 목록에도 표시됩니다. 상세 사진은 선택한 순서대로 표시됩니다. 사진을 발행하기 전에는 오너만 볼 수 있습니다.</p>
    <form method="post" enctype="multipart/form-data" class="ops-form" action="${CATALOG_PATH}/${item.id}/media">
      <input type="hidden" name="csrf" value="${csrf}">
      <div class="ops-fields">
        <label class="field"><span>업로드할 사진 (JPG, PNG, WebP · 최대 8MB)</span>
          <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required></label>
        ${input("alt","사진 설명 (대체 텍스트)","",160,"text",true)}
      </div>
      <div class="owner-actions"><button type="submit">사진 추가</button></div>
    </form>
    ${photos.assets.length ? `<ul class="catalog-photo-library" aria-label="프로젝트 사진 보관함">${photos.assets.map((photo,i)=>
      `<li><figure>${previewPhoto(item,photo)}<figcaption>${i+1}. ${esc(photo.alt)}<br><code>${esc(photoMarkdown(photo))}</code></figcaption></figure></li>`).join("")}</ul>`
      : '<p class="owner-caption">사진을 올리면 이곳에 표시됩니다.</p>'}
    ${formStart(csrf,"media",item)}
      <div class="ops-fields">${select("cover","대표 사진",[["","기본 표지"],...choices.slice(1)],photos.cover ?? "")}</div>
      <fieldset class="catalog-checks"><legend>상세 사진 순서</legend>
        <div class="ops-fields">${Array.from({length:8},(_,i)=>select("gallery"+(i+1),"상세 사진 "+(i+1),choices,photos.gallery[i] ?? "")).join("")}</div>
      </fieldset>
      <div class="owner-actions"><button type="submit">사진 배치 저장</button>
        ${previewLink(item)}</div>
    </form></section>`;
}

export function renderCatalogEdit(csrf: string, item?: CatalogItem, targets: Target[] = [], result = "", photos: EditorPhotos | null = null,
  changed = false, publications: PastPublication[] = []) {
  const title = item ? item.draft.title : "새 프로젝트";
  const status = item?.archived ? "보관됨" : item?.published ? "공개 중" : "초안";
  const message = result ? `<p role="status" class="owner-notice">${esc(result)}</p>` : "";
  if (item?.archived) {
    return heading(title, '<span class="owner-badge">보관됨</span>', `<div class="owner-actions">${archiveLink}</div>`)
      + `<div class="owner-stack">${message}<section class="owner-card"><h2>프로젝트 복원</h2>
        <p class="owner-caption">저장한 내용과 사진을 편집 목록으로 되돌립니다. 방문자에게 다시 보여주려면 복원 후 발행하세요.</p>
        ${formStart(csrf,"restore",item)}
        <button type="submit" class="primary">초안으로 복원</button></form></section></div>`;
  }
  return heading(title, item ? `<span class="owner-badge">${status}</span>${item.pending ? ' <span class="owner-badge" data-tone="warn">발행 안 한 변경</span>' : ""} · 주소 /projects/${esc(item.slug)}` : "먼저 초안을 저장하고 공개할 내용을 확인하세요.",
    `<div class="owner-actions">${listLink}${item?.published ? `<a class="button" href="${esc(publicUrl(item.slug))}">공개 페이지 보기</a>` : ""}${item ? previewLink(item,true) : ""}</div>`)
    + `<div class="owner-stack">${message}<section class="owner-card"><h2>편집할 내용</h2>
      <p class="owner-caption">초안 저장 뒤에도 기존 공개 페이지는 이전 발행본을 보여줍니다.</p>${editForm(csrf,item)}</section>
      ${item ? importForm(csrf,item,changed) : ""}
      ${item && photos ? photosForm(csrf,item,photos) : ""}
      ${item ? hostingForm(csrf,item,targets) : ""}
      ${item ? revertForm(csrf,item,publications) : ""}
      ${item ? `<details class="owner-card ops-registration"><summary>공개 회수와 보관</summary>
        ${item.published ? formStart(csrf,"withdraw",item) + checkbox("confirm", `프로젝트와 관련 공개 글 ${item.noteCount}편을 비공개로 전환합니다.`,false,true)
          + '<button type="submit">비공개로 전환</button></form>' : ""}
        ${formStart(csrf,"archive",item)}${checkbox("confirm", `보관함으로 이동합니다. 프로젝트와 관련 공개 글 ${item.noteCount}편을 숨깁니다.`,false,true)}
        <button type="submit">프로젝트 보관</button></form></details>` : ""}</div>`;
}

function renderPublicationPreview(publication: TradingPublication | null, id: string): string {
  const report = publication?.report;
  return `<section class="owner-card" aria-labelledby="trading-preview-title"><h2 id="trading-preview-title">KIS 모의 계좌 성과 미리보기</h2>
    <p><a class="button" href="/admin/trading-performance/${esc(id)}">성과 대시보드 미리보기</a></p>
    ${report ? `<p>${esc(report.fromDate)} ~ ${esc(report.throughDate)} KST</p><dl>
      <dt>기초 평가액</dt><dd>${esc(report.metrics.openingEquity)}원</dd><dt>마감 평가액</dt><dd>${esc(report.metrics.equity)}원</dd>
      <dt>계좌 수익률</dt><dd>${esc(report.metrics.returnPercent)}%</dd><dt>대조된 체결</dt><dd>${report.metrics.fillCount}건</dd></dl>`
      : `<p>${publication?.status === "revoked" ? "공개 성과를 회수했습니다." : "검증이 완료된 공개 성과가 없습니다."}</p>`}</section>`;
}

export function renderCatalogPreview(csrf: string, item: CatalogItem, photos: EditorPhotos | null = null,
  trading: TradingSnapshot | null = null, publication?: TradingPublication | null) {
  const project = item.draft;
  const verifiedLinks = (project.links ?? []).flatMap(link => {
    const url = getProjectLinkUrl(link);
    return url && !(project.clientOwnedCode && link.kind.startsWith("github"))
      ? [`<li><a href="${esc(url)}" rel="noreferrer">${esc(projectLinkLabels[link.kind as ProjectLinkKind])}</a></li>`] : [];
  });
  const portfolio = getPortfolioSourceUrl(project.sourceUrl);
  const privateCode = project.clientOwnedCode || project.sourceVisibility === "private" ? '<span class="owner-badge">Private</span>' : "";
  const hosting = item.showHosting ? `<span class="owner-badge">${esc(hostingOptions[item.hosting])}</span>` : "";
  const byId = new Map(photos?.assets.map(photo=>[photo.id,photo]));
  const cover = photos?.cover ? byId.get(photos.cover) : undefined;
  const gallery = photos?.gallery.flatMap(id=>{ const photo=byId.get(id); return photo ? [photo] : []; }) ?? [];
  return heading("발행 미리보기", "저장한 초안으로 홈 카드와 상세 내용을 확인합니다.",
    `<div class="owner-actions">${back(item)}<a class="button primary" href="#catalog-publish">발행 확인으로 이동</a></div>`)
    + (item.slug === PERSONAL_TRADING_SLUG ? (publication !== undefined ? renderPublicationPreview(publication, item.id)
      : renderTradingDashboard({ preview: true, snapshot: trading, stale: isTradingSnapshotStale(trading) })) : "")
    + `<div class="owner-stack"><div class="owner-columns catalog-preview">
      <section class="owner-card"><h2>홈 카드</h2>${cover ? `<div class="catalog-cover catalog-cover-photo">${previewPhoto(item,cover)}</div>`
        : `<p class="catalog-cover" data-art="${esc(project.art)}">${esc(covers[project.art as keyof typeof covers] ?? "")}</p>`}
        <h3>${esc(project.title)}</h3><p>${esc(project.cardSummary ?? project.summary)}</p><p>${privateCode} ${hosting}</p>
        ${verifiedLinks.length ? `<ul>${verifiedLinks.join("")}</ul>` : ""}</section>
      <section class="owner-card"><h2>프로젝트 상세</h2><h3>${esc(project.title)}</h3><p>${esc(project.summary)}</p>
        <p class="owner-caption">${esc(projectKindLabels[project.kind ?? "personal"] ?? "팀 프로젝트")} · ${esc(project.progress === "complete" ? "완료" : "진행 중")}</p>
        ${project.role ? `<h4>맡은 역할</h4><p>${esc(project.role)}</p>` : ""}
        <div class="md-body">${renderMarkdown(project.bodyMarkdown ?? sectionsToMarkdown(project.sections), id => `${CATALOG_PATH}/${item.id}/media/${id}`)}</div>
        ${gallery.length ? `<h4>상세 사진</h4><ul class="catalog-photo-library">${gallery.map(photo=>`<li>${previewPhoto(item,photo)}</li>`).join("")}</ul>` : ""}
        <p class="owner-caption">${esc(project.tags.join(" · "))}</p>${portfolio ? `<a href="${esc(portfolio)}" rel="noreferrer">포트폴리오 원문</a>` : ""}
        ${item.showStatus ? '<p class="owner-caption">발행 후 선택한 운영 검사의 현재 상태가 표시됩니다.</p>' : ""}</section></div>
      <section class="owner-card" id="catalog-publish" aria-labelledby="catalog-publish-title"><h2 id="catalog-publish-title">프로젝트 발행</h2>${formStart(csrf,"publish",item)}
        ${checkbox("confirm","이 내용과 사진, 링크를 공개할 권한이 있으며, 홈과 상세에 발행합니다.",false,true)}
        <button type="submit" class="primary">프로젝트 발행</button></form></section></div>`;
}
