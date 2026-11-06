import { checkPublicDatabase } from "@/lib/public-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await checkPublicDatabase();
    return Response.json({ status: "ready", service: "lab-web" }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json({ status: "not-ready", service: "lab-web" }, {
      status: 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
}
