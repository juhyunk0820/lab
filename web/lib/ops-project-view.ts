import "server-only";
import { escapeHtml as h } from "./access-html";
import { codeLabels, eventCodes, opsEventLabel, type OpsEventFilters, type OpsProjectQuery } from "./ops-project-contract";
import type { ProjectDetail, ProjectListEntry, Scope, Source } from "./ops-project-db";

export const PROJECTS_PATH = "/admin/projects";
const states = { draft: "초안", active: "활성", archived: "보관됨" };
const sourceKinds: Record<string, string> = { docker: "Docker", probe: "상태 검사", deploy: "배포", app: "앱 이벤트" };
const environmentKinds = { development: "개발", production: "운영" };
const serviceKinds = { web: "웹", api: "API", worker: "작업자", db: "데이터베이스", other: "기타" };
const kinds = { "docker.lifecycle": "Docker 상태", "probe.result": "상태 검사", "deploy.result": "배포 결과", "app.signal": "앱 이벤트" };
const collectionStates: Record<Source["state"], string> = {
  unregistered: "미등록", no_collection: "수집 없음", recent: "최근 수집", stale: "지연",
  partial: "부분 수집", collection_failed: "수집 실패",
};
const coverage: Record<string, string> = { verified: "검증한 구간", best_effort: "확인 가능한 범위", partial: "일부 구간", unknown: "구간 확인 불가" };
const attempts: Record<string, string> = { ok: "성공", partial: "부분 성공", failed: "실패" };
const checkStates = { pass: "정상", fail: "검사 실패", unknown: "미확인", stale: "오래된 근거" };
const checkCodes = ["docker.runtime", ...Object.keys(eventCodes["probe.result"])];

function badge(label: string, tone = "") {
  return `<span class="owner-badge"${tone ? ` data-tone="${tone}"` : ""}>${h(label)}</span>`;
}

function time(value: string | null) {
  return value ? `<time datetime="${h(value)}">${h(value.replace("T", " ").replace("Z", " UTC"))}</time>` : "기록 없음";
}

function detailLink(key: string, params: Record<string, string> = {}) {
  const search = new URLSearchParams(params).toString();
  return `${PROJECTS_PATH}/${key}${search ? `?${search}` : ""}`;
}

function input(label: string, name: string, value = "", attributes = "") {
  return `<label class="field"><span>${label}</span><input name="${name}" value="${h(value)}" ${attributes}></label>`;
}

function hidden(name: string, value: string) {
  return `<input type="hidden" name="${name}" value="${h(value)}">`;
}

function select(label: string, name: string, entries: Record<string, string>, value = "") {
  return `<label class="field"><span>${label}</span><select name="${name}">${Object.entries(entries)
    .map(([key, text]) => `<option value="${h(key)}"${key === value ? " selected" : ""}>${h(text)}</option>`).join("")}</select></label>`;
}

function projectFields(project?: Scope["project"]) {
  return input("프로젝트 이름", "name", project?.name, 'required maxlength="240"')
    + `<label class="field"><span>설명 (최대 2,000자)</span><textarea name="description" rows="3" maxlength="4000">${h(project?.description ?? "")}</textarea></label>`
    + input("공개 프로젝트 키 (선택)", "portfolioRef", project?.portfolioRef ?? "", 'maxlength="48"');
}

function newEnvironment() {
  return input("환경 키", "environmentKey", "", 'required maxlength="48"')
    + input("환경 표시명", "environmentLabel", "", 'required maxlength="240"')
    + select("환경 구분", "environmentKind", environmentKinds, "development");
}

function newService() {
  return input("서비스 키", "serviceKey", "", 'required maxlength="48"')
    + input("서비스 표시명", "serviceLabel", "", 'required maxlength="240"')
    + select("서비스 역할", "serviceKind", serviceKinds, "web");
}

function postForm(path: string, csrf: string, action: string, fields: string, submit: string, revision?: string) {
  return `<form class="ops-form" action="${h(path)}" method="post">${hidden("csrf", csrf)}${hidden("action", action)}
    ${revision ? hidden("expectedRevision", revision) : ""}${fields}<div class="owner-actions"><button class="primary" type="submit">${submit}</button></div></form>`;
}

export function renderProjects(projects: ProjectListEntry[], archived: boolean, csrf: string) {
  const list = projects.map(({ project, environments, services, capabilities }) => `
    <section class="owner-card"><div class="owner-card-heading"><div><span class="eyebrow">${h(project.key)}</span>
      <h2><a href="${h(detailLink(project.key))}">${h(project.name)}</a></h2>
      <p>${h(project.description)}</p></div>${badge(states[project.state])}</div>
      <ul class="owner-registry">${environments.map(environment => {
        const rows = services.filter(service => service.environmentId === environment.id);
        return rows.map(service => {
          const support = capabilities.find(entry => entry.serviceId === service.id);
          const href = detailLink(project.key, { environment: environment.key, service: service.key });
          return `<li><div><strong><a href="${h(href)}">${h(environment.label)} · ${h(service.label)}</a></strong>
            <p>${h(environment.key)} / ${h(service.key)}</p>
            <p>최근 관측 ${time(support?.lastObservedAt ?? null)} · 최근 수집 ${time(support?.lastCollectedAt ?? null)}</p>
            </div>${badge(support ? support.kinds.map(kind => sourceKinds[kind] ?? kind).join(" · ") : "수집원 미등록")}</li>`;
        }).join("") || `<li><div><strong>${h(environment.label)}</strong><p>등록된 서비스가 없습니다.</p></div></li>`;
      }).join("")}</ul></section>`).join("");
  const create = archived ? "" : `<details class="owner-card ops-registration" id="register"><summary>프로젝트 등록</summary>
    <p class="owner-caption">등록 후 호스트에서 수집 대상 검증을 완료하면 등록 설정에서 연결을 활성화할 수 있습니다.</p>
    ${postForm(PROJECTS_PATH, csrf, "create", `<div class="ops-fields">
      ${input("프로젝트 키", "projectKey", "", 'required maxlength="48"')}${projectFields()}
      ${newEnvironment()}${newService()}</div>`, "초안 등록")}</details>`;
  return `<div class="owner-heading"><div><span class="eyebrow">개발 루프백 · 오너 전용</span>
    <h1>${archived ? "보관된 프로젝트" : "프로젝트 운영"}</h1><p>환경별 서비스와 연결된 수집 근거를 확인합니다.</p></div>
    <a class="button" href="${PROJECTS_PATH}${archived ? "" : "?state=archived"}">${archived ? "현재 프로젝트" : "보관 보기"}</a></div>
    <div class="owner-stack">${list || '<div class="owner-empty">이 목록에 등록된 프로젝트가 없습니다.</div>'}${create}</div>`;
}

function renderSources(sources: Source[]) {
  if (!sources.length) return '<div class="owner-empty">등록된 수집원이 없습니다.</div>';
  return `<ul class="owner-registry">${sources.map(source => `<li><div>
    <strong>${h(sourceKinds[source.kind] ?? source.kind)} · ${h(source.key)}</strong>
    <p>활성 세대 ${source.generation ?? "없음"} · 마지막 시도 ${time(source.lastCollectedAt)}${source.attemptResult ? ` (${h(attempts[source.attemptResult] ?? "미확인")})` : ""}
      · 마지막 성공 ${time(source.lastSuccessAt)}</p>
    <p>최근 관측 ${time(source.lastObservedAt)}</p>
    ${source.windowFrom ? `<p>${time(source.windowFrom)} ~ ${time(source.windowTo)} · ${h(coverage[source.coverage ?? ""] ?? "구간 확인 불가")}
      ${source.gapReason ? ` · 누락 사유 ${h(source.gapReason)}` : ""}</p>` : ""}</div>
    ${badge(collectionStates[source.state], source.state === "collection_failed" ? "error"
    : source.state === "stale" || source.state === "partial" ? "warn" : source.state === "recent" ? "" : "unknown")}</li>`).join("")}</ul>`;
}

function overview(data: ProjectDetail) {
  const services = data.services.filter(service => (!data.selected.environment || data.selected.environment.id === service.environmentId)
    && (!data.selected.service || service.id === data.selected.service.id));
  const cards = services.map(service => {
    const environment = data.environments.find(row => row.id === service.environmentId)!;
    const sources = data.sources.filter(source => source.serviceId === service.id);
    const checks = data.checks.filter(check => check.serviceId === service.id);
    return `<section class="owner-card"><div class="owner-card-heading"><div><h2>${h(environment.label)} · ${h(service.label)}</h2>
      <p>${h(environment.key)} / ${h(service.key)}</p></div>
      <a class="button" href="${h(detailLink(data.project.key, { tab: "events", environment: environment.key, service: service.key }))}">이벤트 보기</a></div>
      <ul class="owner-registry">${checkCodes.map(code => {
        const evidence = checks.filter(check => check.code === code);
        if (!evidence.length) {
          const registered = sources.some(source => source.bindingId && source.kind === (code === "docker.runtime" ? "docker" : "probe"));
          return `<li><strong>${opsEventLabel(code)}</strong>${badge(registered ? "미확인" : "미등록", "unknown")}</li>`;
        }
        return evidence.map(check => `<li><div><strong>${opsEventLabel(code)}${check.checkKey ? ` · ${h(check.checkKey)}` : ""}</strong>
          <p>관측 ${time(check.observedAt)} · 활성 세대 ${check.generation}${check.statusCode === null ? "" : ` · HTTP ${check.statusCode}`}</p>
          <p>근거 <code>${h(check.eventId)}</code></p></div>
          ${badge(checkStates[check.state], check.state === "fail" ? "error" : check.state === "stale" ? "warn" : check.state === "unknown" ? "unknown" : "")}</li>`).join("");
      }).join("")}</ul><h3 class="ops-subheading">수집원</h3>${renderSources(sources)}</section>`;
  }).join("");
  return `${data.project.description ? `<p class="owner-caption">${h(data.project.description)}</p>` : ""}
    ${cards || '<div class="owner-empty">이 범위에 등록된 서비스가 없습니다.</div>'}`;
}

function eventParams(filters: OpsEventFilters): Record<string, string> {
  return { tab: "events", environment: filters.environment, from: filters.from, to: filters.to, limit: String(filters.limit),
    ...(filters.service ? { service: filters.service } : {}), ...(filters.kind ? { kind: filters.kind } : {}),
    ...(filters.code ? { code: filters.code } : {}) };
}

function events(data: ProjectDetail, filters: OpsEventFilters | null) {
  const key = data.project.key;
  const targets = `<div class="owner-actions" aria-label="이벤트 조회 환경">${data.environments.map(environment =>
    `<a class="button" href="${h(detailLink(key, { tab: "events", environment: environment.key }))}"${environment.id === data.selected.environment?.id ? ' aria-current="page"' : ""}>${h(environment.label)}</a>`).join("")}</div>`;
  if (!filters || !data.page) return `<section class="owner-card"><h2>이벤트 조회 환경</h2><p class="owner-caption">환경을 선택하면 최근 1시간의 이벤트를 조회합니다.</p>${targets}</section>`;
  const services = data.services.filter(service => service.environmentId === data.selected.environment?.id);
  const parameters = eventParams(filters);
  return `<section class="owner-card"><h2>이벤트 조회 조건</h2>${targets}
    <form method="get" action="${h(detailLink(key))}" class="ops-form">
    ${hidden("tab", "events")}${hidden("environment", filters.environment)}${hidden("limit", String(filters.limit))}
    <div class="ops-fields">
    ${select("서비스", "service", { "": "전체", ...Object.fromEntries(services.map(service => [service.key, service.label])) }, filters.service ?? "")}
    ${select("유형", "kind", { "": "전체", ...kinds }, filters.kind ?? "")}
    ${select("코드", "code", { "": "전체", ...codeLabels }, filters.code ?? "")}
    ${input("시작 시각 (UTC, 포함)", "from", filters.from, 'maxlength="27"')}
    ${input("종료 시각 (UTC, 제외)", "to", filters.to, 'maxlength="27"')}
    </div><div class="owner-actions"><button class="primary">조회</button>
    <a class="button" href="${h(detailLink(key, { tab: "events", environment: filters.environment }))}">최근 1시간</a></div>
    </form><p class="owner-caption">최근 14일 안에서 한 번에 최대 24시간을 조회할 수 있습니다.</p></section>
    <section class="owner-card"><h2>수집 상태</h2><p class="owner-caption">현재 활성 수집원의 상태이며, 아래 이력은 선택한 시간 구간의 결과입니다.</p>
    ${renderSources(data.sources)}</section>
    <section class="owner-card"><h2>이벤트</h2><p class="owner-caption">${time(data.page.from)} ~ ${time(data.page.to)}</p>
    ${data.events.length ? `<table class="ops-event-table" aria-label="운영 이벤트"><thead><tr><th scope="col">시각</th><th scope="col">이벤트</th></tr></thead>
      <tbody>${data.events.map(event => `<tr id="event-${h(event.id)}"><td><div class="log-meta">${time(event.eventAt)}
        <span>${event.timeSource === "occurred" ? "발생 시각" : "관측 시각 사용"}</span></div></td>
        <td><h3>${opsEventLabel(event.code)}</h3><p>${h(event.service)} · ${h(event.source)} · 세대 ${event.generation}</p>
        <div class="owner-origin">${Object.entries(event.payload).map(([field, value]) => `<span>${h(field)} ${h(String(value))}</span>`).join("")}</div></td>
      </tr>`).join("")}</tbody></table>` : '<div class="owner-empty">이 구간과 필터에 해당하는 이벤트가 없습니다.</div>'}
    <nav class="owner-actions" aria-label="이벤트 페이지"><a class="button" href="${h(detailLink(key, parameters))}">첫 페이지</a>
    ${data.page.nextCursor ? `<a class="button" rel="next" href="${h(detailLink(key, { ...parameters, cursor: data.page.nextCursor }))}">다음 페이지</a>` : ""}</nav>
    </section>`;
}

function settings(data: ProjectDetail, csrf: string) {
  const { project, environments, services, bindings } = data;
  const path = detailLink(project.key);
  if (project.state === "archived") return `<section class="owner-card"><h2>보관됨</h2>
    <p class="owner-caption">보관 시각 ${time(project.archivedAt)} · 개정 ${h(project.revision)}</p><p>이벤트 탭에서 보존 기간 안의 이력을 조회할 수 있습니다.</p></section>`;
  const edit = (fields: string, label: string) => postForm(path, csrf, "edit", fields, label, project.revision);
  const activate = (id: string) => postForm(path, csrf, "activate", hidden("bindingId", id), "연결 활성화", project.revision);
  return `<section class="owner-card"><div class="owner-card-heading"><h2>프로젝트 정보</h2>${badge(`개정 ${project.revision}`)}</div>
    ${edit(`<div class="ops-fields">${projectFields(project)}</div>`, "정보 저장")}</section>
    <section class="owner-card"><h2>환경과 서비스</h2>
    <details class="ops-registration"><summary>환경 추가</summary>${edit(`<div class="ops-fields">${newEnvironment()}</div>`, "환경 추가")}</details>
    ${environments.map(environment => `<details class="ops-registration"><summary>${h(environment.label)} · ${h(environment.key)}</summary>
      ${edit(hidden("environmentKey", environment.key) + input("환경 표시명", "environmentLabel", environment.label, 'required maxlength="240"'), "환경 표시명 저장")}
      ${services.filter(service => service.environmentId === environment.id).map(service => edit(
        hidden("environmentKey", environment.key) + hidden("serviceKey", service.key)
          + input(`${h(service.key)} 서비스 표시명`, "serviceLabel", service.label, 'required maxlength="240"'), "서비스 표시명 저장")).join("")}
      <details class="ops-registration"><summary>서비스 추가</summary>
      ${edit(hidden("environmentKey", environment.key) + `<div class="ops-fields">${newService()}</div>`, "서비스 추가")}</details></details>`).join("")}
    </section><section class="owner-card"><h2>수집 연결</h2>
    <p class="owner-caption">호스트에서 검증한 연결만 활성화할 수 있습니다. 후보 검증은 15분 동안 유효합니다.</p>
    ${bindings.length ? `<ul class="owner-registry">${bindings.map(binding => {
      const service = services.find(row => row.id === binding.serviceId);
      const environment = environments.find(row => row.id === service?.environmentId);
      const status = binding.state === "active" ? "활성" : binding.verified ? "검증 완료" : "재검증 필요";
      return `<li><div><strong>${h(environment?.key ?? "")} / ${h(service?.key ?? "")} / ${h(binding.sourceKey)} · ${h(sourceKinds[binding.kind] ?? binding.kind)}</strong>
        <p>호스트 <code>${h(binding.hostKey)}</code> · 대상 <code>${h(binding.targetKey)}</code> · 세대 ${binding.generation}</p>
        <p>검증 시각 ${time(binding.verifiedAt)}</p>
        ${binding.state === "candidate" && binding.verified ? activate(binding.id) : ""}</div>${badge(status)}</li>`;
    }).join("")}</ul>` : '<div class="owner-empty">활성 연결과 검증 후보가 없습니다.</div>'}
    </section><section class="owner-card"><h2>프로젝트 보관</h2>
    <p class="owner-caption">${h(project.key)}의 활성 연결 ${bindings.filter(binding => binding.state === "active").length}개와 대기 후보를 닫습니다.
      이미 수집된 이력은 이벤트 보존 기간 안에서 조회할 수 있습니다.</p>
    ${postForm(path, csrf, "archive", '<label class="field ops-confirm"><span><input type="checkbox" name="confirm" value="yes" required> 이 프로젝트를 보관합니다.</span></label>',
      "프로젝트 보관", project.revision)}</section>`;
}

export function renderProject(data: ProjectDetail, query: OpsProjectQuery, csrf: string, conflictMessage?: string) {
  const { project } = data;
  const scope = { ...(query.environment ? { environment: query.environment } : {}), ...(query.service ? { service: query.service } : {}) };
  const tabs = [["overview", "개요"], ["events", "이벤트"], ["settings", "등록 설정"]] as const;
  const content = query.tab === "overview" ? overview(data) : query.tab === "events" ? events(data, query.filters) : settings(data, csrf);
  return `<div class="owner-heading"><div><span class="eyebrow">${h(project.key)}</span><h1>${h(project.name)}</h1></div>
    <div class="owner-actions">${badge(states[project.state])}<a class="button" href="${PROJECTS_PATH}${project.state === "archived" ? "?state=archived" : ""}">프로젝트 목록</a></div></div>
    <div class="owner-nav"><nav aria-label="프로젝트 관리">${tabs.map(([tab, label]) => {
      const params = tab === "overview" ? scope : tab === "events" ? { ...scope, tab } : { tab };
      return `<a href="${h(detailLink(project.key, params))}"${query.tab === tab ? ' aria-current="page"' : ""}>${label}</a>`;
    }).join("")}</nav></div>
    <div class="owner-stack">${conflictMessage ? `<div class="owner-notice" role="alert" data-tone="warn"><strong>${h(conflictMessage)}</strong><p>아래에 최신 등록 정보를 표시합니다.</p></div>` : ""}
    ${content}</div>`;
}
