import type { ReactNode } from "react";
import { SiteHeader } from "./SiteHeader";
import { CONTACT_EMAIL, type StudioOwnerView } from "@/lib/studio-shell";

export function StudioLayout({ children, owner, loginLink, catalogEditor, catalogRead }: {
  children: ReactNode; owner: StudioOwnerView | null; loginLink: boolean; catalogEditor: boolean; catalogRead: boolean;
}) {
  return <>
    <a className="skip-link" href="#main">본문으로 건너뛰기</a>
    <div className="app-shell">
      <SiteHeader isOwner={Boolean(owner)} owner={owner} loginLink={loginLink} catalogEditor={catalogEditor} catalogRead={catalogRead} />
      <div className="site-content">
        <main id="main">{children}</main>
        <footer className="site-footer"><div><a className="footer-name" href="/">Juhkang Lab</a><p>강주현의 Lab은 집의 Windows 데스크탑에서 돌아갑니다.</p></div><div className="footer-links"><a href="https://github.com/juhyunk0820" target="_blank" rel="noreferrer">GitHub<span className="sr-only"> (새 탭)</span></a><a href="https://juhyunkang-portfolio.notion.site/" target="_blank" rel="noreferrer">노션 포트폴리오<span className="sr-only"> (새 탭)</span></a><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a><a href="/blog/lab-updates">Lab 업데이트</a></div></footer>
      </div>
    </div>
  </>;
}
