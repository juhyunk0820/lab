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

function publicHeader(pathname, isOwner) {
  const exports = {};
  const imports = {
    react,
    "react/jsx-runtime": jsxRuntime,
    "next/navigation": { usePathname: () => pathname },
    "@/lib/studio-shell": studio,
    "@/components/ThemeToggle": { ThemeToggle: () => null },
    "@/components/PendingLink": {
      PendingLink: ({ prefetch: _prefetch, ...props }) => createElement("a", props),
    },
  };
  runInNewContext(compiled, { exports, require(name) {
    assert.ok(name in imports, `unexpected header dependency: ${name}`);
    return imports[name];
  } }, { timeout: 100 });
  return renderToStaticMarkup(createElement(exports.SiteHeader, { isOwner }));
}

function menu(html) {
  return html.slice(html.indexOf('<div id="studio-navigation"'), html.lastIndexOf("</div></header>"))
    .replaceAll(' hidden=""', " hidden");
}

test("React SSR and nonce HTML render identical menus for public and owner routes", () => {
  for (const path of ["/", "/projects", "/projects/example", "/blog", "/blog/example", "/login", "/admin", "/admin/logs", "/administrator"]) {
    for (const isOwner of [false, true]) {
      assert.equal(menu(publicHeader(path, isOwner)), menu(studio.studioHeaderHtml(path, isOwner)), `${path}, owner=${isOwner}`);
    }
  }
});

test("only the trusted owner boolean exposes management, even on a spoofed owner URL", () => {
  for (const render of [publicHeader, studio.studioHeaderHtml]) {
    for (const path of ["/", "/admin", "/?role=owner", "/login?owner=true"]) {
      const anonymous = render(path, false);
      assert.ok(anonymous.includes('href="/login"'));
      assert.ok(anonymous.includes("로그인하기"));
      assert.ok(!anonymous.includes('href="/admin"'));
      assert.ok(!anonymous.includes("관리자 화면"));
      const owner = render(path, true);
      assert.ok(owner.includes('data-owner-home="true" href="/admin"'));
      assert.ok(!owner.includes('id="studio-login"'));
      assert.ok(!/href="\/logout"|action="\/logout"/.test(owner), "logout remains in the existing CSRF-protected owner form");
    }
  }
});
