import { passages } from "@/lib/lab-graph";
import { graphInput } from "@/lib/lab-graph-node";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Published project text for scripts/graph-extract.mjs. The public gateway does not forward this path. */
export async function GET() {
  const input = await graphInput();
  if (!input) return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  return Response.json({ projects: input.projects.map(project => ({ id: project.id, title: project.title, summary: project.summary, tags: project.tags, sections: project.sections, bodyMarkdown: project.bodyMarkdown, passages: passages(project) })) },
    { headers: { "Cache-Control": "no-store" } });
}
