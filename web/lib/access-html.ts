import "server-only";
import { randomBytes } from "node:crypto";
import { privateHeaders } from "./access";

// These scripts are static UI code: they never receive or read auth/form/log data.
const themeInit = `(function(){try{document.documentElement.dataset.theme=localStorage.getItem('silver-a-theme')==='dark'?'dark':'light'}catch{document.documentElement.dataset.theme='light'}})()`;
const themeControls = `(function(){
  var button=document.getElementById('theme-toggle');
  function render(){var dark=document.documentElement.dataset.theme==='dark';button.textContent=dark?'라이트로 보기':'다크로 보기';button.setAttribute('aria-pressed',String(dark));}
  button.addEventListener('click',function(){var next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;try{localStorage.setItem('silver-a-theme',next)}catch{}render()});
  window.addEventListener('storage',function(event){if(event.key!=='silver-a-theme'&&event.key!==null)return;document.documentElement.dataset.theme=event.newValue==='dark'?'dark':'light';render()});
  render();button.hidden=false;
})()`;

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/** Only static theme code runs in the browser; auth and private state stay on the server. */
export function ownerHtml(title: string, body: string, method = "GET", page: "/login" | "/admin" | "/admin/logs" = "/login"): Response {
  const nonce = randomBytes(18).toString("base64");
  const headers = privateHeaders();
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`);
  const accountLink = page === "/login" ? '<a href="/login" aria-current="page">로그인</a>' : `<a href="/admin"${page === "/admin" ? ' aria-current="page"' : ""}>운영 관리</a>`;
  return new Response(method === "HEAD" ? null : `<!doctype html><html lang="ko" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)} | 나의 Lab</title><script nonce="${nonce}">${themeInit}</script><style nonce="${nonce}">
    :root{color-scheme:light;--bg:#fff;--paper:#f9f9f8;--ink:#262729;--muted:#565961;--edge:#b8bbbf;--accent:#434650}
    :root[data-theme="dark"]{color-scheme:dark;--bg:#191b1d;--paper:#27292d;--ink:#eff0ef;--muted:#bdc1c6;--edge:#505359;--accent:#d1d3dc}
    *{box-sizing:border-box}html{min-width:320px;scroll-padding-top:18px}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 "Segoe UI","Malgun Gothic",sans-serif;word-break:keep-all;overflow-wrap:anywhere;-webkit-text-size-adjust:100%}.wrap{width:min(1100px,92%);margin-inline:auto}.site-header{display:flex;align-items:center;gap:14px;min-height:52px;justify-content:space-between;border-bottom:1px solid var(--edge);font-size:13px}.brand{flex:none;font-weight:700;letter-spacing:.04em}.site-nav{display:flex;align-items:center;justify-content:flex-end;gap:18px;flex-wrap:wrap}.site-nav [aria-current="page"],.toolbar [aria-current="page"]{text-decoration:underline}.skip-link{position:fixed;top:8px;left:16px;z-index:100;transform:translateY(-160%);padding:9px 14px;border:1px solid var(--accent);border-radius:4px;background:var(--bg)}.skip-link:focus{transform:translateY(0)}a{color:inherit;text-decoration:none;text-underline-offset:3px}a:hover{text-decoration:underline}[hidden]{display:none!important}main{padding-block:24px}.panel{max-width:620px;margin:24px auto;padding:32px;border:1px solid var(--edge);border-radius:4px;background:var(--paper)}h1{font-size:clamp(30px,4vw,49px);line-height:1.2;letter-spacing:-.07em;margin:0 0 24px}h2{font-size:22px;letter-spacing:-.055em}p{max-width:75ch}.muted{color:var(--muted)}.status{font-weight:700}.field{display:block;margin:20px 0;font-size:12px}.field span{display:block;margin-bottom:7px}input{font:inherit;width:100%;padding:10px 12px;border:1px solid var(--edge);border-radius:4px;background:var(--bg);color:var(--ink)}button,.button{font:inherit;font-size:13px;padding:5px 12px;border:1px solid var(--edge);border-radius:4px;background:var(--paper);color:var(--ink);cursor:pointer}.primary{background:var(--accent);color:var(--bg)}:where(a,button,input,[tabindex]):focus-visible{outline:2px solid var(--accent);outline-offset:3px}.actions{display:flex;gap:20px;align-items:center;flex-wrap:wrap;margin-top:24px}.toolbar{display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap;margin-bottom:24px}.toolbar nav{display:flex;gap:18px;flex-wrap:wrap}.table{overflow:auto}table{border-collapse:collapse;width:100%;white-space:nowrap}th,td{text-align:left;padding:12px;border-bottom:1px solid var(--edge)}.site-footer{display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;border-top:1px solid var(--edge);padding:15px 0;margin-top:28px;color:var(--muted);font-size:12px}@media(max-width:650px){.wrap{width:94%}.site-header{min-height:48px;gap:8px;padding-block:8px}.site-nav{gap:8px}.panel{padding:24px;margin:12px auto}}@media(max-width:380px){.site-header{flex-wrap:wrap}}
    </style></head><body><a class="skip-link" href="#main">본문으로 건너뛰기</a><div class="wrap"><header class="site-header"><a class="brand" href="/" aria-label="Lab 홈">나의 Lab</a><nav class="site-nav" aria-label="사이트 탐색"><a href="/projects">프로젝트</a><a href="/blog">작업 기록</a>${accountLink}<button id="theme-toggle" class="theme-toggle" type="button" aria-pressed="false" aria-label="다크 테마" hidden>다크로 보기</button></nav></header><main id="main">${body}</main><footer class="site-footer"><span>Lab · 작은 실험과 검증의 기록</span><a href="/blog">작업 기록</a></footer></div><script nonce="${nonce}">${themeControls}</script></body></html>`, { status: 200, headers });
}
