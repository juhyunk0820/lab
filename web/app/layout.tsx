import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { SiteHeader } from "@/components/SiteHeader";
import { getOwnerSession } from "@/lib/access";
import "./silver.css";

export const metadata: Metadata = {
  title: { default: "강주현의 Lab", template: "%s · 강주현의 Lab" },
  description: "강주현의 프로젝트와 만드는 과정의 기록. 앱에서 웹과 홈서버까지 이어가는 개인 작업실입니다.",
  icons: { icon: "/icon.svg" },
};

const themeInit = `(function(){try{document.documentElement.dataset.theme=localStorage.getItem('silver-a-theme')==='dark'?'dark':'light'}catch{document.documentElement.dataset.theme='light'}})()`;

// The header varies by the verified request cookie. Never prerender or share it.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const isOwner = Boolean(await getOwnerSession((await headers()).get("cookie")));
  return <html lang="ko" data-theme="light" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
    <body>
      <a className="skip-link" href="#main">본문으로 건너뛰기</a>
      <div className="wrap app-shell">
        <SiteHeader isOwner={isOwner} />
        <div className="site-content">
          <main id="main">{children}</main>
          <footer className="site-footer"><div><Link className="footer-name" href="/">강주현의 Lab</Link><p>프로젝트와 만드는 과정의 기록.</p></div><div className="footer-links"><a href="https://github.com/juhyunk0820" target="_blank" rel="noreferrer">GitHub<span className="sr-only"> (새 탭)</span></a><a href="https://juhyunkang-portfolio.notion.site/" target="_blank" rel="noreferrer">포트폴리오<span className="sr-only"> (새 탭)</span></a><Link href="/#about">소개</Link></div></footer>
        </div>
      </div>
    </body>
  </html>;
}
