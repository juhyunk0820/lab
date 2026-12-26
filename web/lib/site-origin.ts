/** The registered public https address, used for share cards and the sitemap. Never taken from a request header. */
export function publicOrigin(value = process.env.LAB_PUBLIC_ORIGIN ?? process.env.LAB_OWNER_ORIGIN): string | null {
  for (const item of (value ?? "").split(",")) {
    try {
      const url = new URL(item.trim());
      if (url.protocol === "https:" && url.origin === item.trim()) return url.origin;
    } catch {}
  }
  return null;
}
