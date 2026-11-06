export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok", service: "lab-web" }, { headers: { "Cache-Control": "no-store" } });
}
