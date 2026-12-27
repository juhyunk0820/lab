import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    try { return next(specifier, context); }
    catch (error) { if (specifier.startsWith(".") && error.code === "ERR_MODULE_NOT_FOUND") return next(`${specifier}.ts`, context); throw error; }
  },
});
const { ownerHtml } = await import("./access-html.ts");
const { STUDIO_THEME_INIT, STUDIO_NAV, STUDIO_MANAGEMENT_NAV, studioHeaderHtml, activeStudioItem } = await import("./studio-shell.ts");
const login = await import("../app/login/route.ts");
hook.deregister();

const pages = ["/login", "/admin", "/admin/logs"];
const syntheticOwner = { id: "theme-test-owner", csrf: "synthetic-logout-token" };
test("activity is a native disclosure that starts closed and retains both named children", () => {
  const html = studioHeaderHtml("/blog", false);
  assert.match(html, /<details id="studio-activity" class="studio-activity-group" aria-labelledby="studio-activity-title">/);
  assert.match(html, /<summary id="studio-activity-title"[^>]*>최근 활동/);
  assert.ok(!/<details[^>]*\bopen(?:[\s=>])/.test(html), "active activity pages still start collapsed");
  assert.match(html, /class="studio-activity-children"><a href="\/blog" aria-current="page">최근 작업 기록<\/a><a href="\/#github-activity">최근 GitHub 커밋<\/a>/);
  assert.ok(!html.includes('class="studio-menu-title"'));
});
async function output(page) {
  const response = ownerHtml("테마 검사", '<p>private-content-canary</p>', "GET", page, 200, page === "/login" ? null : syntheticOwner);
  const html = await response.text();
  const scripts = [...html.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)].map((match) => ({ nonce: match[1], code: match[2] }));
  return { response, html, scripts };
}

function browser(scripts, storage = new Map(), blocked = false, { hostname = "localhost", pathname = "/", hash = "", isOwner = false } = {}) {
  function events(target = {}) {
    const handlers = new Map();
    return Object.assign(target, {
      handlers,
      addEventListener(type, handler) { if (!handlers.has(type)) handlers.set(type, new Set()); handlers.get(type).add(handler); },
      removeEventListener(type, handler) { handlers.get(type)?.delete(handler); },
      dispatch(type, event = {}) { for (const handler of handlers.get(type) ?? []) handler({ target: target, ...event }); },
    });
  }
  function element(href) {
    return events({
      attrs: href ? { href } : {}, hidden: false, textContent: "",
      setAttribute(key, value) { this.attrs[key] = value; },
      getAttribute(key) { return this.attrs[key] ?? null; },
      removeAttribute(key) { delete this.attrs[key]; },
      focus() { document.activeElement = this; },
      closest() { return this.attrs.href ? this : null; },
    });
  }
  const label = element();
  const button = element();
  Object.defineProperty(button, "textContent", { get: () => label.textContent });
  const menu = element();
  const panel = element();
  const activity = element();
  const activitySummary = element();
  activity.open = true;
  const management = isOwner ? element() : null;
  const managementSummary = isOwner ? element() : null;
  const logoutButton = isOwner ? element() : null;
  if (management) management.open = true;
  const brand = element("/");
  const loginLink = isOwner ? null : element("/login");
  const links = STUDIO_NAV.map(({ href }) => element(href));
  if (isOwner) links.push(...STUDIO_MANAGEMENT_NAV.map(({ href }) => element(href)));
  else links.push(loginLink);
  panel.querySelectorAll = () => links.filter(link => link.attrs.href);
  panel.contains = target => [activity, activitySummary, management, managementSummary, logoutButton, ...links].includes(target);
  const header = element();
  header.contains = target => [header, panel, activity, activitySummary, management, managementSummary, logoutButton, button, menu, brand, ...links].includes(target);
  const elements = { "theme-toggle": button, "theme-label": label, "studio-menu-toggle": menu, "studio-navigation": panel, "studio-header-inner": header, "studio-brand": brand, "studio-activity": activity, "studio-management": management };
  const document = events({ documentElement: { dataset: {} }, getElementById(id) { assert.ok(id in elements); return elements[id]; } });
  const window = events({ location: { hostname, pathname, hash }, scrollTo(options) { window.lastScroll = options; } });
  const context = {
    document,
    window,
    localStorage: {
      getItem(key) { assert.equal(key, "silver-a-theme"); if (blocked) throw new Error("storage unavailable"); return storage.get(key) ?? null; },
      setItem(key, value) { assert.equal(key, "silver-a-theme"); if (blocked) throw new Error("storage unavailable"); storage.set(key, value); },
    },
  };
  Object.defineProperty(document, "cookie", { get() { throw new Error("theme code must not read cookies"); } });
  let cleanup;
  for (const script of scripts) cleanup = runInNewContext(script.code, context, { timeout: 100 });
  return {
    dataset: document.documentElement.dataset, button, attrs: button.attrs, menu, panel, activity, activitySummary, management, managementSummary, logoutButton, links, loginLink, brand, document, window,
    click: () => button.dispatch("click"), sync: event => window.dispatch("storage", event),
    cleanup, reinstall: () => runInNewContext(scripts[1].code, context, { timeout: 100 }),
  };
}

test("auth pages use the public initialization policy and nonce-only static theme code", async () => {
  const source = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
  assert.match(source, /const themeInit = STUDIO_THEME_INIT;/);
  assert.match(source, /__html: STUDIO_SHELL_CSS/);
  let firstScripts;
  for (const page of pages) {
    const { response, html, scripts } = await output(page);
    assert.equal(scripts.length, 2);
    assert.equal(scripts[0].code, STUDIO_THEME_INIT, "initial theme policy matches public layout");
    const csp = response.headers.get("Content-Security-Policy");
    assert.ok(csp.includes(`script-src 'nonce-${scripts[0].nonce}'`) && csp.includes(`style-src 'nonce-${scripts[0].nonce}'`));
    assert.ok(scripts.every((script) => script.nonce === scripts[0].nonce));
    assert.ok(html.includes(`<style nonce="${scripts[0].nonce}">`));
    assert.ok(!csp.includes("unsafe-inline") && csp.includes("default-src 'none'"));
    assert.ok(html.indexOf("<script") < html.indexOf("<style"), "stored theme is applied before styling");
    assert.ok(!html.includes("prefers-color-scheme"), "OS preference does not override the user's saved choice");
    assert.ok(!scripts.some(({ code }) => /canary|cookie|csrf|password|session|fetch\(|XMLHttpRequest|innerHTML/i.test(code)));
    if (firstScripts) assert.ok(scripts.every((script, i) => script.code === firstScripts[i].code), "scripts do not depend on owner content or page state");
    firstScripts = scripts;
    const another = await output(page);
    assert.ok(another.scripts[0].nonce !== scripts[0].nonce, "nonce is unique for each response");
    assert.ok(html.includes('class="site-header"') && html.includes('aria-label="사이트 탐색"') && html.includes('href="#main"') && html.includes("Juhkang Lab"));
  }
});

test("saved theme survives navigation through login, admin and logs; toggles save both directions", async () => {
  const storage = new Map([["silver-a-theme", "dark"]]);
  for (const page of pages) {
    const { scripts } = await output(page);
    const first = browser(scripts, storage);
    assert.equal(first.dataset.theme, "dark");
    assert.equal(first.button.textContent, "라이트로 보기");
    assert.equal(first.attrs["aria-pressed"], "true");
    assert.equal(first.button.hidden, false);
    first.click();
    assert.equal(first.dataset.theme, "light");
    assert.equal(storage.get("silver-a-theme"), "light");
    const afterReload = browser(scripts, storage);
    assert.equal(afterReload.dataset.theme, "light");
    assert.equal(afterReload.button.textContent, "다크로 보기");
    afterReload.click();
    assert.equal(storage.get("silver-a-theme"), "dark");
  }
});

test("empty, invalid and unavailable storage default to light without breaking controls", async () => {
  const { scripts } = await output("/login");
  for (const [value, blocked] of [[null, false], ["invalid", false], ["dark", true]]) {
    const state = browser(scripts, new Map([["silver-a-theme", value]]), blocked);
    assert.equal(state.dataset.theme, "light");
    state.click();
    assert.equal(state.dataset.theme, "dark");
    assert.equal(state.attrs["aria-pressed"], "true");
  }
});

test("storage events synchronize tabs and ignore unrelated keys", async () => {
  const state = browser((await output("/admin/logs")).scripts);
  state.sync({ key: "unrelated", newValue: "dark" });
  assert.equal(state.dataset.theme, "light");
  state.sync({ key: "silver-a-theme", newValue: "dark" });
  assert.equal(state.dataset.theme, "dark");
  assert.equal(state.button.textContent, "라이트로 보기");
  state.sync({ key: null, newValue: null });
  assert.equal(state.dataset.theme, "light");
});

test("navigation starts closed, opens with focus, closes by toggle/Escape and reopens", async () => {
  for (const page of pages) {
    const state = browser((await output(page)).scripts);
    assert.equal(state.panel.hidden, true);
    assert.equal(state.menu.attrs["aria-expanded"], "false");
    assert.equal(state.menu.hidden, false);
    state.menu.dispatch("click");
    assert.equal(state.panel.hidden, false);
    assert.equal(state.menu.attrs["aria-expanded"], "true");
    assert.equal(state.document.activeElement, state.links[0]);
    state.menu.dispatch("click");
    assert.equal(state.panel.hidden, true);
    state.menu.dispatch("click");
    let prevented = false;
    state.document.dispatch("keydown", { key: "Escape", preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(state.panel.hidden, true);
    assert.equal(state.document.activeElement, state.menu);
    state.menu.dispatch("click");
    assert.equal(state.panel.hidden, false);
  }
});

test("item selection, outside pointer and focus departure close a nonmodal navigation panel", async () => {
  const state = browser((await output("/login")).scripts);
  for (const type of ["pointerdown", "focusin"]) {
    state.menu.dispatch("click");
    state.document.dispatch(type, { target: state.links[0] });
    assert.equal(state.panel.hidden, false, "inside interaction keeps it open");
    state.document.dispatch(type, { target: {} });
    assert.equal(state.panel.hidden, true);
  }
  state.menu.dispatch("click");
  state.panel.dispatch("click", { target: state.links[5] });
  assert.equal(state.panel.hidden, true);
  assert.equal(state.links[5].attrs["aria-current"], "location", "same-page Next anchors activate immediately");
  state.window.location.hash = "#github-activity";
  state.window.dispatch("hashchange");
  assert.equal(state.links[0].attrs["aria-current"], undefined);
  state.brand.dispatch("click");
  assert.equal(state.window.lastScroll.top, 0);
  assert.equal(state.window.location.hash, "");
  assert.equal(state.links[0].attrs["aria-current"], "page");
  assert.equal(state.links[5].attrs["aria-current"], undefined);
  state.window.location.pathname = "/projects/example";
  state.window.location.hash = "";
  state.window.dispatch("popstate");
  assert.equal(state.links[1].attrs["aria-current"], "page");
  assert.equal(state.links[5].attrs["aria-current"], undefined);
});

test("controller cleanup supports route changes and React strict reinstallation without duplicate listeners", async () => {
  const state = browser((await output("/login")).scripts);
  assert.equal(state.activity.open, false);
  state.menu.dispatch("click");
  state.activity.open = true;
  state.cleanup();
  assert.equal(state.panel.hidden, true);
  for (const element of [state.button, state.menu, state.panel, state.brand, state.document, state.window]) {
    for (const handlers of element.handlers.values()) assert.equal(handlers.size, 0);
  }
  const cleanup = state.reinstall();
  assert.equal(state.activity.open, false, "route changes and reinstallation restore the default closed activity group");
  state.menu.dispatch("click");
  assert.equal(state.panel.hidden, false);
  state.click();
  assert.equal(state.dataset.theme, "dark");
  cleanup();
});

test("exit effects never delay hiding, inertness or focus boundaries during rapid reversals", async () => {
  const state = browser((await output("/login")).scripts);
  assert.equal(state.panel.inert, true);
  assert.equal(state.panel.attrs["aria-hidden"], "true");
  for (let i = 0; i < 30; i++) {
    state.menu.dispatch("click");
    assert.equal(state.panel.hidden, false);
    assert.equal(state.panel.inert, false);
    assert.equal(state.panel.attrs["aria-hidden"], "false");
    assert.equal(state.document.activeElement, state.links[0]);
    state.menu.dispatch("click");
    assert.equal(state.panel.hidden, true);
    assert.equal(state.panel.inert, true);
    assert.equal(state.panel.attrs["aria-hidden"], "true");
    assert.equal(state.menu.attrs["aria-expanded"], "false");
    assert.equal(state.document.activeElement, state.menu);
  }
});

test("location changes close an open panel and focus departure preserves the new outside focus", async () => {
  const state = browser((await output("/login")).scripts);
  state.menu.dispatch("click");
  state.window.location.pathname = "/projects/example";
  state.window.dispatch("popstate");
  assert.equal(state.panel.hidden, true);
  assert.equal(state.panel.inert, true);
  assert.equal(state.links[1].attrs["aria-current"], "page");
  state.menu.dispatch("click");
  state.window.location.pathname = "/";
  state.window.location.hash = "#github-activity";
  state.window.dispatch("hashchange");
  assert.equal(state.panel.hidden, true);
  assert.equal(state.links[5].attrs["aria-current"], "location");
  state.menu.dispatch("click");
  const field = {};
  state.document.activeElement = field;
  state.document.dispatch("focusin", { target: field });
  assert.equal(state.panel.hidden, true);
  assert.equal(state.document.activeElement, field);
});

test("Escape returns focus from the activity summary and reopening preserves a user's disclosure choice", async () => {
  const state = browser((await output("/login")).scripts);
  state.menu.dispatch("click");
  state.activity.open = true;
  state.activitySummary.focus();
  state.document.dispatch("focusin", { target: state.activitySummary });
  assert.equal(state.panel.hidden, false);
  state.document.dispatch("keydown", { key: "Escape", preventDefault() {} });
  assert.equal(state.panel.hidden, true);
  assert.equal(state.document.activeElement, state.menu);
  state.menu.dispatch("click");
  assert.equal(state.activity.open, true);
  assert.equal(state.document.activeElement, state.links[0]);
});

test("login is available in anonymous SSR on every host while management stays owner-only", async () => {
  const html = studioHeaderHtml("/", false);
  assert.ok(!/href="\/admin/.test(html));
  assert.match(html, /<\/nav><div class="studio-menu-account"><a id="studio-login" class="studio-account-link" href="\/login">/);
  assert.ok(html.includes("로그인하기"));
  assert.match(html, /aria-label="Juhkang Lab 홈"/);
  for (const { href, label } of STUDIO_NAV) assert.ok(html.includes(`href="${href}"`) && html.includes(label));
  for (const hostname of ["localhost", "127.0.0.1", "[::1]", "::1", "LOCALHOST", "example.com", "localhost.example.com", "127.0.0.2", "192.168.1.2", "lab.local", ""]) {
    const state = browser((await output("/login")).scripts, new Map(), false, { hostname });
    assert.equal(state.loginLink.hidden, false);
    assert.equal(state.loginLink.attrs.href, "/login");
    state.menu.dispatch("click");
    state.panel.dispatch("click", { target: state.loginLink });
    assert.equal(state.panel.hidden, true);
  }
  const owner = studioHeaderHtml("/admin/logs", true, syntheticOwner);
  assert.ok(owner.includes('href="/admin/logs" aria-current="page"'));
  assert.ok(!owner.includes('id="studio-login"'));
  assert.equal(activeStudioItem("/blog/example"), "blog");
  assert.equal(activeStudioItem("/projects/kis-signals"), "trading");
  assert.equal(activeStudioItem("/projects/lab-graph"), "graph");
  assert.equal(activeStudioItem("/projects/kis-ai-trading"), "projects");
  assert.equal(activeStudioItem("/projects-other"), null);
  assert.equal(activeStudioItem("/", "#github-activity"), "github");
  assert.equal(activeStudioItem("/admin/logs"), "logs");
  assert.equal(activeStudioItem("/admin"), "admin");
});

test("owner disclosure starts closed, marks only the current management child, and restores focus from account controls", async () => {
  const state = browser((await output("/admin/logs")).scripts, new Map(), false, { isOwner: true, pathname: "/admin/logs" });
  assert.equal(state.management.open, false);
  assert.equal(state.activity.open, false);
  assert.equal(state.links[6].attrs["aria-current"], undefined);
  assert.equal(state.links[7].attrs["aria-current"], undefined);
  assert.equal(state.links[8].attrs["aria-current"], "page");
  for (const target of [state.managementSummary, state.logoutButton]) {
    state.menu.dispatch("click");
    target.focus();
    state.document.dispatch("focusin", { target });
    assert.equal(state.panel.hidden, false);
    state.document.dispatch("keydown", { key: "Escape", preventDefault() {} });
    assert.equal(state.panel.hidden, true);
    assert.equal(state.document.activeElement, state.menu);
  }
  state.management.open = true;
  state.cleanup();
  const cleanup = state.reinstall();
  assert.equal(state.management.open, false);
  cleanup();
});

test("unconfigured login explains setup and keeps navigation with the same theme controls", async () => {
  const previous = process.env.LAB_OWNER_CREDENTIALS_FILE;
  delete process.env.LAB_OWNER_CREDENTIALS_FILE;
  try {
    const response = await login.GET(new Request("http://localhost/login"));
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.ok(html.includes("오너 로그인 미설정") && html.includes("관리 기능은 잠겨 있습니다"));
    assert.ok(html.includes('id="theme-toggle"') && html.includes("silver-a-theme"));
    assert.ok(!html.includes('type="password"') && !html.includes("모의 계정"));
    assert.ok(response.headers.get("Cache-Control").includes("no-store"));
  } finally { if (previous === undefined) delete process.env.LAB_OWNER_CREDENTIALS_FILE; else process.env.LAB_OWNER_CREDENTIALS_FILE = previous; }
});
