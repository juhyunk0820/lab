import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getPublicCatalog } from "@/lib/public-catalog";
import { countView } from "@/lib/page-views";

export const dynamic = "force-dynamic";

// Keep the standalone deck out of /public so unpublishing the project hides it too.
export async function GET(request: Request) {
  const { projects, available } = await getPublicCatalog();
  if (!available || !projects.some(project => project.slug === "kis-ai-trading")) {
    return new Response(null, { status: available ? 404 : 503 });
  }

  countView("/projects/kis-portfolio", request.headers.get("x-lab-visit"));
  const html = (await readFile(join(process.cwd(), "content", "kis-portfolio.html"), "utf8")).replaceAll("\r\n", "\n");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) return new Response(null, { status: 500 });
  const digest = createHash("sha256").update(script).digest("base64");
  return new Response(html, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": `default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
  } });
}
