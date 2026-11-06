import "server-only";
import { escapeHtml } from "./access-html";
import { eventDescriptions, recentEventGroups, type LogEvent } from "./access-logs";
import type { OwnerConsoleData } from "./owner-console-data";

const seoulTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const levelNames = { INFO: "정보", WARN: "주의", ERROR: "오류" };
const collectionNames = { disconnected: "미연결", invalid: "자료 확인 필요", stale: "오래된 자료", empty: "수집 완료", fresh: "최근 수집 완료" };
type Page = "/admin" | "/admin/logs";

function eventTime(at: string): string {
  return `<time datetime="${escapeHtml(at)}">${seoulTime.format(new Date(at))}</time>`;
}

function badge(label: string, tone = "neutral"): string {
  return `<span class="owner-badge" data-tone="${escapeHtml(tone)}">${escapeHtml(label)}</span>`;
}

function toolbar(csrf: string, page: Page): string {
  return `<div class="owner-nav"><nav aria-label="관리 탐색"><a href="/admin"${page === "/admin" ? ' aria-current="page"' : ""}>관리 개요</a><a href="/admin/logs"${page === "/admin/logs" ? ' aria-current="page"' : ""}>서버 로그</a><a href="/">홈으로</a></nav><form method="post" action="/logout"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}"><button type="submit">로그아웃</button></form></div>`;
}

function refreshLink(data: OwnerConsoleData): string {
  const { environment, service, level, range, event, q } = data.filters;
  return `/admin/logs?${new URLSearchParams({ environment, service, level, range, event, q })}`;
}

function freshness(data: OwnerConsoleData): string {
  const collection = data.collection;
  const tone = collection.state === "stale" ? "warn" : collection.state === "invalid" ? "error" : collection.state === "disconnected" ? "unknown" : "neutral";
  return `<div class="owner-freshness">${badge(collectionNames[collection.state], tone)}<span>마지막 수집 ${collection.collectedAt ? `${eventTime(collection.collectedAt)} KST` : "확인할 수 없음"}</span></div><p class="owner-caption">화면 조회 ${eventTime(data.generatedAt)} KST · 한국 시각 (KST). 자동 갱신하지 않습니다.</p>`;
}

function collectionNotice(data: OwnerConsoleData): string {
  switch (data.collection.state) {
    case "stale": return '<div class="owner-notice" data-tone="warn" role="status"><strong>수집 자료가 5분 넘게 갱신되지 않았습니다.</strong><p>아래 이벤트는 과거 기록입니다. 현재 웹 상태는 알 수 없습니다. 수집 지연만으로 웹이 정지했다고 판단하지 않습니다.</p></div>';
    case "disconnected": return '<div class="owner-notice" role="status"><strong>수집 자료가 연결되지 않았습니다.</strong><p>현재 웹 상태와 이벤트를 확인할 수 없습니다. 수집 연결을 확인한 뒤 다시 조회해 주세요.</p></div>';
    case "invalid": return '<div class="owner-notice" data-tone="error" role="status"><strong>수집 자료를 표시할 수 없습니다.</strong><p>자료 검증에 실패했습니다. 현재 상태를 정상이나 정지로 판단하지 않습니다. 수집 연결을 확인한 뒤 다시 조회해 주세요.</p></div>';
    default: return "";
  }
}

function eventList(events: LogEvent[], data: OwnerConsoleData): string {
  const rows = recentEventGroups(events).map((group, index) => {
    const first = group[0];
    const [title, description] = eventDescriptions[first.event];
    const detailId = `owner-detail-${index}`;
    const times = group.map(row => `<li>${eventTime(row.at)} KST</li>`).join("");
    return `<li class="log-entry"><div class="log-meta">${eventTime(first.at)}<span class="log-level" data-level="${first.level}">${levelNames[first.level]} · ${first.level}</span>${group.length > 1 ? `<span>연속 정상 응답 ${group.length}회</span>` : ""}</div><div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p><div class="owner-origin"><span>${escapeHtml(data.scope.label)}</span><span>운영 · web</span><span>Docker 상태 이벤트</span></div></div><div class="owner-event-actions"><button type="button" data-owner-detail-open="${detailId}" aria-haspopup="dialog" aria-controls="owner-event-dialog" aria-label="${escapeHtml(title)} 상세 보기" hidden>상세 보기</button><details class="owner-inline-detail"><summary>${escapeHtml(title)} 상세 보기</summary><div id="${detailId}"><h3>${escapeHtml(title)}</h3><dl class="owner-detail-grid"><dt>설명</dt><dd>${escapeHtml(description)}</dd><dt>수준</dt><dd>${levelNames[first.level]} · ${first.level}</dd><dt>대상</dt><dd>${escapeHtml(data.scope.label)} · 운영 · web</dd><dt>자료 출처</dt><dd>Docker 상태 이벤트</dd><dt>이벤트 코드</dt><dd><code>${escapeHtml(first.event)}</code></dd><dt>이벤트 수</dt><dd>${group.length}회</dd><dt>발생 시각</dt><dd><ul class="owner-detail-times">${times}</ul></dd></dl></div></details></div></li>`;
  }).join("");
  return `<ul class="log-list">${rows}</ul>`;
}

function detailDialog(): string {
  return '<dialog class="owner-dialog" id="owner-event-dialog" aria-labelledby="owner-event-title"><div class="owner-dialog-heading"><h2 id="owner-event-title">이벤트 상세</h2><button type="button" data-owner-detail-close aria-label="이벤트 상세 닫기" autofocus>×</button></div><div class="owner-dialog-content" id="owner-event-content"></div><div class="owner-dialog-footer"><span>한국 시각 (KST) · 상태 이벤트의 허용 필드만 표시합니다.</span><button type="button" data-owner-detail-close>닫기</button></div></dialog>';
}

function overview(data: OwnerConsoleData): string {
  const web = data.health.web;
  const webTitle = web.state === "healthy" ? "최근 정상 확인" : web.state === "unhealthy" ? "최근 이상 감지" : "현재 상태 알 수 없음";
  const webReason = web.reason === "recent-positive" ? "최근 2분 안에 웹의 정상 근거가 수집됐습니다." : web.reason === "recent-negative" ? "최근 2분 안에 정지·종료·상태 검사 실패가 기록됐습니다." : web.reason === "lifecycle-transition" ? "시작·재시작 이후 정상 응답을 아직 확인하지 못했습니다." : "최근 2분 안의 상태 근거가 없거나 수집 자료를 사용할 수 없습니다.";
  return `<div class="owner-heading"><div><h1>관리 개요</h1><p>Lab 운영 웹의 최근 상태와 수집 연결을 확인합니다.</p></div><a class="button" href="/admin">다시 조회</a></div><div class="owner-notice"><strong>오너 전용 · 조회 전용</strong><p>등록된 Lab 운영 웹만 표시합니다. 프로젝트 소개에 있는 클라이언트 앱은 이 서버의 운영 대상에 포함되지 않습니다.</p></div>${collectionNotice(data)}<div class="owner-metrics"><section class="owner-metric" aria-labelledby="web-status-title"><span id="web-status-title">웹 생존 상태</span><strong>${webTitle}</strong><p>${webReason}</p><p>${web.observedAt ? `근거 시각 ${eventTime(web.observedAt)} KST` : "근거 시각 없음"}</p></section><section class="owner-metric" aria-labelledby="db-status-title"><span id="db-status-title">DB 준비 상태</span><strong>미연결</strong><p>이 콘솔에는 DB 준비 상태 조회가 연결되지 않았습니다. 웹 생존 상태로 DB 상태를 판단하지 않습니다.</p></section><section class="owner-metric" aria-labelledby="collector-status-title"><span id="collector-status-title">상태 이벤트 수집</span><strong>${collectionNames[data.collection.state]}</strong><p>${data.collection.collectedAt ? `마지막 수집 ${eventTime(data.collection.collectedAt)} KST` : "확인할 수 있는 수집 시각이 없습니다."}</p><p>수집 자료는 5분을 기준으로 신선도를 구분합니다.</p></section></div><div class="owner-columns"><section class="owner-card"><div class="owner-card-heading"><h2>등록된 운영 대상</h2>${badge("1개 대상")}</div><ul class="owner-registry"><li><div><strong>${escapeHtml(data.scope.label)}</strong><p>${escapeHtml(data.scope.project)} · 운영 · web</p></div>${badge("상태 이벤트")}</li></ul><p class="owner-caption">여러 프로젝트·개발 환경·NAS는 연결된 자료가 생긴 뒤 추가합니다.</p></section><section class="owner-card"><h2>자료 연결</h2><dl class="owner-sources"><div><dt>Docker 상태 이벤트</dt><dd>${collectionNames[data.collection.state]}</dd></div><div><dt>앱 구조화 로그</dt><dd>미연결</dd></div><div><dt>CPU·메모리·배포 이력</dt><dd>미연결</dd></div></dl></section></div><section class="owner-card"><div class="owner-card-heading"><h2>최근 상태 이벤트</h2><a class="button" href="/admin/logs">서버 로그 보기</a></div><p class="owner-caption">최근 ${data.filters.range === "1h" ? "1시간" : "15분"} 조회 결과 중 최신 5개 이벤트입니다.</p>${data.events.length ? eventList(data.events.slice(0, 5), data) : emptyState(data)}</section><section class="owner-card">${freshness(data)}</section>`;
}

function emptyState(data: OwnerConsoleData): string {
  const available = data.collection.state === "fresh" || data.collection.state === "empty" || data.collection.state === "stale";
  return `<div class="owner-empty"><h3>${available ? "조회 조건에 맞는 이벤트가 없습니다." : "표시할 수 있는 이벤트가 없습니다."}</h3><p>${available ? "선택한 기간·수준·이벤트·검색어를 확인해 주세요. 이 결과는 웹의 현재 정상 상태를 뜻하지 않습니다." : "수집 자료 연결을 확인한 뒤 다시 조회해 주세요. 이벤트가 없다는 뜻으로 해석하지 않습니다."}</p></div>`;
}

function filters(data: OwnerConsoleData): string {
  const selected = (value: string, current: string) => value === current ? ' selected' : "";
  return `<form class="owner-filters" method="get" action="/admin/logs" aria-label="로그 조회 조건"><label for="log-environment">환경<select id="log-environment" name="environment"><option value="prod">운영</option></select></label><label for="log-service">서비스<select id="log-service" name="service"><option value="web">Lab 웹</option></select></label><label for="log-level">수준<select id="log-level" name="level">${data.options.levels.map(level => `<option value="${level}"${selected(level, data.filters.level)}>${level === "all" ? "전체 수준" : `${levelNames[level]} · ${level}`}</option>`).join("")}</select></label><label for="log-range">기간<select id="log-range" name="range"><option value="15m"${selected("15m", data.filters.range)}>최근 15분</option><option value="1h"${selected("1h", data.filters.range)}>최근 1시간</option></select></label><button class="primary" type="submit">조회</button><div class="owner-filter-more"><label for="log-event">이벤트<select id="log-event" name="event"><option value="all">전체 이벤트</option>${data.options.events.map(event => `<option value="${escapeHtml(event)}"${selected(event, data.filters.event)}>${escapeHtml(eventDescriptions[event][0])}</option>`).join("")}</select></label><label for="log-search">설명·코드 검색<input id="log-search" type="search" name="q" value="${escapeHtml(data.filters.q)}" maxlength="160" aria-describedby="log-search-hint"><span id="log-search-hint">고정된 한국어 설명과 이벤트 코드에서 검색합니다. 최대 80자.</span></label></div></form>`;
}

function logs(data: OwnerConsoleData): string {
  const pagination = data.pagination;
  return `<div class="owner-heading"><div><h1>서버 로그</h1><p>Lab 운영 웹의 Docker 상태 이벤트를 최신순으로 확인합니다.</p></div><a class="button" href="${escapeHtml(refreshLink(data))}">다시 조회</a></div>${collectionNotice(data)}<section class="owner-card"><div class="owner-card-heading"><h2>조회 조건</h2>${badge("Lab 운영 웹")}</div>${filters(data)}<p class="owner-caption">등록된 운영 환경·웹 서비스만 조회할 수 있습니다. 앱의 자유 형식 로그와 실시간 스트리밍은 연결되지 않았습니다.</p></section><section class="owner-card" aria-labelledby="log-result-title"><div class="owner-card-heading"><h2 id="log-result-title">상태 이벤트</h2><a class="button" href="/admin/logs">조건 초기화</a></div>${freshness(data)}<div class="owner-filter-summary"><span>조건에 맞는 원본 이벤트 ${pagination.total}개 · ${pagination.page}/${pagination.totalPages}페이지</span><span>같은 정상 응답은 횟수로 묶어 표시합니다.</span></div>${data.events.length ? eventList(data.events, data) : emptyState(data)}<nav class="owner-actions" aria-label="로그 페이지">${pagination.previous ? `<a class="button" href="${escapeHtml(pagination.previous)}">이전 페이지</a>` : ""}${pagination.next ? `<a class="button" href="${escapeHtml(pagination.next)}">다음 페이지</a>` : ""}</nav><p class="owner-caption">수집 파일의 최근 ${data.collection.retainedCount}개 이벤트 안에서 조회합니다.${data.collection.truncated ? " 이전 이벤트는 보관 한도로 제외됐습니다." : ""} 페이지를 이동하는 동안 자료가 바뀌면 다시 조회해야 합니다.</p></section>`;
}

/** Accepts only the bounded, owner-checked DTO. No raw object is embedded in a script. */
export function renderOwnerConsole(data: OwnerConsoleData, csrf: string, page: Page): string {
  return `${toolbar(csrf, page)}<div class="owner-stack">${page === "/admin" ? overview(data) : logs(data)}</div>${detailDialog()}`;
}
