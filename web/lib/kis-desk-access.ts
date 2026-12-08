// Fixed, reviewed destinations for the KIS 운용 데스크 project page. Never derived from env or project data.
// The web app is served by Tailscale Serve (tailnet only), so public visitors cannot open it; the label says so.
export const KIS_WEB_URL = "https://juhkang-lab.tail85afb5.ts.net:9444/";
// Rolling release that kis-ai-trading .github/workflows/desktop.yml overwrites on every main build.
export const KIS_DESKTOP_RELEASE_URL = "https://github.com/juhyunk0820/kis-ai-trading/releases/tag/desktop-latest";
export const KIS_DESKTOP_DOWNLOAD_URL = "https://github.com/juhyunk0820/kis-ai-trading/releases/download/desktop-latest/TradingDesk-Windows-x64.zip";
// Public project write-up: the kis-ai-trading README (features and how it works), kept in that repo as the single source.
export const KIS_README_URL = "https://github.com/juhyunk0820/kis-ai-trading#readme";
