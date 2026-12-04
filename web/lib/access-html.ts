import "server-only";
import { randomBytes } from "node:crypto";
import { privateHeaders } from "./access";
import { STUDIO_NAME, STUDIO_THEME_INIT, STUDIO_CONTROLS_SCRIPT, STUDIO_SHELL_CSS, studioHeaderHtml, type StudioOwnerView } from "./studio-shell";
import { OWNER_CONSOLE_CSS, OWNER_CONSOLE_CONTROLS_SCRIPT } from "./owner-console-ui";
import { TRADING_DASHBOARD_CSS } from "./trading-dashboard";

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/** Only static UI code runs in the browser; auth and private state stay on the server. */
export function ownerHtml(title: string, body: string, method = "GET", page = "/login", status = 200, owner: StudioOwnerView | null = null, showOps = false, showCatalog = process.env.LAB_CATALOG_EDITOR === "1"): Response {
  const nonce = randomBytes(18).toString("base64");
  const headers = privateHeaders();
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; ${showCatalog ? "img-src 'self'; " : ""}form-action 'self'; frame-ancestors 'none'; base-uri 'none'`);
  const styles = [OWNER_CONSOLE_CSS, STUDIO_SHELL_CSS, ...(showCatalog ? [TRADING_DASHBOARD_CSS] : [])].join("\n");
  return new Response(method === "HEAD" ? null : `<!doctype html><html lang="ko" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)} | ${STUDIO_NAME}</title><script nonce="${nonce}">${STUDIO_THEME_INIT}</script><style nonce="${nonce}">${styles}</style></head><body><a class="skip-link" href="#main">본문으로 건너뛰기</a><div class="app-shell">${studioHeaderHtml(page, Boolean(owner), owner, showOps, showCatalog)}<div class="site-content"><main id="main">${body}</main><footer class="site-footer"><span>Lab · 작은 실험과 검증의 기록</span><a href="/blog">작업 기록</a></footer></div></div><script nonce="${nonce}">${OWNER_CONSOLE_CONTROLS_SCRIPT};${STUDIO_CONTROLS_SCRIPT}</script></body></html>`, { status, headers });
}
