import "server-only";
import { readFile } from "node:fs/promises";
import { escapeHtml } from "./access-html";

const reportGroups = [
  { kind: "market_brief", title: "시장 브리핑", time: "08:30" },
  { kind: "trade_review", title: "매매 결과", time: "18:00" },
  { kind: "portfolio_review", title: "포트폴리오 평가", time: "18:00" },
] as const;

type Report = {
  id: string;
  kind: typeof reportGroups[number]["kind"];
  periodDate: string;
  scheduledFor: string;
  asOf: string;
  title: string;
  body: string;
  analysisStatus: "ready" | "pending";
  sources: string[];
};

const kst = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function isReport(value: unknown): value is Report {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return reportGroups.some(group => group.kind === row.kind)
    && typeof row.id === "string" && typeof row.title === "string" && typeof row.body === "string"
    && typeof row.periodDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.periodDate)
    && [row.scheduledFor, row.asOf].every(value => typeof value === "string" && value.endsWith("Z") && Number.isFinite(Date.parse(value)))
    && (row.analysisStatus === "ready" || row.analysisStatus === "pending")
    && Array.isArray(row.sources) && row.sources.every(source => typeof source === "string");
}

export async function readKisReports(): Promise<Report[] | null> {
  try {
    const path = process.env.LAB_KIS_REPORT_TOKEN_FILE ?? "/run/secrets/kis_report_reader";
    const token = (await readFile(/* turbopackIgnore: true */ path, "utf8")).trim();
    if (!/^[a-f0-9]{64}$/i.test(token)) return null;
    const result = await fetch("http://host.docker.internal:18776/api/lab/reports", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!result.ok) return null;
    const payload = await result.json();
    if (!Array.isArray(payload?.reports) || !payload.reports.every(isReport)) return null;
    return payload.reports.sort((a: Report, b: Report) => Date.parse(b.scheduledFor) - Date.parse(a.scheduledFor));
  } catch {
    return null;
  }
}

function reportEntry(report: Report): string {
  const body = escapeHtml(report.body).replace(/\r?\n/g, "<br>");
  const sources = report.sources.map(source => `<li>${escapeHtml(source)}</li>`).join("");
  const status = report.analysisStatus === "ready" ? "AI 해석 완료" : "AI 해석 대기";
  return `<details><summary><strong>${report.periodDate}</strong> · ${escapeHtml(report.title)}</summary>
    <p class="owner-caption">예약 시각 ${kst.format(new Date(report.scheduledFor))} KST · 자료 기준 ${kst.format(new Date(report.asOf))} KST · ${status}</p>
    <p>${body}</p>${sources ? `<h3>자료 출처</h3><ul>${sources}</ul>` : ""}</details>`;
}

export function renderKisReports(reports: Report[] | null): string {
  const heading = `<div class="owner-heading"><div><h1>KIS 모의투자 보고서</h1><p>한국 거래일의 보고서를 한국 시각(KST) 기준으로 확인합니다.</p></div><a class="button" href="/admin/kis-reports">다시 조회</a></div>`;
  if (reports === null) return `<div class="owner-stack">${heading}<section class="owner-card" role="alert"><h2>보고서 연결을 확인해 주세요</h2><p>거래 서버의 보고서를 불러올 수 없습니다. 잠시 후 다시 조회해 주세요.</p></section></div>`;
  const sections = reportGroups.map(group => {
    const entries = reports.filter(report => report.kind === group.kind);
    return `<section class="owner-card"><div class="owner-card-heading"><h2>${group.title}</h2><span>${group.time} KST</span></div>
      ${entries.length ? entries.map(reportEntry).join("") : "<p>아직 발행된 보고서가 없습니다.</p>"}</section>`;
  });
  return `<div class="owner-stack">${heading}${sections.join("")}</div>`;
}
