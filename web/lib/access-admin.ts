import "server-only";
import { accessError, requireOwner } from "./access";
import { escapeHtml, ownerHtml } from "./access-html";
import { readOwnerLogSnapshot } from "./access-logs";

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
  const rows = snapshot.events.map((event) => `<tr><td>${escapeHtml(event.at)}</td><td>${event.level}</td><td>${escapeHtml(event.event)}</td></tr>`).join("");
  return ownerHtml("서버 로그", `${toolbar}<h1>서버 로그</h1><p>프로젝트 <strong>lab-prod</strong> / 환경 <strong>prod</strong> / 서비스 <strong>web</strong></p><p class="status" role="status">${labels[snapshot.state]}</p>${snapshot.collectedAt ? `<p class="muted">마지막 수집: ${escapeHtml(snapshot.collectedAt)} (UTC)</p>` : ""}<p class="muted">등록된 이벤트 코드만 표시합니다. 원본 로그·자유 텍스트·비밀값은 제공하지 않습니다.</p>${snapshot.truncated ? '<p class="muted">최근 100건만 표시합니다.</p>' : ""}${rows ? `<div class="table" tabindex="0" role="region" aria-label="서버 이벤트"><table><thead><tr><th>시각 (UTC)</th><th>등급</th><th>이벤트</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">표시할 이벤트가 없습니다. 위의 수집 상태를 확인해 주세요.</p>'}`, request.method, "/admin/logs");
}
