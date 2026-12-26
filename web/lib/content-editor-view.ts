import { escapeHtml as esc } from "./access-html";
import { checkbox, command, heading, input, listLink, publicBadge, select, textarea } from "./catalog-editor-view";
import { CATALOG_PATH } from "./catalog-editor-form";
import type { AlertSettings, NoteItem, ProjectChoice, ServiceItem, ViewStats } from "./catalog-editor-db";
import { noteCategoryLabels } from "./content";
import { MAX_MARKDOWN, renderMarkdown, sectionsToMarkdown } from "./markdown";
import { webhookName } from "./service-alert";
import { duration, serviceLabels, serviceState } from "./service-status";
import { CAREER_KEYS, formatLines, MAX_LINES, STACK_KEYS, type SiteContent } from "./site-content";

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

export function renderNoteList(items: NoteItem[], message = "") {
  return heading("작업 기록", "사이트의 글을 쓰고 발행합니다.", `<div class="owner-actions">${listLink}<a class="button primary" href="${NOTES_PATH}/new">새 글</a></div>`)
    + notice(message) + `<section class="owner-card" aria-label="글 목록">${items.length ? `<ul class="owner-registry">${items.map(item =>
      `<li><div><a href="${NOTES_PATH}/${item.id}"><strong>${esc(item.draft.title)}</strong></a><p>${esc(item.draft.publishedAt)} · ${esc(noteCategoryLabels[item.draft.category] ?? noteCategoryLabels.development)}</p></div>
      <span class="catalog-badges">${publicBadge(item)}</span></li>`).join("")}</ul>` : "<p>아직 글이 없습니다.</p>"}</section>`;
}

export function renderNoteEdit(csrf: string, projects: ProjectChoice[], item?: NoteItem, message = "") {
  const draft = item?.draft;
  const path = item ? `${NOTES_PATH}/${item.id}` : NOTES_PATH;
  return heading(draft?.title ?? "새 글", item ? `${publicBadge(item)} · 주소 /blog/${esc(item.slug)}` : "초안을 저장한 뒤 미리보고 발행합니다.",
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
        ${checkbox("confirm", "이 글을 비공개로 전환합니다. 초안은 남습니다.", false, true)}<button type="submit">비공개로 전환</button></form></details>`
      : item ? `<details class="owner-card ops-registration"><summary>글 삭제</summary>${start(path, csrf, "remove", item.revision)}
        ${checkbox("confirm", "이 글의 초안을 삭제합니다. 되돌릴 수 없습니다.", false, true)}<button type="submit">글 삭제</button></form></details>` : ""}</div>`;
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

const KST = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const when = (value: string | Date) => KST.format(new Date(value));

function serviceHistory(item: ServiceItem) {
  if (!item.healthUrl) return '<p class="owner-caption">상태 확인 주소가 없어 상태를 확인하지 않습니다.</p>';
  if (!item.checkedAt) return '<p class="owner-caption">아직 확인하지 않았습니다. 1분 안에 첫 결과가 나옵니다.</p>';
  return `<p class="owner-caption">${esc(when(item.checkedAt))} 확인${item.uptime === null ? "" : ` · 최근 30일 응답률 ${Number(item.uptime)}%`}</p>
    ${item.incidents.length ? `<h3>최근 중단</h3><ul class="catalog-incidents">${item.incidents.map(incident => `<li>${esc(when(incident.startedAt))}부터 ${
      incident.endedAt ? `${duration(incident.startedAt, incident.endedAt)} 동안` : `지금까지 ${duration(incident.startedAt)}`}</li>`).join("")}</ul>` : ""}`;
}

function alertForm(csrf: string, settings?: AlertSettings) {
  return `<section class="owner-card" aria-labelledby="service-alert"><h2 id="service-alert">중단 알림</h2>
    <p class="owner-caption">서비스가 두 번 이어서 응답하지 않을 때와 다시 정상이 됐을 때 메시지를 보냅니다. 서비스 이름과 시각만 보냅니다. 보내지 못한 메시지는 5분마다 다시 보냅니다. 데스크탑이 꺼져 있는 동안에는 보낼 수 없습니다.</p>
    ${settings ? `<p>${esc(webhookName(settings.webhook))}로 보냅니다.${settings.lastSentAt ? ` 마지막 알림: ${esc(when(settings.lastSentAt))}, ${settings.lastOk ? "보냄" : "보내지 못함"}` : ""}</p>
      <div class="owner-actions">${start(SERVICES_PATH, csrf, "alertTest")}<button type="submit">시험 알림 보내기</button></form></div>` : ""}
    ${start(SERVICES_PATH, csrf, "alert")}${input("webhook", "웹훅 주소 (Discord, Slack, ntfy.sh)", "", 512, "url", true)}
    <p class="owner-caption">주소는 비밀번호처럼 다룹니다. 저장한 뒤에는 다시 보여주지 않습니다.</p>
    <div class="owner-actions"><button type="submit"${settings ? "" : ' class="primary"'}>${settings ? "주소 바꾸기" : "알림 켜기"}</button></div></form>
    ${settings ? `<details class="ops-registration"><summary>알림 끄기</summary>${start(SERVICES_PATH, csrf, "alertOff")}${checkbox("confirm", "저장한 주소를 지우고 알림을 끕니다.", false, true)}<button type="submit">알림 끄기</button></form></details>` : ""}</section>`;
}

export function renderServices(csrf: string, items: ServiceItem[], projects: ProjectChoice[], settings: AlertSettings | undefined, message = "") {
  return heading("서버의 서비스", "홈의 서버 표에 보여 줄 서비스를 등록합니다.", `<div class="owner-actions">${listLink}</div>`)
    + `<div class="owner-stack">${notice(message)}
      <p class="owner-caption">상태 확인 주소는 이 편집 서버가 1분마다 열어 보고, 200~399로 답하면 정상으로 기록합니다. 공개 화면은 기록된 결과만 보여 줍니다. 같은 데스크탑의 서비스는 http://host.docker.internal:포트/경로 로 적습니다. 이 주소는 방문자에게 보이지 않습니다.</p>
      ${items.map(item => `<details class="owner-card ops-registration"><summary>${esc(item.name)} · ${item.visible ? "공개" : "비공개"}${item.healthUrl ? ` · <span class="service-state" data-state="${serviceState(item.healthy, item.checkedAt)}">${serviceLabels[serviceState(item.healthy, item.checkedAt)]}</span>` : ""}</summary>${serviceHistory(item)}${serviceForm(csrf, projects, item)}
        ${start(SERVICES_PATH + "/" + item.id, csrf, "remove", item.revision)}${checkbox("confirm", "이 서비스 등록을 삭제합니다. 실제 서비스는 멈추지 않습니다.", false, true)}
        <button type="submit">등록 삭제</button></form></details>`).join("")}
      <section class="owner-card"><h2>새 서비스</h2>${serviceForm(csrf, projects)}</section>
      ${alertForm(csrf, settings)}</div>`;
}

export function renderSiteEdit(csrf: string, site: SiteContent, revision: number, projects: ProjectChoice[], message = "") {
  const options: [string, string][] = [["", "선택 안 함"], ...projects.map(item => [item.slug, item.title + (item.published ? "" : " (비공개)")] as [string, string])];
  for (const slug of site.featured) if (!options.some(([key]) => key === slug)) options.push([slug, slug + " (찾을 수 없음)"]);
  return heading("홈 구성", "저장하면 홈에 바로 반영됩니다.", `<div class="owner-actions">${listLink}</div>`)
    + `<div class="owner-stack">${notice(message)}<section class="owner-card">${start(SITE_PATH, csrf, "save", revision)}
      <h2>대표 프로젝트</h2><p class="owner-caption">비어 있거나 비공개인 자리는 최근 프로젝트로 채웁니다.</p>
      <div class="ops-fields">${[0, 1, 2].map(i => select("featured" + (i + 1), i + 1 + "번째", options, site.featured[i] ?? "")).join("")}</div>
      ${textarea("stack", "기술 (한 줄에 하나, 분야 | 설명)", formatLines(site.stack, STACK_KEYS), MAX_LINES, 8, true)}
      ${textarea("career", "걸어온 길 (한 줄에 하나, 기간 | 이름 | 설명)", formatLines(site.career, CAREER_KEYS), MAX_LINES, 6, true)}
      <div class="owner-actions"><button type="submit" class="primary">홈에 반영</button></div></form></section></div>`;
}

/** One bar per day. The table below carries the same numbers, so the drawing is not the only way to read them. */
function viewChart(days: ViewStats["days"]) {
  const width = 24, height = 140;
  const label = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;
  const best = days.reduce((top, day) => day.views >= top.views ? day : top);
  const peak = `${label(best.day)} ${best.views.toLocaleString("ko-KR")}회`;
  const bars = days.map(({ day, views }, i) => {
    const bar = views ? Math.max(3, Math.round(views / best.views * height)) : 0;
    const radius = Math.min(4, bar);
    return `<g><title>${label(day)}: ${views.toLocaleString("ko-KR")}회</title><rect class="hit" x="${i * width}" y="0" width="${width}" height="${height}"/>
      ${bar ? `<path class="bar" d="M${i * width + 3} ${height}v${radius - bar}q0 ${-radius} ${radius} ${-radius}h${width - 6 - 2 * radius}q${radius} 0 ${radius} ${radius}v${bar - radius}z"/>` : ""}</g>`;
  }).join("");
  return `<svg class="view-chart" viewBox="0 0 ${days.length * width} ${height}" preserveAspectRatio="none" role="img" aria-label="최근 30일 하루 조회수. 가장 많은 날은 ${peak}입니다.">${bars}</svg>
    <p class="view-axis"><span>${label(days[0].day)}</span><span>가장 많은 날 ${peak}</span><span>오늘</span></p>`;
}

export function renderStats({ days, pages }: ViewStats) {
  const total = days.reduce((sum, day) => sum + day.views, 0);
  const names: Record<string, string> = { "/": "홈", "/projects": "프로젝트 목록", "/blog": "작업 기록 목록", "/blog/lab-updates": "Lab 업데이트",
    "/projects/kis-signals": "KIS 시그널·전략", "/projects/kis-portfolio": "KIS 포트폴리오" };
  return heading("방문 통계", "방문자가 공개 주소에서 연 화면 수입니다.", `<div class="owner-actions">${listLink}</div>`)
    + `<div class="owner-stack"><section class="owner-card"><h2>최근 30일 조회수 ${total.toLocaleString("ko-KR")}회</h2>
      ${total ? viewChart(days) : "<p>아직 기록된 방문이 없습니다.</p>"}
      <p class="owner-caption">화면을 연 횟수만 날짜별로 셉니다. IP 주소, 쿠키, 브라우저 정보는 저장하지 않으므로 방문자 수와는 다릅니다. 알려진 검색 로봇과 미리보기는 제외하지만 모두 거르지는 못합니다. 기록은 400일 동안 보관합니다.</p></section>
      ${pages.length ? `<section class="owner-card"><h2>화면별</h2><table class="ops-event-table view-table"><thead><tr><th scope="col">화면</th><th scope="col">최근 7일</th><th scope="col">최근 30일</th></tr></thead>
        <tbody>${pages.map(page => `<tr><th scope="row">${esc(names[page.path] ?? page.path)}</th><td>${page.week.toLocaleString("ko-KR")}</td><td>${page.month.toLocaleString("ko-KR")}</td></tr>`).join("")}</tbody></table></section>
      <details class="owner-card ops-registration"><summary>날짜별 숫자</summary><table class="ops-event-table view-table"><thead><tr><th scope="col">날짜</th><th scope="col">조회수</th></tr></thead>
        <tbody>${days.toReversed().map(day => `<tr><th scope="row">${day.day}</th><td>${day.views.toLocaleString("ko-KR")}</td></tr>`).join("")}</tbody></table></details>` : ""}</div>`;
}
