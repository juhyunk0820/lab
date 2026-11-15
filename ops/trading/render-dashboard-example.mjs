import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { renderTradingDashboard, TRADING_DASHBOARD_CSS } from "../../web/lib/trading-dashboard.ts";
import { parseTradingSnapshot } from "../../web/lib/trading-snapshot.ts";
import {
  STUDIO_CONTROLS_SCRIPT, STUDIO_SHELL_CSS, STUDIO_THEME_INIT, studioHeaderHtml,
} from "../../web/lib/studio-shell.ts";

const [output, mode, ...extra] = process.argv.slice(2);
if (!output || (mode && mode !== "--imported") || extra.length) {
  throw new Error("Usage: node ops/trading/render-dashboard-example.mjs <output.html> [--imported]");
}

const imported = mode === "--imported";
const snapshot = {
  schemaVersion: 1,
  projectSlug: "personal-trading",
  environment: "paper",
  execution: "automatic",
  fromDate: "2026-11-06",
  throughDate: "2026-11-13",
  calculatedAt: "2026-11-15T00:00:00Z",
  metrics: { returnPercent: 5.8, maxDrawdownPercent: 3.4, fillCount: 24 },
  series: [
    { date: "2026-11-06", returnPercent: 1.3, drawdownPercent: 0 },
    { date: "2026-11-09", returnPercent: 3.3, drawdownPercent: 0 },
    { date: "2026-11-10", returnPercent: -0.21, drawdownPercent: 3.4 },
    { date: "2026-11-11", returnPercent: 1.23, drawdownPercent: 2 },
    { date: "2026-11-12", returnPercent: 4.2, drawdownPercent: 0 },
    { date: "2026-11-13", returnPercent: 5.8, drawdownPercent: 0 },
  ],
};

const silver = await readFile(new URL("../../web/app/silver.css", import.meta.url), "utf8");
const approved = imported ? parseTradingSnapshot(JSON.stringify(snapshot), Date.parse(snapshot.calculatedAt)) : null;
const dashboard = renderTradingDashboard({ preview: true, snapshot: approved });
const html = `<!doctype html>
<html lang="ko" data-theme="light">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Personal Trading 대시보드 예시 · Juhkang Lab</title>
<script>${STUDIO_THEME_INIT}</script>
<style>${silver}${STUDIO_SHELL_CSS}${TRADING_DASHBOARD_CSS}
.example-breadcrumb{color:var(--muted);font-size:13px}
.example-intro{display:grid;gap:8px;margin:8px 0 22px}
.example-intro p{color:var(--muted)}
#studio-menu-toggle{display:none}
</style>
<body>
<div class="app-shell">
  ${studioHeaderHtml("/projects/personal-trading", false)}
  <main id="main" class="site-content">
    <p class="example-breadcrumb">프로젝트 / 개인 프로젝트 / 비공개 예시</p>
    <header class="example-intro">
      <h1>Personal Trading</h1>
      <p>${imported ? "공개 형식을 통과한 가상 집계 반영 예시" : "실제 대시보드 코드로 렌더링한 가상 데이터 예시"}</p>
    </header>
    ${dashboard}
  </main>
</div>
<script>${STUDIO_CONTROLS_SCRIPT}</script>
</body>
</html>
`;

await writeFile(resolve(output), html);
