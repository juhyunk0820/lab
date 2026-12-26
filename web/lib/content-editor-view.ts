import { escapeHtml as esc } from "./access-html";
import { checkbox, command, heading, input, listLink, select, textarea } from "./catalog-editor-view";
import { CATALOG_PATH } from "./catalog-editor-form";
import type { NoteItem, ProjectChoice, ServiceItem } from "./catalog-editor-db";
import { noteCategoryLabels } from "./content";
import { MAX_MARKDOWN, renderMarkdown, sectionsToMarkdown } from "./markdown";
import { CAREER_KEYS, formatLines, STACK_KEYS, type SiteContent } from "./site-content";

export const NOTES_PATH = CATALOG_PATH + "/notes";
export const SERVICES_PATH = CATALOG_PATH + "/services";
export const SITE_PATH = CATALOG_PATH + "/site";

const start = (path: string, csrf: string, action: string, revision?: number) =>
  `<form method="post" class="ops-form" action="${path}">${command(csrf, action)}${revision === undefined ? "" : `<input type="hidden" name="revision" value="${revision}">`}`;
const notice = (message: string) => message ? `<p role="status" class="owner-notice">${esc(message)}</p>` : "";
const projectOptions = (projects: ProjectChoice[], current: string | null): [string, string][] => {
  const options: [string, string][] = [["", "연결 안 함"], ...projects.map(item => [item.key, item.title + (item.published ? "" : " (비공개)")] as [string, string])];
  if (current && !projects.some(item => item.key === current)) options.push([current, "현재 연결 (보관됨)"]);
  return options;
};

export function renderNoteList(items: NoteItem[]) {
  return heading("작업 기록", "사이트의 글을 쓰고 발행합니다.", `<div class="owner-actions">${listLink}<a class="button primary" href="${NOTES_PATH}/new">새 글</a></div>`)
    + `<section class="owner-card" aria-label="글 목록">${items.length ? `<ul class="owner-registry">${items.map(item =>
      `<li><div><a href="${NOTES_PATH}/${item.id}"><strong>${esc(item.draft.title)}</strong></a><p>${esc(item.draft.publishedAt)} · ${esc(noteCategoryLabels[item.draft.category] ?? noteCategoryLabels.development)}</p></div>
      <span class="owner-badge">${item.published ? "공개 중" : "비공개"}</span></li>`).join("")}</ul>` : "<p>아직 글이 없습니다.</p>"}</section>`;
}

export function renderNoteEdit(csrf: string, projects: ProjectChoice[], item?: NoteItem, message = "") {
  const draft = item?.draft;
  const path = item ? `${NOTES_PATH}/${item.id}` : NOTES_PATH;
  return heading(draft?.title ?? "새 글", item ? `<span class="owner-badge">${item.published ? "공개 중" : "비공개"}</span> · 주소 /blog/${esc(item.slug)}` : "초안을 저장한 뒤 미리보고 발행합니다.",
    `<div class="owner-actions"><a class="button" href="${NOTES_PATH}">글 목록</a>${item ? `<a class="button primary" href="${path}?view=preview">발행 미리보기</a>` : ""}</div>`)
    + `<div class="owner-stack">${notice(message)}<section class="owner-card"><h2>글 내용</h2>
      <p class="owner-caption">초안을 저장해도 공개된 글은 발행하기 전까지 그대로입니다.</p>
      ${start(path, csrf, item ? "save" : "create", item?.revision)}<div class="ops-fields">
        ${item ? "" : input("slug", "공개 주소 이름 (영문 소문자·숫자·하이픈)", "", 64, "text", true)}
        ${input("title", "제목", draft?.title, 200, "text", true)}
        ${input("publishedAt", "작성일", draft?.publishedAt ?? new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), 10, "date", true)}
        ${select("category", "분류", Object.entries(noteCategoryLabels), draft?.category ?? "development")}
        ${select("projectId", "관련 프로젝트", projectOptions(projects, draft?.projectId ?? null), draft?.projectId ?? "")}</div>
        ${textarea("summary", "요약", draft?.summary ?? "", 2000, 3, true)}
        ${textarea("body", "본문 (마크다운)", draft ? draft.bodyMarkdown ?? sectionsToMarkdown(draft.sections) : "", MAX_MARKDOWN, 20, true)}
        <p class="owner-caption">사진은 프로젝트 편집 화면에 올린 뒤 사진 아래의 마크다운 주소를 붙여 넣으세요. 비공개 프로젝트에 연결한 글은 발행해도 보이지 않습니다.</p>
        <div class="owner-actions"><button type="submit" class="primary">초안 저장</button></div></form></section>
      ${item?.published ? `<details class="owner-card ops-registration"><summary>공개 회수</summary>${start(path, csrf, "withdraw", item.revision)}
        ${checkbox("confirm", "이 글을 비공개로 전환합니다. 초안은 남습니다.", false, true)}<button type="submit">비공개로 전환</button></form></details>` : ""}</div>`;
}

export function renderNotePreview(csrf: string, item: NoteItem, photo: (id: string) => string) {
  const path = `${NOTES_PATH}/${item.id}`;
  const draft = item.draft;
  return heading("글 발행 미리보기", "저장한 초안입니다.", `<div class="owner-actions"><a class="button" href="${path}">편집으로 돌아가기</a><a class="button primary" href="#note-publish">발행 확인으로 이동</a></div>`)
    + `<div class="owner-stack"><article class="owner-card md-body"><h2>${esc(draft.title)}</h2><p>${esc(draft.summary)}</p><p class="owner-caption">${esc(draft.publishedAt)}</p>
      ${renderMarkdown(draft.bodyMarkdown ?? sectionsToMarkdown(draft.sections), photo)}</article>
      <section class="owner-card" id="note-publish"><h2>글 발행</h2>${start(path, csrf, "publish", item.revision)}
      ${checkbox("confirm", "이 내용을 공개할 권한이 있으며, 사이트에 발행합니다.", false, true)}
      <button type="submit" class="primary">글 발행</button></form></section></div>`;
}

function serviceForm(csrf: string, projects: ProjectChoice[], item?: ServiceItem) {
  return `${start(SERVICES_PATH + (item ? "/" + item.id : ""), csrf, item ? "save" : "create", item?.revision)}<div class="ops-fields">
    ${input("name", "서비스 이름", item?.name, 80, "text", true)}
    ${input("description", "한 줄 설명", item?.description, 200)}
    ${input("publicUrl", "공개 주소 (열어보기, https)", item?.publicUrl ?? "", 512, "url")}
    ${input("healthUrl", "상태 확인 주소", item?.healthUrl ?? "", 512, "url")}
    ${select("projectId", "연결할 프로젝트", projectOptions(projects, item?.projectId ?? null), item?.projectId ?? "")}
    ${input("position", "표시 순서 (0~99)", String(item?.position ?? 0), 2, "text", true)}</div>
    ${checkbox("visible", "홈의 서버 표에 공개", item?.visible)}
    <div class="owner-actions"><button type="submit" class="primary">${item ? "저장" : "서비스 등록"}</button></div></form>`;
}

export function renderServices(csrf: string, items: ServiceItem[], projects: ProjectChoice[], message = "") {
  return heading("서버의 서비스", "홈의 서버 표에 보여 줄 서비스를 등록합니다.", `<div class="owner-actions">${listLink}</div>`)
    + `<div class="owner-stack">${notice(message)}
      <p class="owner-caption">상태 확인 주소는 공개 웹 서버가 1분에 한 번까지 직접 열어 보고, 200~399로 답하면 정상으로 표시합니다. 같은 데스크탑의 서비스는 http://host.docker.internal:포트/경로 로 적습니다. 이 주소는 방문자에게 보이지 않습니다.</p>
      ${items.map(item => `<details class="owner-card ops-registration"><summary>${esc(item.name)} · ${item.visible ? "공개" : "비공개"}</summary>${serviceForm(csrf, projects, item)}
        ${start(SERVICES_PATH + "/" + item.id, csrf, "remove", item.revision)}${checkbox("confirm", "이 서비스 등록을 삭제합니다. 실제 서비스는 멈추지 않습니다.", false, true)}
        <button type="submit">등록 삭제</button></form></details>`).join("")}
      <section class="owner-card"><h2>새 서비스</h2>${serviceForm(csrf, projects)}</section></div>`;
}

export function renderSiteEdit(csrf: string, site: SiteContent, revision: number, projects: ProjectChoice[], message = "") {
  const options: [string, string][] = [["", "선택 안 함"], ...projects.map(item => [item.slug, item.title + (item.published ? "" : " (비공개)")] as [string, string])];
  for (const slug of site.featured) if (!options.some(([key]) => key === slug)) options.push([slug, slug + " (찾을 수 없음)"]);
  return heading("홈 구성", "저장하면 홈에 바로 반영됩니다.", `<div class="owner-actions">${listLink}</div>`)
    + `<div class="owner-stack">${notice(message)}<section class="owner-card">${start(SITE_PATH, csrf, "save", revision)}
      <h2>대표 프로젝트</h2><p class="owner-caption">비어 있거나 비공개인 자리는 최근 프로젝트로 채웁니다.</p>
      <div class="ops-fields">${[0, 1, 2].map(i => select("featured" + (i + 1), i + 1 + "번째", options, site.featured[i] ?? "")).join("")}</div>
      ${textarea("stack", "기술 (한 줄에 하나, 분야 | 설명)", formatLines(site.stack, STACK_KEYS), 6000, 8, true)}
      ${textarea("career", "걸어온 길 (한 줄에 하나, 기간 | 이름 | 설명)", formatLines(site.career, CAREER_KEYS), 6000, 6, true)}
      <div class="owner-actions"><button type="submit" class="primary">홈에 반영</button></div></form></section></div>`;
}
