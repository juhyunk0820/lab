// Phone-width layout check: node scripts/check-mobile.mjs [base URL]
// Needs Playwright with Chromium on this machine (not a project dependency).
// Fails when a public page scrolls sideways at 375px or an element leaves the viewport.
import { createRequire } from "node:module";

const base = process.argv[2] ?? "http://127.0.0.1:3000";
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch { console.error("Playwright is not installed here. Install it (npm i -g playwright && npx playwright install chromium) and run again."); process.exit(2); }

const browser = await chromium.launch();
const failures = [];
try {
  const seed = await browser.newPage();
  const links = async (path, prefix) => { await seed.goto(new URL(path, base).href); return seed.$$eval(`a[href^="${prefix}"]`, as => [...new Set(as.map(a => a.getAttribute("href")))]); };
  const projects = (await links("/projects", "/projects/")).slice(0, 4);
  const notes = (await links("/blog", "/blog/")).slice(0, 3);
  await seed.close();
  const paths = [...new Set(["/", "/projects", "/blog", "/projects/kis-signals", "/projects/lab-graph", "/blog/lab-updates", ...projects, ...notes])];
  for (const width of [375, 768]) for (const path of paths) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, isMobile: width < 768, hasTouch: true });
    const response = await page.goto(new URL(path, base).href, { waitUntil: "networkidle" });
    if (!response?.ok()) { failures.push(`${width}px ${path}: HTTP ${response?.status()}`); await page.close(); continue; }
    const found = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const scrollable = e => { for (let n = e.parentElement; n; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true; } return false; };
      const outside = [...document.querySelectorAll("body *")].filter(e => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (r.right > vw + 1 || r.left < -1) && getComputedStyle(e).position !== "fixed" && !scrollable(e);
      }).slice(0, 3).map(e => `<${e.tagName.toLowerCase()} class="${String(e.className).slice(0, 40)}"> ends at ${Math.round(e.getBoundingClientRect().right)}px`);
      return { sideways: document.documentElement.scrollWidth > vw + 1 ? document.documentElement.scrollWidth : 0, outside };
    });
    if (found.sideways) failures.push(`${width}px ${path}: page is ${found.sideways}px wide`);
    for (const item of found.outside) failures.push(`${width}px ${path}: ${item}`);
    await page.close();
  }
  console.log(`Checked ${paths.length} pages at 375px and 768px.`);
} finally { await browser.close(); }
if (failures.length) { console.error(failures.join("\n")); process.exit(1); }
console.log("Mobile layout OK.");
