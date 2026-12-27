import "server-only";
import { randomBytes } from "node:crypto";
import { privateHeaders } from "./access";
import { STUDIO_NAME, STUDIO_THEME_INIT, STUDIO_CONTROLS_SCRIPT, STUDIO_SHELL_CSS, studioHeaderHtml, type StudioOwnerView } from "./studio-shell";
import { OWNER_CONSOLE_CSS, OWNER_CONSOLE_CONTROLS_SCRIPT } from "./owner-console-ui";
import { OWNER_HOME_CSS } from "./owner-home-ui";
import { TRADING_DASHBOARD_CSS } from "./trading-dashboard";

const CONTENT_EDITOR_CSS = `
.catalog-areas{margin-bottom:18px}.catalog-photo-library code{font-size:11px;overflow-wrap:anywhere;user-select:all}
.catalog-diff{max-height:460px;overflow:auto;padding:12px;border:1px solid var(--edge);border-radius:7px;font:12px/1.7 ui-monospace,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.catalog-diff span{display:block}.catalog-diff [data-kind=add]{background:color-mix(in srgb,#2e9e5b 16%,transparent)}.catalog-diff [data-kind=remove]{background:color-mix(in srgb,#d64545 16%,transparent)}
.md-body{line-height:1.8;overflow-wrap:anywhere}.md-body :where(h2,h3,h4,h5,h6){margin:24px 0 8px;font-size:17px}.md-body :where(p,ul,ol,pre,blockquote,.md-table){margin:0 0 12px}.md-body :where(ul,ol){padding-left:22px}
.catalog-badges{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px}.owner-badge[data-tone=warn]{border-color:var(--warn);color:var(--warn)}.catalog-incidents{margin:6px 0 14px;padding-left:20px;font-size:13px}
.service-state{white-space:nowrap}.service-state::before{content:"";display:inline-block;width:8px;height:8px;margin:0 6px 0 4px;border-radius:50%;background:var(--muted)}.service-state[data-state=healthy]::before{background:#22b07d}.service-state[data-state=stopped]::before{background:#d64545}
.view-chart{display:block;width:100%;height:170px;margin:16px 0 6px;border-bottom:1px solid var(--edge-strong)}.view-axis{display:flex;justify-content:space-between;gap:12px;margin:0 0 14px;color:var(--muted);font-size:12px}.view-chart .bar{fill:var(--accent)}.view-chart .hit{fill:transparent}.view-chart g:hover .hit{fill:var(--panel)}.view-table td{font-variant-numeric:tabular-nums}
.md-body img{display:inline-block;max-width:100%;height:auto}.md-body pre,.md-table{overflow:auto}.md-body pre{padding:12px;border:1px solid var(--edge);border-radius:7px}.md-body :where(th,td){padding:6px 10px;border:1px solid var(--edge);text-align:left}
`;

/** The same font files as the public pages. The policy lets a stylesheet in only with this response's nonce. */
const FONT_CSS = "/fonts/pretendard/pretendard.css";

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/** Only static UI code runs in the browser; auth and private state stay on the server. */
export function ownerHtml(title: string, body: string, method = "GET", page = "/login", status = 200, owner: StudioOwnerView | null = null, showOps = false, showCatalog = process.env.LAB_CATALOG_EDITOR === "1"): Response {
  const nonce = randomBytes(18).toString("base64");
  const headers = privateHeaders();
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; font-src 'self'; ${showCatalog ? "img-src 'self'; " : ""}form-action 'self'; frame-ancestors 'none'; base-uri 'none'`);
  const styles = [OWNER_CONSOLE_CSS, STUDIO_SHELL_CSS, OWNER_HOME_CSS, ...(showCatalog ? [TRADING_DASHBOARD_CSS, CONTENT_EDITOR_CSS] : [])].join("\n");
  return new Response(method === "HEAD" ? null : `<!doctype html><html lang="ko" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)} | ${STUDIO_NAME}</title><script nonce="${nonce}">${STUDIO_THEME_INIT}</script><link rel="stylesheet" href="${FONT_CSS}" nonce="${nonce}"><style nonce="${nonce}">${styles}</style></head><body><a class="skip-link" href="#main">본문으로 건너뛰기</a><div class="app-shell">${studioHeaderHtml(page, Boolean(owner), owner, showOps, showCatalog)}<div class="site-content"><main id="main">${body}</main><footer class="site-footer"><span>Lab · 작은 실험과 검증의 기록</span><a href="/blog">작업 기록</a></footer></div></div><script nonce="${nonce}">${OWNER_CONSOLE_CONTROLS_SCRIPT};${STUDIO_CONTROLS_SCRIPT}</script></body></html>`, { status, headers });
}
