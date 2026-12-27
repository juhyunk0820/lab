import "server-only";
import { escapeHtml } from "./access-html";
import { CALLS, OUTCOMES, PRICES, PRICES_CHECKED, dollars, type CallKind, type Outcome, type UsageDay, type UsageTotal } from "./lab-usage";
import type { UsageReport } from "./lab-usage-node";

/** Whether GPT answers, with which model, and how much of each limit this server has used. */
export type AskStatus = { enabled: boolean; model: string; minute: number; day: number; together: number; limits: { perMinute: number; perDay: number; together: number } };
export const USAGE_PERIODS = { today: "오늘", week: "최근 7일", month: "이번 달", all: "전체" } as const;
export type UsagePeriod = keyof typeof USAGE_PERIODS;

const seoulTime = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const count = (value: number) => Math.round(value).toLocaleString("ko-KR");
const longDay = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
const shortDay = (day: string) => `${Number(day.slice(5, 7))}.${day.slice(8, 10)}`;
const callsOf = (total: UsageTotal) => Object.values(total.calls).reduce((sum, call) => sum + call.n, 0);
/** A whole percentage from 0 to 100 for the `p0`…`p100` length classes. Anything above zero stays visible. */
export const share = (value: number, of: number) => value > 0 && of > 0 ? Math.min(100, Math.max(2, Math.round(value / of * 100))) : 0;

/** The top of a value axis: the next of 1, 2, 4, 6, 8 or 10 times a power of ten, so that the middle line is a round number too. */
export function axisTop(most: number): number {
  if (!(most > 0)) return 2;
  const unit = 10 ** Math.floor(Math.log10(most));
  const top = [1, 2, 4, 6, 8, 10].find(step => step * unit >= most)! * unit;
  return Math.max(2, top);
}

export function periodTile(label: string, total: UsageTotal): string {
  return `<li class="oh-tile"><span>${escapeHtml(label)}</span><strong>${count(total.questions)}<small>개 질문</small></strong><p>추정 비용 <b>${dollars(total.cost)}</b></p><p>GPT 호출 ${count(callsOf(total))}번</p></li>`;
}

/** One measure for each day as columns. The same numbers are in the table under the charts. */
function chart(title: string, days: UsageDay[], value: (day: UsageDay) => number, text: (value: number) => string): string {
  const total = days.reduce((sum, day) => sum + value(day), 0);
  const top = axisTop(Math.max(...days.map(value)));
  const columns = days.map(day => `<span class="oh-col"><i class="p${share(value(day), top)}"></i><span class="oh-tip"><b>${longDay(day.day)}</b>${text(value(day))}</span></span>`).join("");
  const line = (at: string, label: string) => `<span class="oh-line" data-at="${at}"><span>${label}</span></span>`;
  return `<figure class="oh-chart"><figcaption><h3>${escapeHtml(title)}</h3><b>${text(total)}</b></figcaption><div class="oh-plot" aria-hidden="true">${line("top", text(top))}${line("mid", text(top / 2))}${line("base", text(0))}${columns}${total > 0 ? "" : '<span class="oh-blank">아직 기록이 없습니다</span>'}</div><div class="oh-axis" aria-hidden="true"><span>${shortDay(days[0].day)}</span><span>${shortDay(days[Math.floor(days.length / 2)].day)}</span><span>${shortDay(days.at(-1)!.day)} 오늘</span></div></figure>`;
}

function dayTable(days: UsageDay[]): string {
  const used = days.filter(day => day.questions > 0 || callsOf(day) > 0).reverse();
  const rows = used.map(day => `<tr><th scope="row">${longDay(day.day)}</th><td>${count(day.questions)}</td><td>${count(day.paid)}</td><td>${count(callsOf(day))}</td><td>${count(day.input)}</td><td>${count(day.output)}</td><td>${dollars(day.cost)}</td></tr>`).join("");
  return `<details class="oh-panel"><summary>날짜별 표로 보기</summary><div class="oh-scroll"><table class="oh-table"><caption>최근 30일의 날짜별 질문 수와 추정 비용</caption><thead><tr><th scope="col">날짜</th><th scope="col">질문</th><th scope="col">GPT가 받은 질문</th><th scope="col">GPT 호출</th><th scope="col">입력 토큰</th><th scope="col">출력 토큰</th><th scope="col">추정 비용</th></tr></thead><tbody>${rows || '<tr><th scope="row">기록 없음</th><td>0</td><td>0</td><td>0</td><td>0</td><td>0</td><td>$0.0000</td></tr>'}</tbody></table></div></details>`;
}

function outcomes(total: UsageTotal): string {
  const seconds = total.timed ? `${(total.ms / total.timed / 1000).toFixed(1)}초` : null;
  const rows = (Object.keys(OUTCOMES) as Outcome[]).map(key => `<li><span>${OUTCOMES[key]}</span><span class="oh-meter" aria-hidden="true"><span class="p${share(total.outcomes[key], total.questions)}"></span></span><b>${count(total.outcomes[key])}개</b></li>`).join("");
  return `<div class="oh-panel"><h3>질문이 어떻게 끝났나</h3><p>질문 ${count(total.questions)}개 가운데 GPT가 받은 질문은 ${count(total.paid)}개입니다.${seconds ? ` GPT까지 간 질문은 평균 ${seconds} 걸렸습니다.` : ""}</p><ul class="oh-shares">${rows}</ul></div>`;
}

function calls(total: UsageTotal): string {
  const row = (name: string, call: UsageTotal["calls"][CallKind], tag = "td") => `<tr><th scope="row">${name}</th><${tag}>${count(call.n)}</${tag}><${tag}>${count(call.failed)}</${tag}><${tag}>${count(call.input)}</${tag}><${tag}>${count(call.cached)}</${tag}><${tag}>${count(call.output)}</${tag}><${tag}>${dollars(call.cost)}</${tag}></tr>`;
  const sum = Object.values(total.calls).reduce((all, call) => ({ n: all.n + call.n, failed: all.failed + call.failed, input: all.input + call.input, cached: all.cached + call.cached, output: all.output + call.output, cost: all.cost + call.cost, unpriced: 0 }), { n: 0, failed: 0, input: 0, cached: 0, output: 0, cost: 0, unpriced: 0 });
  const unpriced = total.unpriced ? `<p>가격표에 없는 모델의 호출 ${count(total.unpriced)}번은 비용에 넣지 못했습니다.</p>` : "";
  return `<div class="oh-panel"><h3>호출별 토큰과 비용</h3><p>질문 하나에 GPT를 두 번(출발점 고르기, 답 쓰기) 부르고, 질문을 벡터로 바꾸는 호출이 한 번 더 있습니다.</p>${unpriced}<div class="oh-scroll"><table class="oh-table"><caption>호출 종류별 횟수, 토큰, 추정 비용</caption><thead><tr><th scope="col">호출</th><th scope="col">횟수</th><th scope="col">실패</th><th scope="col">입력 토큰</th><th scope="col">그중 캐시</th><th scope="col">출력 토큰</th><th scope="col">추정 비용</th></tr></thead><tbody>${(Object.keys(CALLS) as CallKind[]).map(kind => row(CALLS[kind], total.calls[kind])).join("")}</tbody><tfoot>${row("합계", sum)}</tfoot></table></div></div>`;
}

export function limits(ask: AskStatus): string {
  const item = (label: string, used: number, limit: number) => `<li><span>${label}<b>${count(used)} / ${count(limit)}</b></span><span class="oh-meter" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="${limit}" aria-valuenow="${Math.min(used, limit)}"><span class="p${share(used, limit)}"></span></span></li>`;
  return `<ul class="oh-limits">${item("최근 1분", ask.minute, ask.limits.perMinute)}${item("최근 24시간", ask.day, ask.limits.perDay)}${item("동시에 처리 중", ask.together, ask.limits.together)}</ul>`;
}

function prices(): string {
  const rows = Object.entries(PRICES).map(([model, price]) => `<tr><th scope="row">${escapeHtml(model)}</th><td>$${price.input}</td><td>$${price.cached}</td><td>${price.output ? `$${price.output}` : "없음"}</td></tr>`).join("");
  return `<div class="oh-panel"><h3>비용을 계산한 방법</h3><p>OpenAI가 응답마다 알려 준 토큰 수에 아래 가격을 곱했습니다. 가격은 ${PRICES_CHECKED}에 OpenAI 모델 안내 페이지에서 확인한 값이며, 토큰 100만 개당 달러입니다.</p><div class="oh-scroll"><table class="oh-table"><caption>모델별 토큰 가격</caption><thead><tr><th scope="col">모델</th><th scope="col">입력</th><th scope="col">캐시된 입력</th><th scope="col">출력</th></tr></thead><tbody>${rows}</tbody></table></div><ul class="oh-notes"><li>이 화면의 비용은 추정치이고 청구서가 아닙니다. 실제 청구액과 남은 크레딧은 <a href="https://platform.openai.com/usage" rel="noopener noreferrer">OpenAI 사용량 화면</a>에서 확인합니다.</li><li>OpenAI가 가격을 바꾸면 이 표를 고치기 전까지 추정치가 어긋납니다.</li><li>저장하는 것은 날짜별 횟수와 토큰 수뿐입니다. 질문과 답의 내용, 누가 물었는지는 저장하지 않습니다.</li><li>날짜는 한국 시각 기준이고, 400일이 지난 기록은 새 기록을 저장할 때 지웁니다.</li></ul></div>`;
}

/** Says so when the numbers are only what this process counted, so missing history is not read as no usage. */
export function sourceNotice(usage: UsageReport): string {
  if (usage.source === "database") return "";
  const since = `${seoulTime.format(new Date(usage.since))} KST`;
  return `<div class="oh-notice" role="status"><strong>${usage.reason === "not-configured" ? "DB가 연결되지 않아 저장된 기록을 읽지 못했습니다." : "지금은 DB에서 기록을 읽지 못했습니다."}</strong>이 서버가 켜진 뒤(${since}) 직접 센 것만 보여 드립니다. ${usage.reason === "not-configured" ? "서버를 다시 켜면 이 숫자는 사라집니다." : "아직 저장하지 못한 것은 DB가 돌아오면 저장합니다."}</div>`;
}

/** Shown with a 503 when the counters or the question status could not be read at all. */
export function renderUsageUnavailable(): string {
  return `<div class="oh"><section class="oh-hero" data-kind="page" aria-labelledby="usage-title"><div><p class="oh-crumb"><a href="/admin">오너 홈</a> / AI 사용량</p><h1 id="usage-title">AI 사용량</h1><p class="oh-lead" role="alert">AI 사용량을 지금 불러오지 못했습니다. 잠시 뒤 다시 조회해 주세요.</p><div class="oh-actions"><a class="oh-primary" href="/admin/ai">다시 조회</a><a class="oh-button" href="/admin">오너 홈</a></div></div></section></div>`;
}

/** The AI usage page. Everything shown is a count or a sum; nothing a visitor typed can reach this markup. */
export function renderUsage(usage: UsageReport, ask: AskStatus, period: UsagePeriod, editor = false): string {
  const { summary } = usage;
  const total = summary[period];
  const state = ask.enabled ? `<span class="oh-chip" data-tone="ok">GPT 답변 켜짐</span><span class="oh-chip">${escapeHtml(ask.model)}</span>` : `<span class="oh-chip" data-tone="warn">${editor ? "이 편집 서버에는 OpenAI 키가 없음" : "GPT 답변 꺼짐"}</span>`;
  const tabs = (Object.keys(USAGE_PERIODS) as UsagePeriod[]).map(key => `<a href="/admin/ai?period=${key}#detail"${key === period ? ' aria-current="true"' : ""}>${USAGE_PERIODS[key]}</a>`).join("");
  return `<div class="oh"><section class="oh-hero" data-kind="page" aria-labelledby="usage-title"><div><p class="oh-crumb"><a href="/admin">오너 홈</a> / AI 사용량</p><h1 id="usage-title">AI 사용량</h1><p class="oh-lead">지식 그래프에 한 질문이 몇 개였고 GPT 비용이 얼마쯤 나왔는지 날짜별로 봅니다.</p><p class="oh-chips">${state}<span class="oh-chip">${summary.first ? `${longDay(summary.first)}부터 기록` : "아직 기록 없음"}</span></p></div></section>${sourceNotice(usage)}<section class="oh-section" aria-labelledby="usage-periods"><div class="oh-head"><div><h2 id="usage-periods">한눈에 보기</h2><p>질문은 받은 것 모두를 셉니다. 같은 질문에 저장해 둔 답을 돌려준 경우처럼 GPT를 부르지 않은 질문도 들어 있습니다.</p></div><a class="oh-more" href="/admin/ai">다시 조회</a></div><ul class="oh-tiles">${periodTile("오늘", summary.today)}${periodTile("최근 7일", summary.week)}${periodTile("이번 달", summary.month)}${periodTile("전체", summary.all)}</ul></section><section class="oh-section" aria-labelledby="usage-days"><div class="oh-head"><div><h2 id="usage-days">최근 30일</h2><p>막대에 마우스를 올리거나 막대를 누르면 그날의 값이 나옵니다. 같은 값이 아래 표에 있습니다.</p></div></div><div class="oh-two"><div class="oh-panel">${chart("질문 수", summary.days, day => day.questions, value => `${count(value)}개`)}</div><div class="oh-panel">${chart("추정 비용", summary.days, day => day.cost, value => value ? dollars(value) : "$0")}</div></div>${dayTable(summary.days)}</section><section class="oh-section" id="detail" aria-labelledby="usage-detail"><div class="oh-head"><div><h2 id="usage-detail">자세히</h2><p>기간을 골라 질문 결과와 호출별 사용량을 봅니다.</p></div><nav class="oh-tabs" aria-label="기간">${tabs}</nav></div>${outcomes(total)}${calls(total)}</section><section class="oh-section" aria-labelledby="usage-limits"><div class="oh-head"><div><h2 id="usage-limits">한도와 계산 기준</h2></div></div><div class="oh-panel"><h3>지금 쓰고 있는 한도</h3>${editor ? "<p>이 편집 서버는 질문을 받지 않아 한도를 세지 않습니다. 한도는 공개 화면을 내보내는 서버의 이 화면에서 봅니다.</p>" : `<p>한도를 넘으면 GPT를 부르지 않고 그래프에서 찾은 근거만 보여 줍니다. 서버를 다시 켜면 0부터 다시 셉니다.</p>${limits(ask)}`}</div>${prices()}</section></div>`;
}
