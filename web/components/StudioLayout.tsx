import type { ReactNode } from "react";
import { SiteHeader } from "./SiteHeader";
import type { StudioOwnerView } from "@/lib/studio-shell";

export function StudioLayout({ children, owner, catalogEditor, catalogRead }: {
  children: ReactNode; owner: StudioOwnerView | null; catalogEditor: boolean; catalogRead: boolean;
}) {
  return <>
    <a className="skip-link" href="#main">본문으로 건너뛰기</a>
    <div className="app-shell">
      <SiteHeader isOwner={Boolean(owner)} owner={owner} catalogEditor={catalogEditor} catalogRead={catalogRead} />
      <div className="site-content">
        <main id="main">{children}</main>
        <footer className="site-footer"><div><a className="footer-name" href="/">강주현의 Lab</a><p>프로젝트와 만드는 과정의 기록.</p></div><div className="footer-links"><a href="https://github.com/juhyunk0820" target="_blank" rel="noreferrer">GitHub<span className="sr-only"> (새 탭)</span></a><a href="https://juhyunkang-portfolio.notion.site/" target="_blank" rel="noreferrer">포트폴리오<span className="sr-only"> (새 탭)</span></a><a href="/#about">소개</a><a href="/blog/lab-updates">변경 기록</a></div></footer>
      </div>
    </div>
  </>;
}
