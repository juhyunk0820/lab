import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { link, readFile, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import sharp from "sharp";
import { UUID } from "./catalog-editor-form";

const INPUT_LIMIT = 8 * 1024 * 1024;
const OUTPUT_LIMIT = 4 * 1024 * 1024;
const BODY_LIMIT = INPUT_LIMIT + 16 * 1024;
let active = false;

export class PhotoError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function readPhotoForm(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data;\s*boundary=/i.test(type) || !request.body) throw new PhotoError(415, "사진 업로드 폼을 다시 열어 주세요.");
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d{1,9}$/.test(declared) || Number(declared) > BODY_LIMIT)) throw new PhotoError(413, "8MB 이하의 사진을 선택해 주세요.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}); }, 10000);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > BODY_LIMIT) {
        await reader.cancel();
        throw new PhotoError(413, "8MB 이하의 사진을 선택해 주세요.");
      }
      chunks.push(value);
    }
    if (timedOut) throw new PhotoError(408, "업로드 시간이 초과됐습니다.");
    return await new Response(Buffer.concat(chunks), { headers: { "content-type": type } }).formData();
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError(400, "업로드한 파일을 읽을 수 없습니다.");
  } finally {
    clearTimeout(timer);
  }
}

export async function normalizePhoto(file: File) {
  if (file.size > INPUT_LIMIT) throw new PhotoError(413, "8MB 이하의 사진을 선택해 주세요.");
  if (active) throw new PhotoError(429, "다른 사진을 처리 중입니다. 잠시 후 다시 시도해 주세요.");
  active = true;
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const kind = input.subarray(0, 3).equals(Buffer.from([255,216,255])) ? "jpeg"
      : input.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? "png"
      : input.toString("ascii", 0, 4) === "RIFF" && input.toString("ascii", 8, 12) === "WEBP" ? "webp" : null;
    if (!kind) throw new Error("Unsupported format");
    const photo = sharp(input, { limitInputPixels: 24_000_000, failOn: "warning" });
    const metadata = await photo.metadata();
    if (metadata.format !== kind || (metadata.pages ?? 1) !== 1) throw new Error("Unsupported format");
    const { data, info } = await photo.autoOrient().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 }).toBuffer({ resolveWithObject: true });
    if (data.length > OUTPUT_LIMIT) throw new PhotoError(413, "변환한 사진이 4MB를 넘었습니다. 해상도를 낮춰 다시 올려 주세요.");
    return { data, width: info.width, height: info.height, digest: hash(data) };
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError(415, "손상되지 않은 JPG, PNG 또는 정지 WebP를 선택해 주세요. 최대 2,400만 화소입니다.");
  } finally { active = false; }
}

const hash = (value: Buffer) => createHash("sha256").update(value).digest("hex");
function pathFor(id: string) {
  const root = process.env.LAB_CATALOG_MEDIA_DIR;
  if (!root || !isAbsolute(root) || !UUID.test(id)) throw new Error("Photo storage is unavailable");
  return join(root, id + ".webp");
}

export type StoredPhoto = { id: string; digest: string; bytes: number };

export async function loadPhoto(asset: StoredPhoto) {
  const path = pathFor(asset.id);
  const file = await stat(path);
  if (!file.isFile() || file.size !== asset.bytes || file.size > OUTPUT_LIMIT) throw new Error("Photo file mismatch");
  const data = await readFile(path);
  if (data.length !== asset.bytes || hash(data) !== asset.digest) throw new Error("Photo file mismatch");
  return data;
}

export async function persistPhoto(asset: StoredPhoto, data: Buffer) {
  const path = pathFor(asset.id);
  const temporary = path + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, data, { flag: "wx", mode: 0o644, flush: true });
    try { await link(temporary, path); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      await loadPhoto(asset);
    }
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function photoResponse(request: Request, asset: StoredPhoto) {
  const bytes = await loadPhoto(asset);
  return new Response(request.method === "HEAD" ? null : new Uint8Array(bytes), { headers: {
    "Content-Type": "image/webp", "Content-Length": String(bytes.length),
    "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff",
  } });
}
