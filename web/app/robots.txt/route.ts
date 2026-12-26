import { PUBLIC_ORIGIN } from "@/lib/site-origin";

export const dynamic = "force-dynamic";

/** Public pages may be indexed; owner and internal paths may not. */
export function GET() {
  return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /login\nDisallow: /health\nSitemap: ${PUBLIC_ORIGIN}/sitemap.xml\n`,
    { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
