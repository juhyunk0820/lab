import type { Metadata } from "next";
import { headers } from "next/headers";
import { StudioLayout } from "@/components/StudioLayout";
import { getOwnerSession, ownerLoginReachable, ownerMenuView } from "@/lib/access";
import { STUDIO_THEME_INIT, STUDIO_SHELL_CSS } from "@/lib/studio-shell";
import { catalogReadEnabled } from "@/lib/catalog-mode";
import "./pretendard.css";
import "./silver.css";
import "./bright-lab.css";

export const metadata: Metadata = {
  title: { default: "Juhkang Lab", template: "%s · Juhkang Lab" },
  description: "사용자 중심의 프로덕트를 만들고 배포하는 개발자 강주현의 Lab. 집의 홈 서버에서 직접 운영하는 프로젝트와 서비스를 볼 수 있습니다.",
  icons: { icon: "/icon.svg" },
};

const themeInit = STUDIO_THEME_INIT;

// The header varies by the verified request cookie. Never prerender or share it.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const requestHeaders = await headers();
  const owner = ownerMenuView(await getOwnerSession(requestHeaders.get("cookie")));
  const loginLink = await ownerLoginReachable(requestHeaders.get("host"));
  return <html lang="ko" data-theme="light" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /><style data-studio-shell dangerouslySetInnerHTML={{ __html: STUDIO_SHELL_CSS }} /></head>
    <body>
      <StudioLayout owner={owner} loginLink={loginLink} catalogEditor={process.env.LAB_CATALOG_EDITOR === "1"}
        catalogRead={catalogReadEnabled()}>{children}</StudioLayout>
    </body>
  </html>;
}
