import "server-only";
import { accessError, matchesOwnerCsrf, matchesOwnerLoopback, ownerMenuView, privateHeaders, readSmallForm, requireOwner } from "./access";
import { escapeHtml, ownerHtml } from "./access-html";
import { configureCatalog, configurePhotos, confirmPhoto, editCatalog, listArchivedCatalog, listCatalog, listPublications, readCatalogItem,
  readCatalogTargets, readEditorPhoto, readEditorPhotos, registerPhoto, restoreCatalog, revertCatalog } from "./catalog-editor-db";
import { FIXED_PAGES } from "./catalog-mode";
import { checkReadmes, readmeChanged } from "./editor-watch";
import { CATALOG_PATH, parseDraft, parseHosting, SLUG, UUID, value, withSections } from "./catalog-editor-form";
import { renderCatalogArchive, renderCatalogEdit, renderCatalogImport, renderCatalogList, renderCatalogPreview } from "./catalog-editor-view";
import { contentRequest, isContentArea } from "./access-content";
import { diffLines, fetchImage, fetchReadme, importableRepository, ImportError, prepareReadme, replaceImages, repositoryImages } from "./readme-import";
import { MAX_MARKDOWN, sectionsToMarkdown } from "./markdown";
import { projectLinkLabels } from "./project-links";
import { catalogPhotosEnabled, projectPhotoUrl } from "./catalog-media";
import { normalizePhoto, persistPhoto, PhotoError, photoResponse, readPhotoForm } from "./catalog-media-store";
import { PERSONAL_TRADING_SLUG } from "./trading-dashboard";
import { readTradingPublication, readTradingSnapshot, tradingPublicationConfigured } from "./trading-snapshot-node";

const draftFields = ["title","summary","cardSummary","kind","progress","art","updatedAt","tags","body",
  "role","organization","engagement","period","outcome","sourceUrl","sourceVisibility","clientOwnedCode",...Object.keys(projectLinkLabels)];
const formFields: Record<string, string[]> = {
  create: ["slug",...draftFields], save: draftFields, publish: ["confirm"], withdraw: ["confirm"], archive: ["confirm"],
  restore: [], revert: ["publication","confirm"], checkReadmes: [],
  import: [], importSave: ["path","sha","body","images"],
  hosting: ["hosting","target","showHosting","showStatus","check"],
  media: ["cover",...Array.from({ length:8 },(_,i)=>"gallery"+(i+1))],
};
const messages: Record<string, string> = {
  create: "초안을 등록했습니다.", save: "초안을 저장했습니다.", publish: "홈과 프로젝트 상세에 발행했습니다.",
  withdraw: "프로젝트와 관련 글을 비공개로 전환했습니다.", archive: "프로젝트를 보관함으로 옮겼습니다.", hosting: "서버 설정을 저장했습니다.",
  restore: "초안으로 복원했습니다. 공개하려면 발행 미리보기로 이동하세요.",
  media: "사진 배치를 초안에 저장했습니다. 공개 페이지에 반영하려면 발행 미리보기로 이동하세요.",
  importSave: "가져온 본문을 초안에 저장했습니다. 공개하려면 발행 미리보기로 이동하세요.",
  importPartial: "가져온 본문을 저장했습니다. 일부 사진은 복사하지 못해 링크로 남았습니다.",
  revert: "이전 발행본을 초안으로 되돌렸습니다. 공개하려면 발행 미리보기로 이동하세요.",
  checkReadmes: "GitHub의 README를 확인했습니다. 가져온 뒤 바뀐 프로젝트에는 'README 바뀜'이 표시됩니다.",
  checkReadmesPartial: "GitHub에서 답을 받지 못한 README가 있습니다. 한 시간 안에 다시 확인합니다.",
  uploaded: "사진을 추가했습니다. 아래에서 대표 사진이나 상세 사진으로 선택하세요.",
};
const isHtml = (request: Request) => request.headers.get("accept")?.includes("text/html");
function saved(id: string, result: string) {
  const headers = privateHeaders();
  headers.set("Location", `${CATALOG_PATH}${id ? "/" + id : ""}?result=${result}${["media","uploaded"].includes(result) ? "#catalog-photos" : ""}`);
  return new Response(null, { status: 303, headers });
}

function fail(request: Request, status: number, message: string) {
  if (!isHtml(request)) return accessError(request, status, "CATALOG_REQUEST_FAILED", message);
  const href = status === 404 ? "/login" : CATALOG_PATH;
  return ownerHtml("프로젝트 카탈로그",
    `<section class="owner-card"><h1>프로젝트 카탈로그</h1><p role="alert">${escapeHtml(message)}</p>
    <div class="owner-actions"><a class="button" href="${href}">${status === 404 ? "오너 로그인" : "카탈로그로 돌아가기"}</a></div></section>`,
    request.method, CATALOG_PATH, status);
}

/** Copies the repository's images into this project's photo store. One bad image never blocks the text. */
async function copyImages(project: string, body: string, repository: string) {
  const stored = new Map<string, string>();
  const images = repositoryImages(body, repository);
  const deadline = Date.now() + 60_000;
  for (const { url, alt } of images.slice(0, 40)) {
    if (Date.now() > deadline) break;
    try {
      const image = await normalizePhoto(new File([new Uint8Array(await fetchImage(url, repository))], "image"));
      const description = [...alt.replace(/[\u0000-\u001f\u007f]/g, " ").trim()].slice(0, 160).join("") || "프로젝트 화면";
      const row = await registerPhoto(project, image.digest, description, image.width, image.height, image.data.length);
      if ("error" in row) break;
      await persistPhoto({ id: row.id, digest: image.digest, bytes: image.data.length }, image.data);
      await confirmPhoto(project, row.id, image.digest);
      stored.set(url, projectPhotoUrl(row.id));
    } catch {}
  }
  return { body: replaceImages(body, stored), failed: stored.size < images.length };
}

export async function catalogRequest(request: Request, path: string): Promise<Response> {
  if (process.env.LAB_CATALOG_EDITOR !== "1") return accessError(request, 404, "CATALOG_NOT_AVAILABLE", "사용할 수 없는 관리 경로입니다.");
  const session = await requireOwner(request);
  if (session instanceof Response) return session.status === 401 ? fail(request, 404, "오너 로그인 뒤 카탈로그를 열어 주세요.") : session;
  const origin = process.env.LAB_CATALOG_EDITOR_ORIGIN;
  const actor = process.env.LAB_CATALOG_ACTOR_ID;
  if (!origin || !actor || !UUID.test(actor)) return fail(request, 503, "카탈로그 설정을 확인할 수 없습니다.");
  if (!await matchesOwnerLoopback(request, origin)) return fail(request, 403, "등록한 로컬 편집 주소에서 다시 열어 주세요.");
  const [suffix, subpage, asset, ...extra] = (path === CATALOG_PATH ? "" : path.slice(CATALOG_PATH.length + 1)).split("/");
  const requested = new URL(request.url).searchParams;
  if (isContentArea(suffix)) {
    try {
      const answer = await contentRequest(request, { actor, csrf: session.csrf, area: suffix, id: subpage,
        rest: [asset, ...extra].filter(part => part !== undefined), query: requested, fail: (status, message) => fail(request, status, message) });
      if (answer instanceof Response) return answer;
      if ((await requireOwner(request)) instanceof Response) return fail(request, 404, "오너 로그인을 다시 해 주세요.");
      return ownerHtml("콘텐츠 편집", answer, request.method, path, 200, ownerMenuView(session), false, true);
    } catch { return fail(request, 503, "콘텐츠 편집을 잠시 열 수 없습니다. DB에 010 마이그레이션까지 적용됐는지 확인해 주세요."); }
  }
  if (suffix && suffix !== "new" && suffix !== "archive" && !UUID.test(suffix)) return fail(request, 404, "프로젝트를 찾을 수 없습니다.");
  const query = requested;
  try {
    if (subpage !== undefined) {
      if (subpage !== "media" || !catalogPhotosEnabled() || !UUID.test(suffix) || extra.length || query.size) {
        return fail(request, 404, "사진을 찾을 수 없습니다.");
      }
      if (request.method === "POST" && asset === undefined) {
        const form = await readPhotoForm(request);
        if ([...form.keys()].length !== 3 || ["csrf","alt","photo"].some(key=>form.getAll(key).length!==1)) {
          return fail(request,400,"사진과 대체 텍스트를 확인해 주세요.");
        }
        const csrf = form.get("csrf");
        const alt = form.get("alt");
        const file = form.get("photo");
        const current = await requireOwner(request);
        if (current instanceof Response || typeof csrf !== "string" || !matchesOwnerCsrf(csrf,current)) {
          return fail(request,403,"편집 화면을 다시 열고 시도해 주세요.");
        }
        const description = typeof alt === "string" ? alt.trim() : "";
        if (!(file instanceof File) || !description || [...description].length > 160 || /[\u0000-\u001f\u007f]/.test(description)) {
          return fail(request,400,"사진과 160자 이내의 대체 텍스트를 입력해 주세요.");
        }
        const image = await normalizePhoto(file);
        if ((await requireOwner(request)) instanceof Response) return fail(request,404,"오너 로그인을 다시 해 주세요.");
        const row = await registerPhoto(suffix,image.digest,description,image.width,image.height,image.data.length);
        if ("error" in row) return fail(request,row.error==="capacity"?409:404,
          row.error==="capacity" ? "프로젝트당 사진 48장까지 보관할 수 있습니다." : "편집할 프로젝트를 찾을 수 없습니다.");
        await persistPhoto({id:row.id,digest:image.digest,bytes:image.data.length},image.data);
        await confirmPhoto(suffix,row.id,image.digest);
        return saved(suffix,"uploaded");
      }
      if ((request.method === "GET" || request.method === "HEAD") && asset && UUID.test(asset)) {
        const row = await readEditorPhoto(suffix,asset);
        if (row) return await photoResponse(request,row);
      }
      return fail(request,404,"사진을 찾을 수 없습니다.");
    }
    if (request.method === "POST") {
      if (query.size || suffix === "new" || suffix === "archive") return fail(request, 400, "요청 주소를 확인해 주세요.");
      const form = await readSmallForm(request, 700_000);
      const action = form?.get("action") ?? "";
      const command = form?.get("command") ?? "";
      if (!form || !Object.hasOwn(formFields, action) || !UUID.test(command)) return fail(request, 400, "입력값을 확인해 주세요.");
      const fields = new Set(["csrf","action","command","revision",...formFields[action]]);
      if ([...form.keys()].some(key => !fields.has(key) || (key !== "check" && form.getAll(key).length !== 1))) {
        return fail(request, 400, "입력값을 확인해 주세요.");
      }
      const current = await requireOwner(request);
      if (current instanceof Response) return fail(request, 404, "오너 로그인을 다시 해 주세요.");
      if (!matchesOwnerCsrf(form.get("csrf") ?? "", current)) return fail(request, 403, "편집 화면을 다시 열고 시도해 주세요.");
      const rawRevision = form.get("revision") ?? "";
      const revision = /^\d{1,9}$/.test(rawRevision) ? Number(rawRevision) : 0;
      if (["create","checkReadmes"].includes(action) !== (suffix === "") || (suffix && !revision)
        || (["publish","withdraw","archive","revert"].includes(action) && form.get("confirm") !== "1")) {
        return fail(request, 400, "프로젝트나 확인 항목을 확인해 주세요.");
      }
      if (action === "checkReadmes") {
        return saved("", await checkReadmes() ? "checkReadmesPartial" : action);
      }
      let result;
      let done = action;
      if (action === "import" || action === "importSave") {
        const item = await readCatalogItem(suffix);
        if (!item || item.archived) return fail(request, 404, "프로젝트를 찾을 수 없습니다.");
        if (item.revision !== revision) return fail(request, 409, "다른 변경이 저장되었습니다. 편집 화면을 다시 열어 주세요.");
        const repository = importableRepository(item.draft);
        if (!repository) return fail(request, 400, "공개 GitHub 저장소를 연결한 프로젝트만 가져올 수 있습니다.");
        if (action === "import") {
          const file = await fetchReadme(repository);
          const body = prepareReadme(file, item.draft.title);
          const before = item.draft.bodyMarkdown ?? sectionsToMarkdown(item.draft.sections);
          return ownerHtml("가져온 내용 확인", renderCatalogImport(session.csrf, item, file, body, diffLines(before, body),
            catalogPhotosEnabled() ? repositoryImages(body, repository).length : 0), request.method, path, 200, ownerMenuView(session), false, true);
        }
        let body, source;
        try {
          body = value(form, "body", MAX_MARKDOWN);
          source = { name: repository, path: value(form, "path", 200), sha: value(form, "sha", 40), importedAt: new Date().toISOString() };
          if (!body || !source.path || !/^[a-f0-9]{40}$/.test(source.sha)) throw new Error("invalid");
        } catch { return fail(request, 400, "가져온 본문을 확인해 주세요."); }
        if (form.get("images") === "1" && catalogPhotosEnabled()) {
          const copied = await copyImages(suffix, body, repository);
          body = copied.body;
          if (copied.failed) done = "importPartial";
        }
        let draft;
        try { draft = withSections({ ...item.draft, sections: [], bodyMarkdown: body, repository: source }); }
        catch { return fail(request, 400, "본문이 너무 깁니다. 내용을 줄여 주세요."); }
        result = await editCatalog([actor, command, "save", suffix, revision, null, draft]);
      } else if (action === "restore") {
        result = await restoreCatalog(actor,command,suffix,revision);
      } else if (action === "revert") {
        const publication = form.get("publication") ?? "";
        if (!/^[1-9]\d{0,8}$/.test(publication)) return fail(request, 400, "되돌릴 발행본을 선택해 주세요.");
        result = await revertCatalog(actor,command,suffix,revision,Number(publication));
      } else if (action === "media") {
        if (!catalogPhotosEnabled()) return fail(request,404,"사진 설정을 사용할 수 없습니다.");
        const cover = form.get("cover") || null;
        const gallery = Array.from({ length:8 },(_,i)=>form.get("gallery"+(i+1)) ?? "").filter(Boolean);
        const selected = cover ? [cover,...gallery] : gallery;
        if (selected.some(id=>!UUID.test(id)) || new Set(selected).size !== selected.length) {
          return fail(request,400,"대표 사진과 상세 사진에는 서로 다른 사진을 선택해 주세요.");
        }
        result = await configurePhotos(actor,command,suffix,revision,cover,gallery);
      } else if (action === "hosting") {
        let settings;
        try { settings = parseHosting(form); }
        catch { return fail(request, 400, "연결할 프로젝트와 같은 운영 환경의 검사를 선택해 주세요."); }
        result = await configureCatalog([actor, command, suffix, revision, settings.hosting, settings.target,
          settings.environment, settings.showHosting, settings.showStatus, JSON.stringify(settings.checks)]);
      } else {
        const slug = action === "create" ? form.get("slug") : null;
        if (action === "create" && (!slug || slug.length > 64 || !SLUG.test(slug) || FIXED_PAGES.includes("/projects/" + slug))) return fail(request, 400, "공개 주소 이름을 확인해 주세요.");
        let draft = null;
        try { if (action === "create" || action === "save") draft = parseDraft(form); }
        catch { return fail(request, 400, "필수 입력과 본문 길이, 공개 링크를 확인해 주세요."); }
        if (draft && action === "save") {
          // The import record is not a form field; keep it while the same repository stays linked.
          const source = (await readCatalogItem(suffix))?.draft.repository;
          if (source && source.name === importableRepository(draft)) draft.repository = source;
        }
        result = await editCatalog([actor, command, action, suffix || null, revision || null, slug, draft]);
      }
      if ("error" in result) {
        const status = result.error === "missing" ? 404 : result.error === "conflict" ? 409 : result.error === "capacity" ? 409 : 400;
        return fail(request, status, result.error === "conflict" ? "다른 변경이 저장되었습니다. 편집 화면을 다시 열어 주세요."
          : result.error === "capacity" ? "카탈로그 한도에 도달했습니다."
          : action === "media" ? "이 프로젝트에 등록한 사진인지 확인해 주세요." : "프로젝트 또는 서버 연결 범위를 확인해 주세요.");
      }
      return saved(result.id,done);
    }

    let body;
    if (suffix === "archive") {
      const page = query.get("page") ?? "1";
      if (query.size > 1 || (query.size === 1 && !query.has("page")) || !/^[1-9]\d{0,5}$/.test(page)) {
        return fail(request,400,"보관함 페이지 번호를 확인해 주세요.");
      }
      const { items, hasNext } = await listArchivedCatalog(Number(page));
      body = renderCatalogArchive(items,Number(page),hasNext);
    } else {
      if (query.size > 1 || (query.size === 1 && query.get("view") !== "preview" && !Object.hasOwn(messages, query.get("result") ?? ""))) {
        return fail(request, 400, "조회 주소를 확인해 주세요.");
      }
      if (!suffix) body = renderCatalogList(session.csrf, await listCatalog(), item => readmeChanged(item.id, item.draft.repository), messages[query.get("result") ?? ""]);
      else if (suffix === "new") body = renderCatalogEdit(session.csrf);
      else {
        const item = await readCatalogItem(suffix);
        if (!item || (item.archived && query.has("view"))) return fail(request, 404, "프로젝트를 찾을 수 없습니다.");
        const photos = catalogPhotosEnabled() && !item.archived ? await readEditorPhotos(item.id) : null;
        const tradingPreview = query.has("view") && item.slug === PERSONAL_TRADING_SLUG;
        const trading = tradingPreview ? await readTradingSnapshot(true) : null;
        const publication = tradingPreview && tradingPublicationConfigured() ? await readTradingPublication(true) : undefined;
        if (publication !== undefined && request.headers.get("accept") === "application/json") {
          if ((await requireOwner(request)) instanceof Response) return fail(request, 404, "오너 로그인을 다시 해 주세요.");
          const headers = privateHeaders();
          headers.set("Content-Type", "application/json; charset=utf-8");
          return new Response(request.method === "HEAD" ? null : JSON.stringify(publication), { headers });
        }
        body = query.has("view") ? renderCatalogPreview(session.csrf, item, photos, trading, publication)
          : renderCatalogEdit(session.csrf, item, item.archived ? [] : await readCatalogTargets(), messages[query.get("result") ?? ""], photos,
            readmeChanged(item.id, item.draft.repository), item.archived ? [] : await listPublications(item.id));
      }
    }
    if ((await requireOwner(request)) instanceof Response) return fail(request, 404, "오너 로그인을 다시 해 주세요.");
    return ownerHtml("프로젝트 카탈로그", body, request.method, path, 200, ownerMenuView(session), false, true);
  } catch (error) {
    if (error instanceof ImportError) return fail(request,502,error.message);
    if (error instanceof PhotoError) return fail(request,error.status,error.message);
    return fail(request, 503, "카탈로그를 잠시 열 수 없습니다. 잠시 후 다시 시도해 주세요.");
  }
}
