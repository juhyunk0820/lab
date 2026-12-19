import { NextResponse, type NextRequest } from "next/server";
import { catalogReadEnabled } from "./lib/catalog-mode";

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/catalog-render" || path.startsWith("/catalog-render/")) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (!catalogReadEnabled() || !/^\/(?:projects|blog)(?:\/[^/]+)?\/?$/.test(path)
    || ["/blog/lab-updates", "/blog/lab-release-card", "/projects/kis-signals", "/projects/kis-portfolio"].includes(path.replace(/\/$/, ""))) {
    return NextResponse.next();
  }
  if (!["GET", "HEAD"].includes(request.method)) {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } });
  }
  const destination = request.nextUrl.clone();
  const [, group, slug] = path.replace(/\/$/, "").split("/");
  destination.pathname = "/catalog-render";
  destination.search = "";
  destination.searchParams.set("group", group);
  if (slug) destination.searchParams.set("slug", slug);
  return NextResponse.rewrite(destination);
}

export const config = { matcher: ["/projects/:path*", "/blog/:path*", "/catalog-render/:path*"] };
