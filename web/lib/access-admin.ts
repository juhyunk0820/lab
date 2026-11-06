import "server-only";
import { accessError, requireOwner } from "./access";
import { escapeHtml, ownerHtml } from "./access-html";
import { eventDescriptions, readOwnerLogSnapshot, recentEventGroups } from "./access-logs";

const seoulTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const levelNames = { INFO: "정보", WARN: "주의", ERROR: "오류" };

function eventTime(at: string) {
  return `<time datetime="${escapeHtml(at)}">${seoulTime.format(new Date(at))}</time>`;
}

export async function adminRead(request: Request): Promise<Response> {
  const session = await requireOwner(request);
  if (session instanceof Response) return session;
  const path = new URL(request.url).pathname.replace(/\/$/, "");
  const toolbar = `<div class="toolbar"><nav aria-label="관리 탐색"><a href="/admin"${path === "/admin" ? ' aria-current="page"' : ""}>관리 개요</a><a href="/admin/logs"${path === "/admin/logs" ? ' aria-current="page"' : ""}>서버 로그</a><a href="/">공개 화면</a></nav><form method="post" action="/logout"><input type="hidden" name="csrf" value="${escapeHtml(session.csrf)}"><button type="submit">로그아웃</button></form></div>`;
  if (path === "/admin") {
    return ownerHtml("운영 관리", `${toolbar}<h1>운영 관리</h1><p class="status">오너 로그인됨</p><section><h2>서버 로그</h2><p class="muted">허용한 Lab 운영 서비스의 수집 상태와 이벤트를 확인합니다.</p><p><a href="/admin/logs">서버 로그 확인</a></p></section><section><h2>준비 중인 관리 기능</h2><p class="muted">초안 편집·발행, 배포·장애 기록은 아직 연결하지 않았습니다. 실제 배포·재시작은 이 화면에서 실행하지 않습니다.</p></section>`, request.method, "/admin");
  }
  if (path !== "/admin/logs") return accessError(request, 404, "ADMIN_PAGE_NOT_AVAILABLE", "아직 제공하지 않는 관리 화면입니다.");
  const snapshot = await readOwnerLogSnapshot(request);
  if (snapshot instanceof Response) return snapshot;
  const labels = { disconnected: "로그 수집 미연결", invalid: "수집 데이터 확인 필요", stale: "수집이 오래되었습니다", empty: "수집 완료 · 이벤트 없음", fresh: "최근 수집 완료" };
  const rows = recentEventGroups(snapshot.events).map((group) => {
    const latest = group[0];
    const [title, description] = eventDescriptions[latest.event];
    const repeated = group.length > 1;
    const times = repeated ? `<ul>${group.map((row) => `<li>${eventTime(row.at)}</li>`).join("")}</ul>` : "";
    return `<li class="log-entry"><div class="log-meta">${eventTime(latest.at)}<span class="log-level" data-level="${latest.level}">${levelNames[latest.level]}</span></div><div><strong>${title}</strong>${repeated ? ` <span class="muted">· ${group.length}회</span>` : ""}<p>${description}</p><details><summary>${repeated ? "점검 시각과 이벤트 코드" : "이벤트 코드"}</summary><code>${latest.event}</code>${times}</details></div></li>`;
  }).join("");
  return ownerHtml("서버 로그", `${toolbar}<h1>서버 로그</h1><p>Lab 운영 웹 <span class="muted">· 한국 시각 (KST)</span></p><p class="status" role="status">${labels[snapshot.state]}</p>${snapshot.collectedAt ? `<p class="muted">마지막 수집 ${eventTime(snapshot.collectedAt)}</p>` : ""}${snapshot.state === "stale" ? "<p>마지막 수집 후 5분이 지났습니다. 데스크탑의 감시 작업을 확인하세요.</p>" : ""}${rows ? `<h2>최근 이벤트</h2><ol class="log-list" aria-label="최근 서버 이벤트, 최신순">${rows}</ol>` : '<p class="muted">표시할 이벤트가 없습니다.</p>'}`, request.method, "/admin/logs");
}
