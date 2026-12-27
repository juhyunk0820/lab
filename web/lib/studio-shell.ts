/** Shared UI contracts only. Runtime identity belongs in markup, never static scripts. */
/** `away` is set when the owner came through the public address: pages that answer only on the server's own computer are left out of the menu. */
export type StudioOwnerView = { id: string; csrf: string; away?: boolean };
export const STUDIO_NAME = "Juhkang Lab";
// Public contact address the owner chose to publish (2026-12-08).
export const CONTACT_EMAIL = "kjh002899@gmail.com";
// Under /projects because the public gateway (ops/public-preview.conf) only forwards /, /projects/<slug> and /blog/<slug>.
export const STUDIO_TRADING_PATH = "/projects/kis-signals";
/** The knowledge graph, with a question form for the owner. Under /projects for the same gateway reason. */
export const STUDIO_GRAPH_PATH = "/projects/lab-graph";
export const STUDIO_PRIMARY_NAV = [
  { key: "studio", href: "/", label: "홈" },
  { key: "projects", href: "/projects", label: "프로젝트" },
  { key: "trading", href: STUDIO_TRADING_PATH, label: "시그널·전략" },
  { key: "graph", href: STUDIO_GRAPH_PATH, label: "지식 그래프" },
] as const;
export const STUDIO_ACTIVITY_LABEL = "최근 활동";
export const STUDIO_ACTIVITY_NAV = [
  { key: "blog", href: "/blog", label: "최근 작업 기록" },
  { key: "github", href: "/#github-activity", label: "최근 GitHub 커밋" },
] as const;
export const STUDIO_NAV = [...STUDIO_PRIMARY_NAV, ...STUDIO_ACTIVITY_NAV] as const;
export const STUDIO_MANAGEMENT_LABEL = "관리";
export const STUDIO_MANAGEMENT_NAV = [
  { key: "admin", href: "/admin", label: "오너 홈" },
  { key: "ai", href: "/admin/ai", label: "AI 사용량" },
  { key: "logs", href: "/admin/logs", label: "서버 로그" },
  { key: "kis-reports", href: "/admin/kis-reports", label: "KIS 모의투자 보고서", local: true },
] as const;
/** The owner's menu for where they signed in. */
export const managementNav = (owner: StudioOwnerView) => STUDIO_MANAGEMENT_NAV.filter(item => !(owner.away && "local" in item));

export const STUDIO_MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="32" height="32" aria-hidden="true" focusable="false"><defs><linearGradient id="lab-mark-wv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#f1f2fb"/></linearGradient><linearGradient id="lab-mark-gv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5868f0"/><stop offset="1" stop-color="#8a5fe6"/></linearGradient></defs><rect x="4" y="8" width="56" height="53" rx="16" fill="#d7dbef"/><rect x="4" y="4" width="56" height="53" rx="16" fill="url(#lab-mark-wv)" stroke="#e3e6f3"/><g stroke="#c7cbf3" stroke-width="3.2" stroke-linecap="round"><path d="M32 32L18 20M32 32L46 20M32 32V48M32 32L49 42"/></g><circle cx="32" cy="33.5" r="8" fill="#3f36a8" fill-opacity=".25"/><circle cx="32" cy="32" r="8" fill="url(#lab-mark-gv)"/><circle cx="29.5" cy="29.5" r="2.4" fill="#fff" fill-opacity=".55"/><circle cx="18" cy="21.2" r="5" fill="#3f36a8" fill-opacity=".2"/><circle cx="18" cy="20" r="5" fill="#7c86f5"/><circle cx="16.5" cy="18.5" r="1.4" fill="#fff" fill-opacity=".6"/><circle cx="46" cy="21.2" r="5" fill="#3f36a8" fill-opacity=".2"/><circle cx="46" cy="20" r="5" fill="#7c86f5"/><circle cx="44.5" cy="18.5" r="1.4" fill="#fff" fill-opacity=".6"/><circle cx="32" cy="49.2" r="5" fill="#3f36a8" fill-opacity=".2"/><circle cx="32" cy="48" r="5" fill="#7c86f5"/><circle cx="30.5" cy="46.5" r="1.4" fill="#fff" fill-opacity=".6"/><circle cx="49" cy="42" r="4.2" fill="#22b07d" stroke="#fff" stroke-width="2"/></svg>`;
export const STUDIO_THEME_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><g class="studio-sun"><circle cx="12" cy="12" r="3.8"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></g><path class="studio-moon" d="M20.4 14a8.5 8.5 0 0 1-10.4-10.4A8.5 8.5 0 1 0 20.4 14Z"/></svg>`;
export const STUDIO_MENU_ICON = `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path class="studio-menu-bars" d="M4 6h16M4 12h16M4 18h16"/><path class="studio-menu-cross" d="m6 6 12 12M18 6 6 18"/></svg>`;
export const STUDIO_ACTIVITY_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7"/></svg>`;
export const STUDIO_ACCOUNT_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="9" r="3"/><path d="M6 18a6 6 0 0 1 12 0"/></svg>`;
export const STUDIO_THEME_INIT = `(function(){try{document.documentElement.dataset.theme=localStorage.getItem('silver-a-theme')==='dark'?'dark':'light'}catch{document.documentElement.dataset.theme='light'}})()`;

export function activeStudioItem(path: string, hash = "") {
  if (path === "/") return hash === "#github-activity" ? "github" : "studio";
  if (path === STUDIO_TRADING_PATH) return "trading";
  if (path === STUDIO_GRAPH_PATH) return "graph";
  if (path === "/projects" || path.startsWith("/projects/")) return "projects";
  if (path === "/blog" || path.startsWith("/blog/")) return "blog";
  if (path === "/admin") return "admin";
  if (path === "/admin/ai") return "ai";
  if (path === "/admin/logs") return "logs";
  if (path === "/admin/kis-reports") return "kis-reports";
  if (path === "/admin/projects" || path.startsWith("/admin/projects/")) return "operations";
  return null;
}

/** Self-contained so the exact same controller can run under an HTML nonce. */
export function installStudioControls(): () => void {
  const themeButton = document.getElementById("theme-toggle");
  const themeLabel = document.getElementById("theme-label");
  const menuButton = document.getElementById("studio-menu-toggle");
  const panel = document.getElementById("studio-navigation");
  const header = document.getElementById("studio-header-inner");
  const brand = document.getElementById("studio-brand");
  const activity = document.getElementById("studio-activity") as HTMLDetailsElement | null;
  const management = document.getElementById("studio-management") as HTMLDetailsElement | null;
  if (!themeButton || !themeLabel || !menuButton || !panel || !header) return () => {};
  if (activity) activity.open = false;
  if (management) management.open = false;
  const links = Array.from(panel.querySelectorAll<HTMLAnchorElement>("a[href]"));
  let opened = false;
  // Next temporarily disables CSS smooth scrolling for route transitions.
  document.documentElement.dataset.scrollBehavior = "smooth";

  function renderTheme() {
    const dark = document.documentElement.dataset.theme === "dark";
    themeLabel!.textContent = dark ? "라이트로 보기" : "다크로 보기";
    themeButton!.setAttribute("aria-pressed", String(dark));
    themeButton!.setAttribute("title", themeLabel!.textContent!);
    themeButton!.hidden = false;
  }
  function closeMenu(returnFocus = false) {
    opened = false;
    // Move focus before making an exiting panel inaccessible.
    if (returnFocus || panel!.contains(document.activeElement)) menuButton!.focus();
    panel!.inert = true;
    panel!.setAttribute("aria-hidden", "true");
    panel!.hidden = true;
    menuButton!.setAttribute("aria-expanded", "false");
    menuButton!.setAttribute("title", "메뉴 열기");
  }
  function toggleMenu() {
    if (opened) { closeMenu(true); return; }
    opened = true;
    panel!.hidden = false;
    panel!.inert = false;
    panel!.setAttribute("aria-hidden", "false");
    menuButton!.setAttribute("aria-expanded", "true");
    menuButton!.setAttribute("title", "메뉴 닫기");
    links.find((link) => !link.hidden)?.focus();
  }
  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("silver-a-theme", next); } catch {}
    renderTheme();
  }
  function syncTheme(event: StorageEvent) {
    if (event.key !== "silver-a-theme" && event.key !== null) return;
    document.documentElement.dataset.theme = event.newValue === "dark" ? "dark" : "light";
    renderTheme();
  }
  function syncLocation() {
    const path = window.location.pathname;
    const hash = window.location.hash;
    for (const link of links) {
      const href = link.getAttribute("href");
      const active = href === "/" ? path === "/" && hash !== "#github-activity"
        : href === "/#github-activity" ? path === "/" && hash === "#github-activity"
        : href === "/projects/kis-signals" || href === "/projects/lab-graph" ? path === href
        : href === "/projects" ? (path === "/projects" || path.startsWith("/projects/")) && path !== "/projects/kis-signals" && path !== "/projects/lab-graph"
        : href === "/blog" ? path === "/blog" || path.startsWith("/blog/")
        : href === "/admin" ? path === "/admin"
        : href === "/admin/ai" || href === "/admin/logs" || href === "/admin/kis-reports" ? path === href
        : href === "/login" && path === "/login";
      if (active) link.setAttribute("aria-current", href?.includes("#") ? "location" : "page");
      else link.removeAttribute("aria-current");
    }
  }
  function home() {
    closeMenu();
    if (window.location.pathname === "/") {
      if (window.location.hash) window.location.hash = "";
      window.scrollTo({ top: 0, behavior: "auto" });
      syncLocation();
    }
  }
  function locationChanged() {
    closeMenu();
    syncLocation();
  }
  function selectLink(event: Event) {
    const link = (event.target as Element | null)?.closest?.("a[href]");
    if (!link || !panel!.contains(link)) return;
    // Next also handles same-page anchors with pushState (no hashchange event).
    for (const item of links) {
      if (item === link) item.setAttribute("aria-current", item.getAttribute("href")?.includes("#") ? "location" : "page");
      else item.removeAttribute("aria-current");
    }
    closeMenu();
    if (link.getAttribute("href") === "/") home();
  }
  function escape(event: KeyboardEvent) {
    if (event.key === "Escape" && opened) { event.preventDefault(); closeMenu(true); }
  }
  function outside(event: Event) {
    if (opened && event.target && !header!.contains(event.target as Node)) closeMenu();
  }
  closeMenu();
  renderTheme();
  syncLocation();
  menuButton.hidden = false;
  themeButton.addEventListener("click", toggleTheme);
  menuButton.addEventListener("click", toggleMenu);
  panel.addEventListener("click", selectLink);
  brand?.addEventListener("click", home);
  document.addEventListener("keydown", escape);
  document.addEventListener("pointerdown", outside);
  document.addEventListener("focusin", outside);
  window.addEventListener("storage", syncTheme);
  window.addEventListener("hashchange", locationChanged);
  window.addEventListener("popstate", locationChanged);
  return () => {
    closeMenu();
    themeButton.removeEventListener("click", toggleTheme);
    menuButton.removeEventListener("click", toggleMenu);
    panel.removeEventListener("click", selectLink);
    brand?.removeEventListener("click", home);
    document.removeEventListener("keydown", escape);
    document.removeEventListener("pointerdown", outside);
    document.removeEventListener("focusin", outside);
    window.removeEventListener("storage", syncTheme);
    window.removeEventListener("hashchange", locationChanged);
    window.removeEventListener("popstate", locationChanged);
  };
}

export const STUDIO_CONTROLS_SCRIPT = `(${installStudioControls.toString()})()`;

export const STUDIO_SHELL_CSS = `
:root{--interactive-edge:#c9cdf0;--interactive-surface:#f7f7fe}
:root[data-theme=dark]{--interactive-edge:#3a4170;--interactive-surface:#1d2238}
.app-shell{display:block;width:100%;margin:0;min-width:0}
.site-content{width:min(1160px,calc(100% - 48px));min-width:0;margin:0 auto;padding-top:24px}
.site-header{position:sticky;top:0;z-index:40;display:block;width:100%;height:auto;min-width:0;padding:0;background:transparent;border:0;border-bottom:1px solid var(--edge);font-size:15px}
.site-header::before{content:"";position:absolute;inset:0;z-index:-1;background:color-mix(in srgb,var(--bg) 84%,transparent);-webkit-backdrop-filter:saturate(1.4) blur(14px);backdrop-filter:saturate(1.4) blur(14px)}
.studio-header-inner{position:relative;display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:72px;width:min(1160px,calc(100% - 48px));margin:0 auto;padding:12px 0}
.studio-brand{display:inline-flex;align-items:center;gap:10px;min-height:44px;color:var(--ink);font-size:18px;font-weight:800;letter-spacing:-.02em;white-space:nowrap;text-decoration:none}
.studio-brand:hover{text-decoration:none}.studio-brand>svg,.studio-brand>span>svg{display:block;flex:none}
.studio-actions{display:flex;align-items:center;gap:8px}
.studio-actions .theme-toggle,.studio-menu-toggle{display:inline-grid;place-items:center;width:44px;height:44px;min-height:44px;padding:10px;border:1px solid var(--edge-strong,var(--edge));border-radius:999px;background:var(--glass,var(--paper));color:var(--ink);cursor:pointer}
.studio-actions .theme-toggle:is(:hover,:focus-visible),.studio-menu-toggle:is(:hover,:focus-visible){border-color:var(--interactive-edge,var(--edge));background:var(--interactive-surface,var(--paper))}
.studio-actions svg{display:block;flex:none}.studio-actions .theme-toggle svg{width:20px;height:20px}
.studio-control-label{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.studio-moon,.studio-menu-cross{display:none}[data-theme=dark] .studio-sun{display:none}[data-theme=dark] .studio-moon{display:block}
.studio-menu-toggle[aria-expanded=true] .studio-menu-bars{display:none}.studio-menu-toggle[aria-expanded=true] .studio-menu-cross{display:block}
.studio-menu{position:fixed;display:flex;flex-direction:column;gap:24px;inset-inline-end:0;top:73px;bottom:0;width:min(360px,100%);overflow:auto;padding:24px 20px;border:0;border-left:1px solid var(--edge);border-radius:0;background:var(--paper);box-shadow:-18px 0 38px rgb(21 26 45 / 8%);opacity:1;transform:translateX(0);transition:opacity 200ms ease-out,transform 200ms ease-out,display 200ms,background-color 180ms ease,color 180ms ease,border-color 180ms ease;transition-behavior:allow-discrete}
.studio-menu[hidden]{opacity:0;transform:translateX(100%);pointer-events:none}
@starting-style{.site-header .studio-menu:not([hidden]){opacity:0;transform:translateX(100%)}}
.studio-menu .site-nav{display:grid;flex:none;gap:4px;margin:0;padding:0}
.studio-menu :where(.site-nav a,.studio-activity-label,.studio-account-link){display:flex;align-items:center;min-height:44px;padding:10px 16px;border:1px solid transparent;border-radius:12px;color:var(--muted);font-size:15px;text-decoration:none}
.studio-menu :where(.site-nav a,.studio-activity-label,.studio-account-link):is(:hover,:focus-visible){border-color:var(--interactive-edge,var(--edge));background:var(--interactive-surface,var(--bg));color:var(--ink);box-shadow:0 2px 8px #0000000a;text-decoration:none}
.studio-menu a[aria-current]{border-color:transparent;background:var(--brand-soft,var(--panel));color:var(--brand-ink,var(--ink));font-weight:700}
.studio-activity-group{margin-top:8px;padding-top:8px;border-top:1px solid var(--edge)}
.studio-activity-label{gap:10px;list-style:none;cursor:pointer}.studio-activity-label::-webkit-details-marker{display:none}
.studio-activity-chevron{display:flex;margin-inline-start:auto;transition:transform 160ms ease}.studio-activity-group[open] .studio-activity-chevron{transform:rotate(90deg)}
.studio-activity-children{display:grid;gap:4px;margin-left:18px;padding-left:10px;border-left:1px solid var(--edge)}
.studio-activity-group:not([open]) .studio-activity-children{display:none}
.studio-menu-account{flex:none;margin-top:auto;padding-top:16px;border-top:1px solid var(--edge)}
.studio-account-link{gap:10px;border-color:var(--edge);background:var(--panel,var(--bg));color:var(--ink);font-weight:600}.studio-account-link>span{display:flex;flex:none}
.studio-account-identity{display:flex;align-items:center;gap:10px;padding:4px 12px 14px;min-width:0}.studio-account-identity>span{display:flex;flex:none}.studio-account-identity>div{min-width:0}.studio-account-id{display:block;font-size:15px;font-weight:600;overflow-wrap:anywhere}.studio-account-role{display:block;color:var(--muted);font-size:13px}
.studio-menu-account form{margin:0}.studio-account-logout{display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;padding:10px 16px;border:1px solid var(--edge);border-radius:999px;background:var(--panel,var(--bg));color:var(--ink);font-size:15px;cursor:pointer}
.site-header [hidden]{display:none!important}.site-header :where(a,button,summary):focus-visible{outline:2px solid var(--accent);outline-offset:3px}
:root{scroll-padding-top:96px;scroll-behavior:smooth}.skip-link{z-index:100}
body,.site-header,.app-shell :where(.panel,.box,.site-footer,input,textarea,select,th,td){transition:background-color 180ms ease,color 180ms ease,border-color 180ms ease}
.studio-brand,.app-shell :where(button,.button,.primary),.studio-menu :where(a,summary){transition:background-color 160ms ease,color 160ms ease,border-color 160ms ease,box-shadow 160ms ease,transform 120ms ease-out}
.app-shell :where(button,.button,.primary):not(:disabled):active{transform:translateY(1px)}
.app-shell :where(button,.button):not(:disabled):is(:hover,:focus-visible){border-color:var(--interactive-edge);background:var(--interactive-surface);color:var(--ink)}
.app-shell .primary:is(:hover,:focus-visible){border-color:transparent;background:var(--brand,var(--accent));color:#fff;filter:brightness(1.05)}
@media(hover:hover) and (pointer:fine){.studio-brand:hover{opacity:.8}.app-shell :where(button,.button,.primary):not(:disabled):hover{box-shadow:0 3px 8px #00000012}}
@media(max-width:480px){.studio-header-inner{min-height:62px;width:calc(100% - 28px);gap:10px}.studio-brand{gap:7px;font-size:15px}.studio-brand>svg,.studio-brand>span>svg{width:29px;height:29px}.studio-actions{gap:7px}.studio-menu{top:63px;inset-inline-end:0;width:min(360px,100%);padding:22px 18px}.site-content{width:calc(100% - 28px);padding-top:16px}}
@media(prefers-reduced-motion:reduce){:root{scroll-behavior:auto}body,.app-shell *{transition:none!important;animation:none!important}.app-shell :where(button,.button,.primary,.project-card):active,.project-card:hover{transform:none!important}}
`;

function escapeStudioText(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/** The caller supplies only the verified owner display projection, never the session. */
export function studioHeaderHtml(page: string, isOwner: boolean, owner: StudioOwnerView | null = null, showOps = false, showCatalog = false): string {
  const accountOwner = isOwner ? owner : null;
  const active = activeStudioItem(page);
  const renderLink = (item: { href: string; key: string; label: string }) => `<a href="${item.href}"${item.key === active ? ' aria-current="page"' : ""}>${item.label}</a>`;
  const links = STUDIO_PRIMARY_NAV.map(renderLink).join("") + `<details id="studio-activity" class="studio-activity-group" aria-labelledby="studio-activity-title"><summary id="studio-activity-title" class="studio-activity-label">${STUDIO_ACTIVITY_LABEL}<span class="studio-activity-chevron">${STUDIO_ACTIVITY_ICON}</span></summary><div class="studio-activity-children">${STUDIO_ACTIVITY_NAV.map(renderLink).join("")}</div></details>`;
  const management = accountOwner ? `<details id="studio-management" class="studio-activity-group" aria-labelledby="studio-management-title"><summary id="studio-management-title" class="studio-activity-label">${STUDIO_MANAGEMENT_LABEL}<span class="studio-activity-chevron">${STUDIO_ACTIVITY_ICON}</span></summary><div class="studio-activity-children">${managementNav(accountOwner).map(renderLink).join("")}${showOps ? renderLink({ key: "operations", href: "/admin/projects", label: "프로젝트 운영" }) : ""}${showCatalog ? `<a href="/admin/catalog"${page.startsWith("/admin/catalog") ? ' aria-current="page"' : ""}>콘텐츠 편집</a>` : ""}</div></details>` : "";
  const accountIcon = `<span>${STUDIO_ACCOUNT_ICON}</span>`;
  const account = accountOwner ? `<div class="studio-account-identity">${accountIcon}<div><span class="studio-account-id">${escapeStudioText(accountOwner.id)}</span><span class="studio-account-role">오너</span></div></div><form method="post" action="/logout"><input type="hidden" name="csrf" value="${escapeStudioText(accountOwner.csrf)}"><button class="studio-account-logout" type="submit">로그아웃</button></form>` : `<a id="studio-login" class="studio-account-link" href="/login"${page === "/login" ? ' aria-current="page"' : ""}>${accountIcon}로그인하기</a>`;
  return `<header class="site-header"><div id="studio-header-inner" class="studio-header-inner"><a id="studio-brand" class="studio-brand" href="/" aria-label="Juhkang Lab 홈">${STUDIO_MARK}<span>${STUDIO_NAME}</span></a><div class="studio-actions"><button id="theme-toggle" class="theme-toggle" type="button" aria-pressed="false" aria-label="다크 테마" title="다크로 보기" hidden>${STUDIO_THEME_ICON}<span id="theme-label" class="studio-control-label">다크로 보기</span></button><button id="studio-menu-toggle" class="studio-menu-toggle" type="button" aria-label="탐색 메뉴" aria-expanded="false" aria-controls="studio-navigation" title="메뉴 열기" hidden>${STUDIO_MENU_ICON}</button></div><div id="studio-navigation" class="studio-menu" hidden><nav class="site-nav" aria-label="사이트 탐색">${links}${management}</nav><div class="studio-menu-account">${account}</div></div></div></header>`;
}
