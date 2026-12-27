import type { Metadata } from "next";
import { headers } from "next/headers";
import { StudioLayout } from "@/components/StudioLayout";
import { getOwnerSession, matchesOwnerLoopback, ownerMenuView } from "@/lib/access";
import { STUDIO_THEME_INIT, STUDIO_SHELL_CSS } from "@/lib/studio-shell";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/page-meta";
import { catalogReadEnabled } from "@/lib/catalog-mode";
import "@/public/fonts/pretendard/pretendard.css";
import "./silver.css";
import "./bright-lab.css";

// The address and share card belong to each page, so only what every page has in common is set here.
export const metadata: Metadata = { title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` }, description: SITE_DESCRIPTION, icons: { icon: "/icon.svg" } };

const themeInit = STUDIO_THEME_INIT;

// The header varies by the verified request cookie. Never prerender or share it.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const sent = await headers();
  const session = await getOwnerSession(sent.get("cookie"));
  // Through the public address the menu leaves out the pages that answer only on this computer.
  const owner = ownerMenuView(session, session !== null && !await matchesOwnerLoopback(new Request("http://lab.invalid/", { headers: sent })));
  return <html lang="ko" data-theme="light" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /><style data-studio-shell dangerouslySetInnerHTML={{ __html: STUDIO_SHELL_CSS }} /></head>
    <body>
      <StudioLayout owner={owner} catalogEditor={process.env.LAB_CATALOG_EDITOR === "1"}
        catalogRead={catalogReadEnabled()}>{children}</StudioLayout>
    </body>
  </html>;
}
