import { duration } from "./service-status.ts";

export type ServiceEvent = { event?: "down" | "up"; name?: string; since?: string; at?: string };

const HOSTS = { "discord.com": /^\/api\/webhooks\/\d+\/[\w-]+$/, "hooks.slack.com": /^\/services\/\w+\/\w+\/\w+$/, "ntfy.sh": /^\/[\w-]{1,64}$/ } as const;
type Host = keyof typeof HOSTS;

/** Only the three services below, by their own webhook address. Anything else is refused before it is stored. */
export function parseWebhook(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    const path = Object.hasOwn(HOSTS, url.hostname) ? HOSTS[url.hostname as Host] : null;
    return path?.test(url.pathname) && url.href === `https://${url.hostname}${url.pathname}` ? url.href : null;
  } catch { return null; }
}
export const webhookNames: Record<Host, string> = { "discord.com": "Discord", "hooks.slack.com": "Slack", "ntfy.sh": "ntfy" };
export const webhookName = (webhook: string) => webhookNames[new URL(webhook).hostname as Host] ?? "알 수 없음";

const KST = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function alertText({ event, name, since, at }: ServiceEvent): string | null {
  if (!event || !name || !since || !at) return null;
  return event === "down" ? `[Lab] ${name}: 응답이 없습니다. ${KST.format(new Date(since))}부터 상태 확인에 답하지 않습니다.`
    : `[Lab] ${name}: 다시 정상입니다. ${duration(since, at)} 동안 응답이 없었습니다.`;
}

/** Sends one line of text. The address is a secret, so no error that could contain it is passed on. */
export async function sendAlert(webhook: string, text: string, get: typeof fetch = fetch, retryAfter = 3_000): Promise<boolean> {
  const address = parseWebhook(webhook);
  if (!address) return false;
  const plain = new URL(address).hostname === "ntfy.sh";
  const body = plain ? text : JSON.stringify(address.startsWith("https://discord.com/") ? { content: text, allowed_mentions: { parse: [] } } : { text });
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, retryAfter));
    try {
      const response = await get(address, { method: "POST", body, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(6_000),
        headers: { "Content-Type": plain ? "text/plain; charset=utf-8" : "application/json", "User-Agent": "lab-web" } });
      void response.body?.cancel().catch(() => {});
      if (response.ok) return true;
      if (response.status < 500 && response.status !== 429) return false;
    } catch {}
  }
  return false;
}
