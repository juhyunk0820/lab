import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createElement } from "react";
import * as react from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as studio from "./studio-shell.ts";

// Render the real header without a Next server, build files or router services.
// Only the framework link/path boundary is replaced; the menu JSX is unchanged.
const source = await readFile(new URL("../components/SiteHeader.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

const syntheticOwner = { id: "menu-test-owner", csrf: "synthetic-logout-token" };

function publicHeader(pathname, isOwner, owner = null, pendingTargets = [], loginLink = undefined) {
  const exports = {};
  const imports = {
    react,
    "react/jsx-runtime": jsxRuntime,
    "next/navigation": { usePathname: () => pathname },
    "@/lib/studio-shell": studio,
    "@/components/ThemeToggle": { ThemeToggle: () => null },
    "@/components/PendingLink": {
      PendingLink: ({ prefetch: _prefetch, ...props }) => {
        pendingTargets.push(props.href);
        return createElement("a", props);
      },
    },
  };
  runInNewContext(compiled, { exports, require(name) {
    assert.ok(name in imports, `unexpected header dependency: ${name}`);
    return imports[name];
  } }, { timeout: 100 });
  return renderToStaticMarkup(createElement(exports.SiteHeader, { isOwner, owner, ...(loginLink === undefined ? {} : { loginLink }) }));
}

function menu(html) {
  return html.slice(html.indexOf('<div id="studio-navigation"'), html.lastIndexOf("</div></header>"))
    .replaceAll(' hidden=""', " hidden")
    .replace(/(<input\b[^>]*?)\/>/g, "$1>")
    // React puts the form action before method; attribute order has no semantics.
    .replace('<form action="/logout" method="post">', '<form method="post" action="/logout">');
}

test("React SSR and nonce HTML render identical menus for public and owner routes", () => {
  for (const path of ["/", "/projects", "/projects/example", "/blog", "/blog/example", "/login", "/admin", "/admin/logs", "/admin/kis-reports", "/administrator"]) {
    for (const [isOwner, owner] of [[false, null], [true, syntheticOwner], [false, syntheticOwner], [true, null]]) {
      assert.equal(menu(publicHeader(path, isOwner, owner)), menu(studio.studioHeaderHtml(path, isOwner, owner)), `${path}, owner=${isOwner}, identity=${Boolean(owner)}`);
    }
  }
});

test("HTML route-handler destinations use native anchors while public pages retain client navigation", () => {
  for (const [isOwner, owner] of [[false, null], [true, syntheticOwner]]) {
    const pendingTargets = [];
    const html = publicHeader("/", isOwner, owner, pendingTargets);
    assert.deepEqual(pendingTargets.filter(href => /^\/(?:login|admin)(?:\/|$)/.test(href)), [], "HTML documents must bypass the Next/PendingLink adapter");
    for (const href of ["/", "/projects", "/blog", "/#github-activity"]) {
      assert.ok(pendingTargets.includes(href), `${href} retains public client navigation`);
    }
    for (const href of isOwner ? ["/admin", "/admin/logs", "/admin/kis-reports"] : ["/login"]) {
      assert.ok(html.includes(`href="${href}"`));
    }
  }
});

test("the public gateway's visitors get no login link that would answer 404", () => {
  const publicVisitor = publicHeader("/", false, null, [], false);
  assert.ok(!publicVisitor.includes('href="/login"'));
  assert.ok(!publicVisitor.includes('class="studio-menu-account"'));
  assert.ok(publicHeader("/", false, null, [], true).includes('id="studio-login"'));
  const owner = publicHeader("/", true, syntheticOwner, [], false);
  assert.ok(owner.includes('action="/logout"'), "a signed-in owner still sees logout");
});

test("only the trusted owner boolean exposes management, even on a spoofed owner URL", () => {
  for (const render of [publicHeader, studio.studioHeaderHtml]) {
    for (const path of ["/", "/admin", "/?role=owner", "/login?owner=true"]) {
      const anonymous = render(path, false);
      assert.ok(anonymous.includes('href="/login"'));
      assert.ok(anonymous.includes("로그인하기"));
      assert.ok(!anonymous.includes('href="/admin"'));
      assert.ok(!anonymous.includes('href="/admin/kis-reports"'));
      assert.ok(!anonymous.includes('id="studio-management"'));
      assert.ok(!render(path, false, syntheticOwner).includes('id="studio-management"'));
      assert.ok(!render(path, true).includes('id="studio-management"'), "an incomplete server view does not render owner controls");
      const owner = render(path, true, syntheticOwner);
      assert.ok(owner.includes('id="studio-management"'));
      assert.ok(!owner.includes('id="studio-login"'));
      assert.match(owner, /<form(?=[^>]* method="post")(?=[^>]* action="\/logout")[^>]*><input type="hidden" name="csrf" value="synthetic-logout-token"/);
      assert.ok(!/href="\/logout"/.test(owner));
    }
  }
});

test("management groups the owner overview, logs and KIS reports while the footer shows identity and logout", () => {
  for (const render of [publicHeader, studio.studioHeaderHtml]) {
    const html = render("/admin/logs", true, syntheticOwner);
    assert.ok(!html.includes('class="studio-owner-link"'));
    const group = html.match(/<details id="studio-management"[\s\S]*?<\/details>/)?.[0];
    assert.ok(group);
    assert.ok(!/<details[^>]*\bopen(?:[\s=>])/.test(group));
    assert.deepEqual([...group.matchAll(/href="([^"]+)"/g)].map(match => match[1]), ["/admin", "/admin/logs", "/admin/kis-reports"]);
    assert.match(group, /href="\/admin">관리 개요/);
    assert.match(group, /href="\/admin\/logs" aria-current="page">서버 로그/);
    const account = html.slice(html.indexOf('<div class="studio-menu-account">'));
    assert.match(account, /class="studio-account-id">menu-test-owner/);
    assert.match(account, /class="studio-account-role">오너/);
    assert.ok(!account.includes('href="/admin'));
    assert.equal([...account.matchAll(/action="\/logout"/g)].length, 1);
    assert.match(html, /id="studio-brand"[^>]*href="\/"/);
  }
});

test("identity and logout token are escaped rather than interpreted as markup", () => {
  const attack = '<img src=x onerror="boom">&\'';
  for (const render of [publicHeader, studio.studioHeaderHtml]) {
    const html = render("/", true, { id: attack, csrf: attack });
    assert.ok(!html.includes(attack));
    assert.ok(!html.includes("<img"));
    assert.match(html, /&lt;img src=x onerror=&quot;boom&quot;&gt;&amp;/);
  }
});
