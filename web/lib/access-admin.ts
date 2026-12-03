import "server-only";
import { accessError, denyUnconfiguredAdminRequest, matchesOwnerLoopback, requireOwner, ownerMenuView } from "./access";
import { ownerHtml } from "./access-html";
import { readKisReports, renderKisReports } from "./access-kis-reports";
import { opsProjectKey, opsProjectsPost, opsProjectsRead, showOpsMenu } from "./access-projects";
import { readOwnerConsoleData } from "./owner-console-data";
import { renderOwnerConsole } from "./owner-console-view";
import type { StudioOwnerView } from "./studio-shell";

const catalogPath = /^\/admin\/catalog(?:\/|$)/;

function browserError(request: Request, response: Response, owner: StudioOwnerView | null = null): Response {
  if (!request.headers.get("accept")?.includes("text/html")) return response;
  const status = response.status;
  const auth = !owner || status === 401 || status === 503;
  const title = status === 401 ? "다시 로그인해 주세요" : status === 503 ? "운영 조회를 사용할 수 없습니다" : status === 409 ? "수집 자료가 바뀌었습니다" : "조회 조건을 확인해 주세요";
  const description = status === 401 ? "로그인 시간이 끝났거나 로그인 정보를 확인할 수 없습니다. 다시 로그인한 뒤 홈에서 관리 화면을 열어 주세요." : status === 503 ? "로그인 또는 운영 조회를 현재 사용할 수 없습니다. 잠시 후 로그인 화면에서 다시 시도해 주세요." : status === 409 ? "페이지를 이동하는 동안 수집 자료가 갱신됐습니다. 첫 페이지부터 다시 조회해 주세요." : "등록된 Lab 운영 웹의 허용된 조건만 조회할 수 있습니다. 오래된 페이지나 잘못된 조건을 초기화해 주세요.";
  return ownerHtml(title, `<section class="owner-card owner-auth-boundary"><h1>${title}</h1><p role="alert">${description}</p><div class="owner-actions"><a class="button primary" href="${auth ? "/login?reason=expired" : "/admin/logs"}">${auth ? "오너 로그인" : "첫 페이지 다시 조회"}</a><a class="button" href="/">홈으로</a></div></section>`, request.method, auth ? "/login" : "/admin/logs", status, auth ? null : owner);
}

export async function adminRead(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/\/$/, "");
  if (catalogPath.test(path)) return (await import("./access-catalog")).catalogRequest(request, path);
  const project = opsProjectKey(path);
  if (project !== undefined) return opsProjectsRead(request, project);
  if (path === "/admin/kis-reports" && !await matchesOwnerLoopback(request)) {
    return accessError(request, 404, "ADMIN_PAGE_NOT_AVAILABLE", "사용할 수 없는 관리 페이지입니다.");
  }
  const session = await requireOwner(request);
  if (session instanceof Response) return browserError(request, session);
  if (path === "/admin/kis-reports") {
    const reports = await readKisReports();
    const showProjects = await showOpsMenu(request);
    const current = await requireOwner(request);
    if (current instanceof Response) return browserError(request, current);
    return ownerHtml("KIS 모의투자 보고서", renderKisReports(reports), request.method, path,
      reports === null ? 503 : 200, ownerMenuView(current), showProjects);
  }
  if (path !== "/admin" && path !== "/admin/logs") return accessError(request, 404, "ADMIN_PAGE_NOT_AVAILABLE", "사용할 수 없는 관리 페이지입니다.");
  const showProjects = await showOpsMenu(request);
  const data = await readOwnerConsoleData(request);
  if (data instanceof Response) return browserError(request, data, ownerMenuView(session));
  return ownerHtml(path === "/admin" ? "관리 개요" : "서버 로그", renderOwnerConsole(data, path), request.method, path, 200,
    ownerMenuView(session), showProjects);
}

export async function adminPost(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (catalogPath.test(path)) return (await import("./access-catalog")).catalogRequest(request, path);
  const project = opsProjectKey(path);
  return project === undefined ? denyUnconfiguredAdminRequest(request) : opsProjectsPost(request, project);
}
