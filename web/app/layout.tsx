import type { Metadata } from "next";
import { headers } from "next/headers";
import { StudioLayout } from "@/components/StudioLayout";
import { getOwnerSession, ownerMenuView } from "@/lib/access";
import { STUDIO_THEME_INIT, STUDIO_SHELL_CSS } from "@/lib/studio-shell";
import { catalogReadEnabled } from "@/lib/catalog-mode";
import "./silver.css";

export const metadata: Metadata = {
  title: { default: "Juhkang Lab", template: "%s · Juhkang Lab" },
  description: "강주현의 프로젝트와 만드는 과정의 기록. 앱에서 웹과 홈서버까지 이어가는 개인 작업실입니다.",
  icons: { icon: "/icon.svg" },
};

const themeInit = STUDIO_THEME_INIT;

// The header varies by the verified request cookie. Never prerender or share it.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const owner = ownerMenuView(await getOwnerSession((await headers()).get("cookie")));
  return <html lang="ko" data-theme="light" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /><style data-studio-shell dangerouslySetInnerHTML={{ __html: STUDIO_SHELL_CSS }} /></head>
    <body>
      <StudioLayout owner={owner} catalogEditor={process.env.LAB_CATALOG_EDITOR === "1"}
        catalogRead={catalogReadEnabled()}>{children}</StudioLayout>
    </body>
  </html>;
}
