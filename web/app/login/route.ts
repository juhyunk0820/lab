import { createLoginFormToken, getOwnerPasswordPolicy, getOwnerSession, privateHeaders, requestEnvelopeError } from "../../lib/access";
import { escapeHtml, ownerHtml } from "../../lib/access-html";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const invalidRequest = requestEnvelopeError(request);
  if (invalidRequest) return invalidRequest;
  if (await getOwnerSession(request.headers.get("cookie"))) {
    const headers = privateHeaders();
    headers.set("Location", "/");
    return new Response(null, { status: 303, headers });
  }
  const token = await createLoginFormToken();
  const policy = await getOwnerPasswordPolicy();
  const maximum = policy?.maxCodePoints ?? 32;
  const policyHint = maximum === 128 ? "기존 계정은 재설정 전까지 유니코드 문자 기준 10~128자로 로그인할 수 있습니다. 새 등록 기준은 10~32자입니다." : "비밀번호는 유니코드 문자 기준 10~32자입니다.";
  const query = new URL(request.url).searchParams;
  const invalid = query.get("error") === "invalid";
  const expired = query.get("reason") === "expired";
  return ownerHtml("오너 로그인", `<section class="owner-card owner-login" aria-labelledby="login-title"><h1 id="login-title">오너 로그인</h1><p>Lab 오너 계정으로 로그인합니다. 로그인 후 홈으로 돌아가며, 홈에서 관리 화면을 열 수 있습니다.</p>${token ? `${invalid ? '<div class="owner-notice" data-tone="error" role="alert" id="login-error"><strong>로그인 정보를 확인해 주세요.</strong><p>아이디 또는 비밀번호가 일치하지 않습니다. 다시 입력해 주세요.</p></div>' : expired ? '<div class="owner-notice" role="status"><strong>다시 로그인해 주세요.</strong><p>로그인 시간이 끝났거나 로그인 정보를 확인할 수 없습니다.</p></div>' : ""}<form method="post" action="/login/submit"><input type="hidden" name="csrf" value="${escapeHtml(token)}"><label class="field" for="owner-username"><span>아이디</span><input id="owner-username" name="username" autocomplete="username" maxlength="64" autocapitalize="none" spellcheck="false"${invalid ? ' aria-invalid="true" aria-describedby="login-error"' : ""} required></label><label class="field" for="owner-password"><span>비밀번호</span><input id="owner-password" name="password" type="password" autocomplete="current-password" maxlength="${maximum * 2}" pattern="[\\s\\S]{10,${maximum}}" title="유니코드 문자 기준 10~${maximum}자" aria-describedby="password-policy${invalid ? " login-error" : ""}"${invalid ? ' aria-invalid="true"' : ""} required></label><p id="password-policy" class="owner-policy">${policyHint}</p><button class="primary" type="submit">로그인</button></form>` : '<div class="owner-notice" role="status"><strong>오너 로그인 미설정</strong><p>오너 로그인 설정이 완료되지 않았습니다. 지금은 로그인할 수 없으며 관리 기능은 잠겨 있습니다.</p></div>'}<p class="owner-policy">공개된 프로젝트와 작업 기록은 로그인 없이 볼 수 있습니다.</p><div class="owner-actions"><a class="button" href="/">홈으로</a><a class="button" href="/projects">프로젝트 보기</a></div></section>`);
}
