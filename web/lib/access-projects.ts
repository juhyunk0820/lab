import "server-only";
import {
  accessError, matchesOwnerCsrf, matchesOwnerLoopback, ownerMenuView, privateHeaders, readSmallForm,
  requestEnvelopeError, requireOwner,
} from "./access";
import { escapeHtml, ownerHtml } from "./access-html";
import { KEY, OpsProjectError, parseRegistrationForm, projectQuery } from "./ops-project-contract";
import { listOpsProjects, readOpsProject, submitRegistration } from "./ops-project-db";
import { PROJECTS_PATH, renderProject, renderProjects } from "./ops-project-view";

export function opsProjectKey(path: string): string | null | undefined {
  if (path === PROJECTS_PATH) return null;
  if (!path.startsWith(`${PROJECTS_PATH}/`)) return undefined;
  const key = path.slice(PROJECTS_PATH.length + 1);
  return KEY.test(key) ? key : undefined;
}

const enabled = () => process.env.LAB_OPS_ENABLED === "1";
const matchesOpsOrigin = (request: Request) => matchesOwnerLoopback(request, process.env.LAB_OPS_ORIGIN);
export function showOpsMenu(request: Request): Promise<boolean> | false {
  return enabled() && matchesOpsOrigin(request);
}

type Session = Exclude<Awaited<ReturnType<typeof requireOwner>>, Response>;

async function authorize(request: Request): Promise<Session | Response> {
  const invalid = requestEnvelopeError(request);
  if (invalid) return invalid;
  if (!enabled()) return accessError(request, 404, "PROJECT_OPERATIONS_DISABLED", "프로젝트 운영 경로를 사용할 수 없습니다.");
  const session = await requireOwner(request);
  if (session instanceof Response) return session;
  if (!await matchesOpsOrigin(request)) return accessError(request, 403, "LOOPBACK_REQUIRED", "등록한 루프백 주소에서 다시 열어 주세요.");
  return session;
}

const wantsJson = (request: Request) => request.headers.get("accept")?.includes("application/json") === true;
function privateJson(request: Request, data: unknown) {
  const headers = privateHeaders();
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(request.method === "HEAD" ? null : JSON.stringify(data), { headers });
}

function browserError(request: Request, response: Response, key: string | null, session?: Session, message?: string): Response {
  if (wantsJson(request) || !request.headers.get("accept")?.includes("text/html")) return response;
  const status = response.status;
  const auth = status === 401 || !session;
  let destination = auth ? "/login?reason=expired" : key ? `${PROJECTS_PATH}/${key}` : PROJECTS_PATH;
  const retry = new URL(request.url).searchParams;
  if (session && key && status === 409 && retry.has("cursor")) {
    retry.delete("cursor");
    destination += `?${retry}`;
  }
  const title = status === 401 ? "다시 로그인해 주세요" : status === 503 ? "운영 조회를 사용할 수 없습니다"
    : status === 409 ? "다시 확인해 주세요" : "프로젝트 운영";
  return ownerHtml(title, `<section class="owner-card owner-auth-boundary"><h1>${title}</h1>
    <p role="alert">${escapeHtml(message ?? (status === 401 ? "오너 로그인이 필요합니다." : "등록한 루프백 주소와 요청 조건을 확인해 주세요."))}</p>
    <div class="owner-actions"><a class="button primary" href="${escapeHtml(destination)}">${auth ? "오너 로그인" : status === 409 && retry.get("tab") === "events" ? "첫 페이지 다시 조회" : "프로젝트 다시 열기"}</a>
    <a class="button" href="/admin">관리 개요</a></div></section>`, request.method, destination, status, ownerMenuView(session ?? null), Boolean(session));
}

function report(request: Request, error: unknown, key: string | null, session: Session): Response {
  if (error instanceof Response) return browserError(request, error, key);
  const failure = error instanceof OpsProjectError ? error
    : new OpsProjectError(503, "PROJECT_OPERATIONS_UNAVAILABLE", "운영 DB의 등록 정보와 관측 근거를 지금 확인할 수 없습니다.");
  return browserError(request, accessError(request, failure.status, failure.code, failure.message), key, session, failure.message);
}

async function reauthorize(request: Request): Promise<Session> {
  const session = await authorize(request);
  if (session instanceof Response) throw session;
  return session;
}

export async function opsProjectsRead(request: Request, key: string | null): Promise<Response> {
  const session = await authorize(request);
  if (session instanceof Response) return browserError(request, session, key);
  try {
    const { searchParams } = new URL(request.url);
    if (key === null) {
      const state = searchParams.get("state");
      if ([...searchParams.keys()].some(field => field !== "state") || searchParams.getAll("state").length > 1
        || (state !== null && state !== "archived")) {
        throw new OpsProjectError(400, "INVALID_PROJECT_FILTER", "프로젝트 목록 조건을 확인해 주세요.");
      }
      const projects = await listOpsProjects(state === "archived");
      const current = await reauthorize(request);
      if (wantsJson(request)) return privateJson(request, { projects });
      return ownerHtml("프로젝트 운영", renderProjects(projects, state === "archived", current.csrf),
        request.method, PROJECTS_PATH, 200, ownerMenuView(current), true);
    }
    const query = projectQuery(searchParams);
    const data = await readOpsProject(key, query);
    const current = await reauthorize(request);
    if (wantsJson(request)) return privateJson(request, data);
    return ownerHtml(data.project.name, renderProject(data, query, current.csrf), request.method, `${PROJECTS_PATH}/${key}`, 200, ownerMenuView(current), true);
  } catch (error) { return report(request, error, key, session); }
}

export async function opsProjectsPost(request: Request, key: string | null): Promise<Response> {
  const session = await authorize(request);
  if (session instanceof Response) return browserError(request, session, key);
  try {
    if (new URL(request.url).search) throw new OpsProjectError(400, "INVALID_REGISTRATION_FORM", "등록 요청 경로를 확인해 주세요.");
    // A 2,000-character description can occupy 24,000 URL-encoded bytes.
    const form = await readSmallForm(request, 32 * 1024);
    if (!form) throw new OpsProjectError(400, "INVALID_REGISTRATION_FORM", "등록 정보와 입력 형식을 확인해 주세요.");
    const current = await reauthorize(request);
    if (form.getAll("csrf").length !== 1 || !matchesOwnerCsrf(form.get("csrf")!, current)) {
      throw new OpsProjectError(403, "CSRF_REJECTED", "등록 화면을 새로 열어 주세요.");
    }
    const command = parseRegistrationForm(form, key);
    const target = await submitRegistration(key, command, async () => (await reauthorize(request)).owner);
    const headers = privateHeaders();
    headers.set("Location", `${PROJECTS_PATH}/${target}?tab=settings`);
    return new Response(null, { status: 303, headers });
  } catch (error) {
    if (key && error instanceof OpsProjectError && error.status === 409 && !wantsJson(request)
      && request.headers.get("accept")?.includes("text/html")) {
      try {
        await reauthorize(request);
        const query = projectQuery(new URLSearchParams("tab=settings"));
        const data = await readOpsProject(key, query);
        const current = await reauthorize(request);
        return ownerHtml(data.project.name, renderProject(data, query, current.csrf, error.message), request.method,
          `${PROJECTS_PATH}/${key}`, 409, ownerMenuView(current), true);
      } catch (readError) { return report(request, readError, key, session); }
    }
    return report(request, error, key, session);
  }
}
