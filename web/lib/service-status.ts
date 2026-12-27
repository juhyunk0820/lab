export type ServiceState = "healthy" | "stopped" | "unknown";
export type PublicService = {
  id: string; name: string; description: string; url: string | null; projectSlug: string | null;
  state: ServiceState; checkedAt: string | null; lastHealthyAt: string | null; uptime: number | null;
};
export const serviceLabels = { healthy: "정상", stopped: "응답 없음", unknown: "확인 전" } as const;

/** The editor checks every minute. Past this age a stored answer says nothing about now. */
export const STALE_AFTER_MS = 5 * 60_000;

export function serviceState(healthy: boolean | null, checkedAt: Date | string | null, now = Date.now()): ServiceState {
  if (healthy === null || !checkedAt || now - new Date(checkedAt).getTime() > STALE_AFTER_MS) return "unknown";
  return healthy ? "healthy" : "stopped";
}

/** Any answer from 200 to 399 within four seconds counts; the body is never read. */
export async function answers(url: string, get: typeof fetch = fetch) {
  try {
    const response = await get(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(4_000), headers: { "User-Agent": "lab-service-check" } });
    void response.body?.cancel().catch(() => {});
    return response.status >= 200 && response.status < 400;
  } catch { return false; }
}

export function duration(from: string | Date, to: string | Date | number = Date.now()) {
  const minutes = Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}분`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}시간${minutes % 60 ? ` ${minutes % 60}분` : ""}`;
  return `${Math.floor(minutes / 1440)}일`;
}
