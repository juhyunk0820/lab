import "server-only";
import { escapeHtml } from "./access-html";
import { dollars } from "./lab-usage";
import type { UsageReport } from "./lab-usage-node";
import type { OwnerConsoleData } from "./owner-console-data";
import { count, periodTile, share, sourceNotice, type AskStatus } from "./owner-usage-view";
import { STUDIO_GRAPH_PATH } from "./studio-shell";

/** What the public site shows now, as numbers only. `available` is false when the catalog could not be read. */
export type SiteGlance = {
  available: boolean; projects: number; notes: number;
  services: { total: number; healthy: number; stopped: number };
  release: { version: string; releasedAt: string } | null;
};
/** The summaries of the home. They come from other modules than the server status and can be missing. */
export type OwnerExtras = { ask: AskStatus; usage: UsageReport; site: SiteGlance };
export type OwnerHome = {
  owner: string;
  /** Opened on this computer, not through the public address. Pages that only answer there are linked only then. */
  local: boolean;
  /** This process is the editing server with write access. */
  editor: boolean;
  /** Address of the editing server, shown only on this computer. */
  editorUrl: string | null;
  showOps: boolean;
  console: OwnerConsoleData;
  /** null when the summaries could not be read. The home then shows the server status and says what is missing. */
  extras: OwnerExtras | null;
};

const icon = (paths: string) => `<span class="oh-icon"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg></span>`;
const ICONS = {
  graph: '<circle cx="6" cy="7" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="13" cy="17" r="2.5"/><path d="m8.3 8 7.4-1.2M7.2 9.2l4.6 5.7M16.8 8.2l-2.7 6.5"/>',
  usage: '<path d="M4 20h16M7 20v-6M12 20V5M17 20v-9"/>',
  logs: '<path d="M5 4h14v16H5zM8.5 9h7M8.5 13h7M8.5 17h4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  report: '<path d="M4 19V5M4 19h16M8 15l3.5-4 3 2.5L19 8"/>',
  ops: '<rect x="4" y="5" width="16" height="6" rx="1.5"/><rect x="4" y="13" width="16" height="6" rx="1.5"/><path d="M7.5 8h.01M7.5 16h.01"/>',
} as const;

type Card = { icon: keyof typeof ICONS; title: string; text: string; href: string | null; foot: string };
function card({ icon: name, title, text, href, foot }: Card): string {
  const inner = `${icon(ICONS[name])}<h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p><span class="oh-foot">${escapeHtml(foot)}</span>`;
  return `<li>${href ? `<a class="oh-card" href="${escapeHtml(href)}">${inner}</a>` : `<div class="oh-card" data-locked>${inner}</div>`}</li>`;
}

function glance({ console: data, extras, editor }: OwnerHome): string {
  const row = (name: string, state: "ok" | "warn" | "bad" | "unknown", text: string) => `<div><dt>${name}</dt><dd><span class="oh-dot" data-state="${state}"></span>${escapeHtml(text)}</dd></div>`;
  const web = data.health.web.state;
  const database = data.health.database;
  const status = `${row("웹", web === "healthy" ? "ok" : web === "unhealthy" ? "bad" : "unknown", web === "healthy" ? "최근 정상 확인" : web === "unhealthy" ? "최근 이상 감지" : "확인된 근거 없음")
  }${row("DB", database.state === "ready" ? "ok" : database.state === "error" ? "bad" : "unknown", database.label)}`;
  if (!extras) return `<dl class="oh-glance" aria-label="지금 상태">${status}${row("GPT 답변", "unknown", "읽지 못함")}${row("등록한 서비스", "unknown", "읽지 못함")}</dl>`;
  const { ask, site } = extras;
  const { total, healthy, stopped } = site.services;
  return `<dl class="oh-glance" aria-label="지금 상태">${status}${row("GPT 답변", ask.enabled ? "ok" : "unknown", ask.enabled ? `켜짐 · ${ask.model}` : editor ? "편집 서버에서는 쓰지 않음" : "꺼짐")
  }${row("등록한 서비스", !site.available || !total ? "unknown" : stopped ? "bad" : healthy === total ? "ok" : "warn", !site.available ? "읽지 못함" : total ? `${total}개 중 ${healthy}개 정상` : "없음")}</dl>`;
}

function tools(home: OwnerHome): string {
  const { local, editor, editorUrl, showOps, extras, console: data } = home;
  // Counts that are only this process's own are left off the card; the section below shows them with a notice.
  const today = extras?.usage.source === "database" ? extras.usage.summary.today : null;
  const onlyHere = "이 컴퓨터(데스크탑)에서만 열림";
  const cards: Card[] = [
    { icon: "graph", title: "지식 그래프에 질문", href: STUDIO_GRAPH_PATH, foot: !extras || extras.ask.enabled ? "질문하러 가기" : "그래프 열기 · GPT 답변은 꺼져 있음",
      text: "Lab에 올린 프로젝트와 글을 근거로 GPT가 답합니다. 방문자는 그래프만 보고, 질문은 로그인한 오너만 할 수 있습니다." },
    { icon: "usage", title: "AI 사용량", href: "/admin/ai", foot: today ? `오늘 질문 ${count(today.questions)}개 · 추정 ${dollars(today.cost)}` : "사용량 보기",
      text: "질문을 몇 번 했고 GPT 비용이 얼마쯤 나왔는지 날짜별로 봅니다." },
    { icon: "logs", title: "서버 로그", href: "/admin/logs", foot: data.events.length ? `최근 이벤트 ${count(data.pagination.total)}개 보기` : "열기",
      text: "웹 서버가 시작하고 멈추고 이상 응답한 기록을 최신순으로 봅니다." },
    { icon: "edit", title: "콘텐츠 편집과 방문 통계", href: editor ? "/admin/catalog" : local ? editorUrl : null,
      foot: editor ? "편집 화면 열기" : local && editorUrl ? "편집 서버 열기 · 따로 로그인" : onlyHere,
      text: "프로젝트 소개와 글을 고치고, README를 가져와 발행하고, 서비스를 등록하고, 방문 수를 봅니다. 쓰기 권한이 있는 편집 서버는 공개 주소로 나가지 않습니다." },
    { icon: "report", title: "KIS 모의투자 보고서", href: local ? "/admin/kis-reports" : null, foot: local ? "보고서 열기" : onlyHere,
      text: "모의투자 매매 기록과 성과 보고서입니다. 공개 화면의 시그널·전략 페이지에는 나오지 않는 내용입니다." },
    ...(showOps ? [{ icon: "ops", title: "프로젝트 운영", href: "/admin/projects", foot: "운영 화면 열기",
      text: "이 서버에서 돌리는 프로젝트를 등록하고 상태와 이벤트를 봅니다." } satisfies Card] : []),
  ];
  return `<section class="oh-section" aria-labelledby="owner-tools"><div class="oh-head"><div><h2 id="owner-tools">오너 전용 기능</h2><p>방문자에게는 보이지 않고, 로그인한 오너만 열 수 있습니다.</p></div></div><ul class="oh-cards">${cards.map(card).join("")}</ul></section>`;
}

function ai({ ask, usage }: OwnerExtras, editor: boolean): string {
  const { summary } = usage;
  // The editing server takes no questions, so its own limit counter would always read zero.
  const last = editor ? periodTile("전체", summary.all) : `<li class="oh-tile"><span>하루 한도</span><strong>${count(ask.day)}<small>/ ${count(ask.limits.perDay)}개</small></strong><span class="oh-meter" role="meter" aria-label="최근 24시간에 쓴 한도" aria-valuemin="0" aria-valuemax="${ask.limits.perDay}" aria-valuenow="${Math.min(ask.day, ask.limits.perDay)}"><span class="p${share(ask.day, ask.limits.perDay)}"></span></span><p>최근 24시간 동안 GPT가 받은 질문</p></li>`;
  return `<section class="oh-section" aria-labelledby="owner-ai"><div class="oh-head"><div><h2 id="owner-ai">AI 사용량</h2><p>지식 그래프 질문에 쓴 GPT 호출입니다. 비용은 토큰 수로 계산한 추정치입니다.</p></div><a class="oh-more" href="/admin/ai">자세히 보기</a></div>${sourceNotice(usage)}<ul class="oh-tiles">${periodTile("오늘", summary.today)}${periodTile("최근 7일", summary.week)}${periodTile("이번 달", summary.month)}${last}</ul></section>`;
}

function site({ site: glance }: OwnerExtras): string {
  const tile = (label: string, value: string, unit: string, note: string) => `<li class="oh-tile"><span>${label}</span><strong>${escapeHtml(value)}<small>${unit}</small></strong><p>${escapeHtml(note)}</p></li>`;
  const { total, healthy, stopped } = glance.services;
  const released = glance.release ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" }).format(new Date(glance.release.releasedAt)) : null;
  const tiles = glance.available
    ? `${tile("프로젝트", count(glance.projects), "개", "공개 화면에 나오는 프로젝트")}${tile("글", count(glance.notes), "개", "작업 기록과 이야기")}${tile("등록한 서비스", count(total), "개", total ? `정상 ${healthy}개${stopped ? ` · 응답 없음 ${stopped}개` : ""}` : "등록된 서비스가 없습니다")}`
    : `<li class="oh-tile"><span>공개 내용</span><strong>읽지 못함</strong><p>DB에서 공개 내용을 읽지 못했습니다. 방문자에게도 목록이 비어 보일 수 있습니다.</p></li>`;
  return `<section class="oh-section" aria-labelledby="owner-site"><div class="oh-head"><div><h2 id="owner-site">방문자가 보는 것</h2><p>지금 공개 화면에 나가 있는 내용입니다.</p></div><a class="oh-more" href="/">공개 홈 보기</a></div><ul class="oh-tiles">${tiles}${glance.release ? tile("운영 중인 버전", glance.release.version, "", `${released} 배포`) : tile("운영 중인 버전", "확인 전", "", "배포 기록을 읽지 못했습니다")}</ul></section>`;
}

/** The first screen after signing in. Private state arrives as the checked values above; nothing here reads a file or a database. */
export function renderOwnerHome(home: OwnerHome, status: string): string {
  const where = home.editor ? "편집 서버" : home.local ? "이 컴퓨터에서 접속" : "공개 주소로 접속";
  return `<div class="oh"><section class="oh-hero" aria-labelledby="owner-home-title"><div><p class="oh-chips"><span class="oh-chip" data-tone="brand">오너 전용</span><span class="oh-chip">${where}</span></p><h1 id="owner-home-title">오너 홈</h1><p class="oh-lead"><strong>${escapeHtml(home.owner)}</strong> 계정으로 로그인했습니다. 방문자에게는 보이지 않는 화면이며, 서버 상태와 오너만 쓰는 기능을 여기서 엽니다.</p><div class="oh-actions"><a class="oh-primary" href="${STUDIO_GRAPH_PATH}">지식 그래프에 질문하기</a><a class="oh-button" href="/admin/ai">AI 사용량</a><a class="oh-button" href="/">공개 홈 보기</a></div></div>${glance(home)}</section>${tools(home)}${home.extras ? `${ai(home.extras, home.editor)}${site(home.extras)}` : '<div class="oh-notice" role="status"><strong>AI 사용량과 공개 내용 요약을 지금 불러오지 못했습니다.</strong>아래 서버 상태는 그대로 볼 수 있습니다. 잠시 뒤 다시 조회해 주세요.</div>'}<div class="oh-status">${status}</div></div>`;
}
