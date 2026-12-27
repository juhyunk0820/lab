import { loginOwner } from "../../../lib/access";
import { escapeHtml, ownerHtml } from "../../../lib/access-html";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A browser that posts a login form left open past its ten minutes gets a page with a way back, not raw JSON. */
export async function POST(request: Request) {
  const response = await loginOwner(request);
  if (response.status < 400 || !request.headers.get("accept")?.includes("text/html")) return response;
  const { code, message } = await response.json() as { code: string; message: string };
  const text = code === "CSRF_REJECTED" ? "로그인 화면을 연 지 10분이 지났거나 이미 한 번 보낸 화면입니다. 새로 연 뒤 다시 입력해 주세요." : message;
  const page = ownerHtml("오너 로그인", `<section class="owner-card owner-auth-boundary"><h1>로그인하지 못했습니다</h1><p role="alert">${escapeHtml(text)}</p><div class="owner-actions"><a class="button primary" href="/login">로그인 화면 새로 열기</a><a class="button" href="/">홈으로</a></div></section>`, "POST", "/login", response.status);
  const retry = response.headers.get("Retry-After");
  if (retry) page.headers.set("Retry-After", retry);
  return page;
}
