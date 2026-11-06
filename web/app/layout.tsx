import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import "./silver.css";

export const metadata: Metadata = {
  title: { default: "나의 Lab", template: "%s · 나의 Lab" },
  description: "개인 홈랩의 프로젝트와 직접 검증한 작업 기록을 소개합니다.",
  icons: { icon: "/icon.svg" },
};

const themeInit = `(function(){try{document.documentElement.dataset.theme=localStorage.getItem('silver-a-theme')==='dark'?'dark':'light'}catch{document.documentElement.dataset.theme='light'}})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko" data-theme="light" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInit }} /></head>
    <body>
      <a className="skip-link" href="#main">본문으로 건너뛰기</a>
      <div className="wrap">
        <SiteHeader />
        <main id="main">{children}</main>
        <footer><span>Lab · 작은 실험과 검증의 기록</span><Link href="/blog">작업 기록</Link></footer>
      </div>
    </body>
  </html>;
}
