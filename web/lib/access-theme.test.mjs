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
const login = await import("../app/login/route.ts");
hook.deregister();

const pages = ["/login", "/admin", "/admin/logs"];
async function output(page) {
  const response = ownerHtml("테마 검사", '<p>private-content-canary</p>', "GET", page);
  const html = await response.text();
  const scripts = [...html.matchAll(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/g)].map((match) => ({ nonce: match[1], code: match[2] }));
  return { response, html, scripts };
}

function browser(scripts, storage = new Map(), blocked = false) {
  const clickHandlers = {};
  const windowHandlers = {};
  const attrs = {};
  const button = { hidden: true, textContent: "", setAttribute(key, value) { attrs[key] = value; }, addEventListener(key, handler) { clickHandlers[key] = handler; } };
  const document = { documentElement: { dataset: {} }, getElementById(id) { assert.equal(id, "theme-toggle"); return button; } };
  const context = {
    document,
    window: { addEventListener(key, handler) { windowHandlers[key] = handler; } },
    localStorage: {
      getItem(key) { assert.equal(key, "silver-a-theme"); if (blocked) throw new Error("storage unavailable"); return storage.get(key) ?? null; },
      setItem(key, value) { assert.equal(key, "silver-a-theme"); if (blocked) throw new Error("storage unavailable"); storage.set(key, value); },
    },
  };
  Object.defineProperty(document, "cookie", { get() { throw new Error("theme code must not read cookies"); } });
  for (const script of scripts) runInNewContext(script.code, context, { timeout: 100 });
  return { dataset: document.documentElement.dataset, button, attrs, click: () => clickHandlers.click(), sync: (event) => windowHandlers.storage(event) };
}

test("auth pages use the public initialization policy and nonce-only static theme code", async () => {
  const source = await readFile(new URL("../app/layout.tsx", import.meta.url), "utf8");
  const publicInit = source.match(/const themeInit = `([^`]+)`;/)?.[1];
  let firstScripts;
  for (const page of pages) {
    const { response, html, scripts } = await output(page);
    assert.equal(scripts.length, 2);
    assert.ok(scripts[0].code === publicInit, "initial theme policy matches public layout");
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
    assert.ok(html.includes('class="site-header"') && html.includes('aria-label="사이트 탐색"') && html.includes('href="#main"') && html.includes("나의 Lab"));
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
