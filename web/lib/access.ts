import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";

const ABSOLUTE_TTL = 8 * 60 * 60 * 1000;
const IDLE_TTL = 30 * 60 * 1000;
const FORM_TTL = 10 * 60 * 1000;
const ATTEMPT_WINDOW = 15 * 60 * 1000;
const COOKIE = "lab_owner_session";
const SCRYPT = { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };

type OwnerConfig = { username: string; salt: string; hash: string; origin: string; secure: boolean; fingerprint: string; passwordMaxCodePoints: number };
type OwnerSession = { owner: string; fingerprint: string; expiresAt: number; idleUntil: number; csrf: string };
type AuthStore = { sessions: Map<string, OwnerSession>; forms: Map<string, number>; attempts: number[]; hashing: boolean };
const storeKey = Symbol.for("lab.owner.auth.v1");
const host = globalThis as typeof globalThis & { [storeKey]?: AuthStore };
const store: AuthStore = host[storeKey] ??= { sessions: new Map(), forms: new Map(), attempts: [], hashing: false };

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function equalText(left: string, right: string): boolean {
  return timingSafeEqual(Buffer.from(digest(left), "hex"), Buffer.from(digest(right), "hex"));
}

function prune(now = Date.now()) {
  for (const [key, value] of store.sessions) {
    if (value.expiresAt <= now || value.idleUntil <= now) store.sessions.delete(key);
  }
  for (const [key, until] of store.forms) if (until <= now) store.forms.delete(key);
  store.attempts = store.attempts.filter((at) => at > now - ATTEMPT_WINDOW);
}

async function loadConfig(): Promise<OwnerConfig | null> {
  try {
    const path = process.env.LAB_OWNER_CREDENTIALS_FILE;
    const originSetting = process.env.LAB_OWNER_ORIGIN;
    if (!path || !isAbsolute(path) || !originSetting) return null;
    const origin = new URL(originSetting);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
    if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) return null;
    if (origin.protocol !== "https:" && !(origin.protocol === "http:" && loopback)) return null;
    if ((await stat(path)).size > 4096) return null;
    const raw = await readFile(path, "utf8");
    if (Buffer.byteLength(raw) > 4096) return null;
    const parsed = JSON.parse(raw);
    if (parsed.version !== 1 || typeof parsed.username !== "string" || !/^[A-Za-z0-9_.-]{3,64}$/.test(parsed.username)) return null;
    if (parsed.password?.algorithm !== "scrypt" || typeof parsed.password.salt !== "string" || typeof parsed.password.hash !== "string" || !/^[a-f0-9]{64}$/.test(parsed.password.salt) || !/^[a-f0-9]{128}$/.test(parsed.password.hash)) return null;
    const policy = parsed.passwordPolicy;
    if (policy !== undefined && (policy?.version !== 1 || policy?.minCodePoints !== 10 || policy?.maxCodePoints !== 32)) return null;
    return {
      username: parsed.username, salt: parsed.password.salt, hash: parsed.password.hash,
      origin: origin.origin, secure: origin.protocol === "https:",
      fingerprint: digest(`${raw}\n${origin.origin}`),
      passwordMaxCodePoints: policy === undefined ? 128 : 32,
    };
  } catch { return null; }
}

export async function getOwnerAuthState(): Promise<"configured" | "not-configured"> {
  return await loadConfig() ? "configured" : "not-configured";
}

export async function getOwnerPasswordPolicy(): Promise<{ minCodePoints: number; maxCodePoints: number } | null> {
  const config = await loadConfig();
  return config ? { minCodePoints: 10, maxCodePoints: config.passwordMaxCodePoints } : null;
}

function cookieToken(cookieHeader: string | null): string | null {
  const values = (cookieHeader ?? "").split(";").map((part) => part.trim()).filter((part) => part.startsWith(`${COOKIE}=`));
  if (values.length !== 1) return null;
  const token = values[0].slice(COOKIE.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export async function getOwnerSession(cookieHeader: string | null): Promise<OwnerSession | null> {
  const token = cookieToken(cookieHeader);
  prune();
  if (!token) return null;
  const config = await loadConfig();
  if (!config) return null;
  const key = digest(token);
  const session = store.sessions.get(key);
  if (!session) return null;
  if (session.fingerprint !== config.fingerprint || session.owner !== config.username) {
    store.sessions.delete(key);
    return null;
  }
  session.idleUntil = Date.now() + IDLE_TTL;
  return session;
}

export async function createLoginFormToken(): Promise<string | null> {
  if (!await loadConfig()) return null;
  prune();
  while (store.forms.size >= 100) store.forms.delete(store.forms.keys().next().value!);
  const token = randomBytes(32).toString("base64url");
  store.forms.set(digest(token), Date.now() + FORM_TTL);
  return token;
}

export function privateHeaders(): Headers {
  return new Headers({
    "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow", Vary: "Cookie, Authorization",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; form-action 'self'",
  });
}

export function accessError(request: Request, status: number, code: string, message: string): Response {
  const headers = privateHeaders();
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(request.method === "HEAD" ? null : JSON.stringify({ code, message, login: "/login" }), { status, headers });
}

export async function requireOwner(request: Request): Promise<OwnerSession | Response> {
  if (!await loadConfig()) return accessError(request, 503, "OWNER_AUTH_NOT_CONFIGURED", "오너 로그인 설정이 완료되지 않았습니다.");
  return await getOwnerSession(request.headers.get("cookie")) ?? accessError(request, 401, "OWNER_AUTH_REQUIRED", "오너 로그인이 필요합니다.");
}

export async function readSmallForm(request: Request): Promise<URLSearchParams | null> {
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return null;
  if (Number(request.headers.get("content-length") ?? 0) > 4096 || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => {}); }, 5000);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    return timedOut ? null : new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
  } catch { return null; }
  finally { clearTimeout(timeout); }
}

function sessionCookie(token: string, secure: boolean, remove = false): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${remove ? 0 : ABSOLUTE_TTL / 1000}${secure ? "; Secure" : ""}`;
}

function redirectResponse(location: string, cookie?: string): Response {
  const headers = privateHeaders();
  headers.set("Location", location);
  if (cookie) headers.set("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

export async function loginOwner(request: Request): Promise<Response> {
  const config = await loadConfig();
  if (!config) return accessError(request, 503, "OWNER_AUTH_NOT_CONFIGURED", "오너 로그인 설정이 완료되지 않았습니다.");
  if (request.headers.get("origin") !== config.origin) return accessError(request, 403, "ORIGIN_REJECTED", "로그인 화면에서 다시 시도해 주세요.");
  const form = await readSmallForm(request);
  if (!form || ["username", "password", "csrf"].some((key) => form.getAll(key).length !== 1)) return accessError(request, 400, "INVALID_FORM", "로그인 입력을 확인해 주세요.");
  const csrf = form.get("csrf")!;
  prune();
  const formKey = digest(csrf);
  if (!/^[A-Za-z0-9_-]{43}$/.test(csrf) || !store.forms.has(formKey)) return accessError(request, 403, "CSRF_REJECTED", "로그인 화면을 새로 열어 주세요.");
  store.forms.delete(formKey);
  if (store.hashing || store.attempts.length >= 5) {
    const response = accessError(request, 429, "LOGIN_RATE_LIMITED", "로그인 시도가 많습니다. 잠시 후 다시 시도해 주세요.");
    response.headers.set("Retry-After", "900");
    return response;
  }
  const username = form.get("username")!;
  const password = form.get("password")!;
  const passwordLength = [...password].length;
  if (username.length > 64 || passwordLength < 10 || passwordLength > config.passwordMaxCodePoints || Buffer.byteLength(password) > 512) return accessError(request, 400, "INVALID_FORM", "비밀번호 길이와 로그인 입력을 확인해 주세요.");
  store.attempts.push(Date.now());
  store.hashing = true;
  try {
    const derived = await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, Buffer.from(config.salt, "hex"), 64, SCRYPT, (error, key) => error ? reject(error) : resolve(key));
    });
    const passwordMatches = timingSafeEqual(derived, Buffer.from(config.hash, "hex"));
    const usernameMatches = equalText(username, config.username);
    derived.fill(0);
    if (!passwordMatches || !usernameMatches) return redirectResponse("/login?error=invalid");
    if ((await loadConfig())?.fingerprint !== config.fingerprint) return accessError(request, 503, "OWNER_AUTH_CHANGED", "로그인 설정이 변경됐습니다. 다시 시도해 주세요.");
    const previous = cookieToken(request.headers.get("cookie"));
    if (previous) store.sessions.delete(digest(previous));
    while (store.sessions.size >= 10) store.sessions.delete(store.sessions.keys().next().value!);
    const token = randomBytes(32).toString("base64url");
    const now = Date.now();
    store.sessions.set(digest(token), { owner: config.username, fingerprint: config.fingerprint, expiresAt: now + ABSOLUTE_TTL, idleUntil: now + IDLE_TTL, csrf: randomBytes(32).toString("base64url") });
    store.attempts = [];
    return redirectResponse("/", sessionCookie(token, config.secure));
  } catch { return accessError(request, 503, "LOGIN_UNAVAILABLE", "로그인을 일시적으로 사용할 수 없습니다."); }
  finally { store.hashing = false; }
}

export async function logoutOwner(request: Request): Promise<Response> {
  const config = await loadConfig();
  const session = await requireOwner(request);
  if (session instanceof Response) return session;
  if (!config || request.headers.get("origin") !== config.origin) return accessError(request, 403, "ORIGIN_REJECTED", "관리 화면에서 다시 시도해 주세요.");
  const form = await readSmallForm(request);
  if (!form || form.getAll("csrf").length !== 1 || !equalText(form.get("csrf")!, session.csrf)) return accessError(request, 403, "CSRF_REJECTED", "관리 화면을 새로 열어 주세요.");
  const token = cookieToken(request.headers.get("cookie"));
  if (token) store.sessions.delete(digest(token));
  return redirectResponse("/", sessionCookie("", config.secure, true));
}

export async function denyUnconfiguredAdminRequest(request: Request): Promise<Response> {
  const session = await requireOwner(request);
  return session instanceof Response ? session : accessError(request, 403, "OPERATION_NOT_AVAILABLE", "이 관리 작업은 아직 제공하지 않습니다.");
}
