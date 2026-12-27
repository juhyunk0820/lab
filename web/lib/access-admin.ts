import "server-only";
import { accessError, denyUnconfiguredAdminRequest, matchesOwnerLoopback, requireOwner, ownerMenuView } from "./access";
import { ownerHtml } from "./access-html";
import { readKisReports, renderKisReports } from "./access-kis-reports";
import { opsProjectKey, opsProjectsPost, opsProjectsRead, showOpsMenu } from "./access-projects";
import { readOwnerConsoleData } from "./owner-console-data";
import { renderOwnerConsole } from "./owner-console-view";
import { renderOwnerHome } from "./owner-home-view";
import { renderUsage, renderUsageUnavailable, USAGE_PERIODS, type UsagePeriod } from "./owner-usage-view";
import type { StudioOwnerView } from "./studio-shell";

const catalogPath = /^\/admin\/catalog(?:\/|$)/;

function browserError(request: Request, response: Response, owner: StudioOwnerView | null = null): Response {
  if (!request.headers.get("accept")?.includes("text/html")) return response;
  const status = response.status;
  const auth = !owner || status === 401 || status === 503;
  const title = status === 401 ? "다시 로그인해 주세요" : status === 503 ? "운영 조회를 사용할 수 없습니다" : status === 409 ? "수집 자료가 바뀌었습니다" : "조회 조건을 확인해 주세요";
  const description = status === 401 ? "로그인 시간이 끝났거나 로그인 정보를 확인할 수 없습니다. 다시 로그인하면 오너 홈이 열립니다." : status === 503 ? "로그인 또는 운영 조회를 현재 사용할 수 없습니다. 잠시 후 로그인 화면에서 다시 시도해 주세요." : status === 409 ? "페이지를 이동하는 동안 수집 자료가 갱신됐습니다. 첫 페이지부터 다시 조회해 주세요." : "등록된 Lab 운영 웹의 허용된 조건만 조회할 수 있습니다. 오래된 페이지나 잘못된 조건을 초기화해 주세요.";
  return ownerHtml(title, `<section class="owner-card owner-auth-boundary"><h1>${title}</h1><p role="alert">${description}</p><div class="owner-actions"><a class="button primary" href="${auth ? "/login?reason=expired" : "/admin/logs"}">${auth ? "오너 로그인" : "첫 페이지 다시 조회"}</a><a class="button" href="/">홈으로</a></div></section>`, request.method, auth ? "/login" : "/admin/logs", status, auth ? null : owner);
}

/** Where the editing server answers on this computer, when the deployment names it. Only a loopback address is taken. */
function editorLink(): string | null {
  try {
    const url = new URL(process.env.LAB_CATALOG_EDITOR_LINK ?? "");
    return url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ? `${url.origin}/admin/catalog` : null;
  } catch { return null; }
}

let warned = false;
/**
 * The usage counters and the site summary live in modules the server status does not need (the graph, the catalog).
 * A failure there must not take the owner home away, so it is reported on the page instead of thrown.
 */
async function summaries<T>(read: (source: typeof import("./owner-home-data")) => Promise<T>): Promise<T | null> {
  try { return await read(await import("./owner-home-data")); }
  catch {
    if (!warned) console.warn("Lab owner home: the usage and site summaries could not be read");
    warned = true;
    return null;
  }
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
  if (path !== "/admin" && path !== "/admin/logs" && path !== "/admin/ai") return accessError(request, 404, "ADMIN_PAGE_NOT_AVAILABLE", "사용할 수 없는 관리 페이지입니다.");
  const showProjects = await showOpsMenu(request);
  const editor = process.env.LAB_CATALOG_EDITOR === "1";
  // Through the public address the menu and the home leave out what answers only on this computer.
  const away = !await matchesOwnerLoopback(request);
  if (path === "/admin/ai") {
    const asked = new URL(request.url).searchParams.get("period") ?? "";
    const period: UsagePeriod = Object.hasOwn(USAGE_PERIODS, asked) ? asked as UsagePeriod : "month";
    const read = await summaries(source => source.readUsageExtras());
    // The database wait is bounded, but a session that ended meanwhile must not receive the page.
    const current = await requireOwner(request);
    if (current instanceof Response) return browserError(request, current);
    return ownerHtml("AI 사용량", read ? renderUsage(read.usage, read.ask, period, editor) : renderUsageUnavailable(), request.method, path, read ? 200 : 503, ownerMenuView(current, away), showProjects);
  }
  const data = await readOwnerConsoleData(request);
  if (data instanceof Response) return browserError(request, data, ownerMenuView(session, away));
  if (path === "/admin/logs") return ownerHtml("서버 로그", renderOwnerConsole(data, path), request.method, path, 200, ownerMenuView(session, away), showProjects);
  const extras = await summaries(source => source.readOwnerExtras());
  const current = await requireOwner(request);
  if (current instanceof Response) return browserError(request, current);
  const home = renderOwnerHome({ owner: current.owner, local: !away, editor, editorUrl: away ? null : editorLink(), showOps: showProjects, console: data, extras }, renderOwnerConsole(data, path));
  return ownerHtml("오너 홈", home, request.method, path, 200, ownerMenuView(current, away), showProjects);
}

export async function adminPost(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (catalogPath.test(path)) return (await import("./access-catalog")).catalogRequest(request, path);
  const project = opsProjectKey(path);
  return project === undefined ? denyUnconfiguredAdminRequest(request) : opsProjectsPost(request, project);
}
