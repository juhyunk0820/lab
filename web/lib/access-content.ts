import "server-only";
import { matchesOwnerCsrf, privateHeaders, readSmallForm, requireOwner } from "./access";
import { editAlert, editNote, editService, editSite, listNotes, listProjectChoices, listServices, readAlertSettings, readNote, readPhotoProjects, readSite,
  readViewStats, recordAlert, removeNote } from "./catalog-editor-db";
import { FIXED_PAGES } from "./catalog-mode";
import { checkServices } from "./editor-watch";
import { parseWebhook, sendAlert } from "./service-alert";
import { CATALOG_PATH, SLUG, UUID } from "./catalog-editor-form";
import { parseNote, parseService, parseSite } from "./content-editor-form";
import { NOTES_PATH, renderNoteEdit, renderNoteList, renderNotePreview, renderServices, renderSiteEdit, renderStats, SERVICES_PATH, SITE_PATH } from "./content-editor-view";
import { DEFAULT_SITE, parseSiteContent } from "./site-content";

const areas = ["notes", "services", "site", "stats"] as const;
export type ContentArea = typeof areas[number];
export const isContentArea = (value: string): value is ContentArea => (areas as readonly string[]).includes(value);

const noteFields = ["title", "summary", "category", "publishedAt", "projectId", "body"];
const serviceFields = ["name", "description", "publicUrl", "healthUrl", "projectId", "position", "visible"];
const actions: Record<ContentArea, Record<string, string[]>> = {
  notes: { create: ["slug", ...noteFields], save: noteFields, publish: ["confirm"], withdraw: ["confirm"], remove: ["confirm"] },
  services: { create: serviceFields, save: serviceFields, remove: ["confirm"], alert: ["webhook"], alertTest: [], alertOff: ["confirm"] },
  site: { save: ["featured1", "featured2", "featured3", "stack", "career"] },
  stats: {},
};
/** Actions on the list itself, not on one saved entry. */
const listActions = ["create", "alert", "alertTest", "alertOff"];
const messages: Record<string, string> = {
  "notes.create": "초안을 등록했습니다.", "notes.save": "초안을 저장했습니다.", "notes.publish": "글을 발행했습니다.", "notes.withdraw": "글을 비공개로 전환했습니다.", "notes.remove": "글을 삭제했습니다.",
  "services.create": "서비스를 등록했습니다.", "services.save": "서비스를 저장했습니다.", "services.remove": "서비스 등록을 삭제했습니다.",
  "services.alert": "알림 주소를 저장했습니다. 시험 알림을 보내 확인하세요.", "services.alertTest": "시험 알림을 보냈습니다.",
  "services.alertFailed": "시험 알림을 보내지 못했습니다. 주소를 확인해 주세요.", "services.alertOff": "알림을 껐습니다.",
  "site.save": "홈 구성을 저장했습니다.",
};

type Fail = (status: number, message: string) => Response;
type Context = { actor: string; csrf: string; area: ContentArea; id?: string; rest: string[]; query: URLSearchParams; fail: Fail };

/** Notes, services and home content. access-catalog has already checked the owner session and the loopback origin. */
export async function contentRequest(request: Request, { actor, csrf, area, id, rest, query, fail }: Context): Promise<string | Response> {
  if (rest.length || (id !== undefined && (area === "site" || area === "stats" || (!UUID.test(id) && !(area === "notes" && id === "new"))))) return fail(404, "편집할 내용을 찾을 수 없습니다.");
  if (request.method === "POST") {
    if (query.size || id === "new") return fail(400, "요청 주소를 확인해 주세요.");
    const form = await readSmallForm(request, 700_000);
    const action = form?.get("action") ?? "";
    const command = form?.get("command") ?? "";
    const allowed = Object.hasOwn(actions[area], action) ? new Set(["csrf", "action", "command", "revision", ...actions[area][action]]) : null;
    if (!form || !allowed || !UUID.test(command) || [...form.keys()].some(key => !allowed.has(key) || form.getAll(key).length !== 1)) return fail(400, "입력값을 확인해 주세요.");
    const current = await requireOwner(request);
    if (current instanceof Response) return fail(404, "오너 로그인을 다시 해 주세요.");
    if (!matchesOwnerCsrf(form.get("csrf") ?? "", current)) return fail(403, "편집 화면을 다시 열고 시도해 주세요.");
    const rawRevision = form.get("revision") ?? "";
    const revision = /^\d{1,9}$/.test(rawRevision) ? Number(rawRevision) : null;
    if ((area !== "site" && listActions.includes(action) !== (id === undefined)) || (!listActions.includes(action) && revision === null)
      || (actions[area][action].includes("confirm") && form.get("confirm") !== "1")) return fail(400, "편집할 대상과 확인 항목을 확인해 주세요.");
    let result;
    let done = action;
    if (area === "notes" && action === "remove") {
      result = await removeNote(actor, command, id!, revision!);
    } else if (area === "notes") {
      const slug = action === "create" ? form.get("slug") : null;
      if (action === "create" && (!slug || slug.length > 64 || !SLUG.test(slug) || FIXED_PAGES.includes("/blog/" + slug))) return fail(400, "공개 주소 이름을 확인해 주세요.");
      let draft = null;
      try { if (action === "create" || action === "save") draft = parseNote(form); }
      catch { return fail(400, "제목, 요약, 본문과 작성일을 확인해 주세요."); }
      result = await editNote([actor, command, action, id ?? null, revision, slug, draft]);
    } else if (action === "alert" || action === "alertOff") {
      const webhook = action === "alert" ? parseWebhook(form.get("webhook") ?? "") : null;
      if (action === "alert" && !webhook) return fail(400, "Discord, Slack, ntfy.sh의 웹훅 주소만 쓸 수 있습니다.");
      result = await editAlert(actor, command, webhook);
    } else if (action === "alertTest") {
      const settings = await readAlertSettings();
      if (!settings) return fail(400, "먼저 알림 주소를 저장해 주세요.");
      const delivered = await sendAlert(settings.webhook, "[Lab] 시험 알림입니다. 서비스가 응답하지 않으면 이곳으로 알려 드립니다.");
      await recordAlert(settings.webhook, delivered);
      if (!delivered) done = "alertFailed";
      result = { id: "alert", revision: 1 };
    } else if (area === "services") {
      let input = null;
      try { if (action !== "remove") input = parseService(form); }
      catch { return fail(400, "이름, 표시 순서와 주소를 확인해 주세요. 공개 주소는 https만 쓸 수 있습니다."); }
      result = await editService([actor, command, action, id ?? null, revision, input]);
      // The first answer is stored before the list opens again, so a wrong address shows at once.
      if (action !== "remove" && "id" in result) await checkServices(result.id).catch(() => {});
    } else {
      let site;
      try { site = parseSite(form); }
      catch { return fail(400, "기술은 '분야 | 설명', 걸어온 길은 '기간 | 이름 | 설명' 형식으로 12줄까지 적어 주세요."); }
      result = await editSite(actor, command, revision!, site);
    }
    if ("error" in result) {
      return result.error === "missing" ? fail(404, "편집할 내용을 찾을 수 없습니다.")
        : result.error === "conflict" ? fail(409, "다른 변경이 저장되었거나 이미 쓰는 주소입니다. 편집 화면을 다시 열어 주세요.")
        : result.error === "capacity" ? fail(409, "등록 한도에 도달했습니다.") : fail(400, "입력값과 연결한 프로젝트를 확인해 주세요.");
    }
    const headers = privateHeaders();
    headers.set("Location", `${area === "notes" ? action === "remove" ? NOTES_PATH : `${NOTES_PATH}/${result.id}` : area === "services" ? SERVICES_PATH : SITE_PATH}?result=${done}`);
    return new Response(null, { status: 303, headers });
  }

  const resultKey = query.get("result");
  const message = resultKey === null ? "" : messages[`${area}.${resultKey}`];
  const preview = area === "notes" && id !== undefined && id !== "new" && query.get("view") === "preview";
  if (query.size > 1 || (query.size === 1 && !message && !preview)) return fail(400, "조회 주소를 확인해 주세요.");
  if (area === "site") {
    const row = await readSite();
    return renderSiteEdit(csrf, parseSiteContent(row?.body) ?? DEFAULT_SITE, row?.revision ?? 0, await listProjectChoices(), message);
  }
  if (area === "stats") return renderStats(await readViewStats());
  if (area === "services") return id === undefined ? renderServices(csrf, await listServices(), await listProjectChoices(), await readAlertSettings(), message) : fail(404, "서비스 목록에서 편집해 주세요.");
  if (id === undefined) return renderNoteList(await listNotes(), message);
  if (id === "new") return renderNoteEdit(csrf, await listProjectChoices());
  const item = await readNote(id);
  if (!item) return fail(404, "글을 찾을 수 없습니다.");
  if (!preview) return renderNoteEdit(csrf, await listProjectChoices(), item, message);
  const ids = [...new Set((item.draft.bodyMarkdown ?? "").match(/(?<=\/project-media\/)[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/g) ?? [])];
  const projects = ids.length ? await readPhotoProjects(ids) : new Map<string, string>();
  return renderNotePreview(csrf, item, photo => `${CATALOG_PATH}/${projects.get(photo) ?? photo}/media/${photo}`);
}
