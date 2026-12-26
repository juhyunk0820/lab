import { publicOrigin } from "@/lib/site-origin";

export const dynamic = "force-dynamic";

/** Public pages may be indexed; owner and internal paths may not. */
export function GET() {
  const origin = publicOrigin();
  return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /login\nDisallow: /health\n${origin ? `Sitemap: ${origin}/sitemap.xml\n` : ""}`,
    { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
