import { getPublicCatalog } from "@/lib/public-catalog";
import { publicOrigin } from "@/lib/site-origin";

export const dynamic = "force-dynamic";

/** Lists exactly what a visitor can open: published projects and notes. */
export async function GET() {
  const origin = publicOrigin();
  const { projects, notes, available } = await getPublicCatalog();
  if (!origin || !available) return new Response(null, { status: origin ? 503 : 404, headers: { "Cache-Control": "no-store" } });
  const entry = (path: string, date?: string) => `<url><loc>${origin}${path}</loc>${date ? `<lastmod>${date}</lastmod>` : ""}</url>`;
  const body = [entry("/"), entry("/projects"), entry("/blog"), entry("/blog/lab-updates"),
    ...projects.map(project => entry(`/projects/${project.slug}`, project.updatedAt)),
    ...notes.map(note => entry(`/blog/${note.slug}`, note.publishedAt))].join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`,
    { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
