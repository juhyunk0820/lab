import { createLoginFormToken, getOwnerSession, privateHeaders } from "../../lib/access";
import { escapeHtml, ownerHtml } from "../../lib/access-html";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (await getOwnerSession(request.headers.get("cookie"))) {
    const headers = privateHeaders();
    headers.set("Location", "/admin");
    return new Response(null, { status: 303, headers });
  }
  const token = await createLoginFormToken();
  const invalid = new URL(request.url).searchParams.get("error") === "invalid";
  return ownerHtml("로그인", `<section class="panel"><h1>로그인</h1>${token ? `${invalid ? '<p role="alert">아이디 또는 비밀번호를 확인해 주세요.</p>' : ""}<p class="muted">Lab 오너 계정으로 로그인합니다.</p><form method="post" action="/login/submit"><input type="hidden" name="csrf" value="${escapeHtml(token)}"><label class="field"><span>아이디</span><input name="username" autocomplete="username" maxlength="64" required></label><label class="field"><span>비밀번호</span><input name="password" type="password" autocomplete="current-password" maxlength="128" required></label><button class="primary" type="submit">로그인</button></form>` : '<p class="status" role="status">오너 로그인 미설정</p><p class="muted">오너 로그인 설정이 완료되지 않았습니다. 지금은 로그인할 수 없으며 관리 기능은 잠겨 있습니다.</p>'}<p class="muted">공개된 프로젝트와 작업 기록은 로그인 없이 볼 수 있습니다.</p><div class="actions"><a href="/">홈으로</a><a href="/projects">프로젝트 보기</a></div></section>`);
}
