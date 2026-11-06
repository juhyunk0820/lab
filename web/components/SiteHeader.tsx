"use client";

import { PendingLink as Link } from "@/components/PendingLink";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { STUDIO_NAME, STUDIO_PRIMARY_NAV, STUDIO_ACTIVITY_NAV, STUDIO_ACTIVITY_LABEL, STUDIO_MARK, STUDIO_MENU_ICON, activeStudioItem, installStudioControls } from "@/lib/studio-shell";

export function SiteHeader({ isOwner = false }: { isOwner?: boolean }) {
  const pathname = usePathname();
  useEffect(() => installStudioControls(), [pathname, isOwner]);
  const active = activeStudioItem(pathname);
  return <header className="site-header">
    <div id="studio-header-inner" className="studio-header-inner">
      <Link id="studio-brand" className="studio-brand" href="/" aria-label="Juhkang Lab 홈"><span dangerouslySetInnerHTML={{ __html: STUDIO_MARK }} /><span>{STUDIO_NAME}</span></Link>
      <div className="studio-actions">{isOwner && <Link className="studio-owner-link" href="/admin" prefetch={false}>관리</Link>}<ThemeToggle /><button id="studio-menu-toggle" className="studio-menu-toggle" type="button" aria-label="탐색 메뉴" aria-expanded="false" aria-controls="studio-navigation" title="메뉴 열기" hidden><span dangerouslySetInnerHTML={{ __html: STUDIO_MENU_ICON }} /></button></div>
      <div id="studio-navigation" className="studio-menu" hidden>
        <p className="studio-menu-title">탐색</p>
        <nav className="site-nav" aria-label="사이트 탐색">
          {STUDIO_PRIMARY_NAV.map(item => <Link key={item.key} href={item.href} aria-current={active === item.key ? "page" : undefined}>{item.label}</Link>)}
          <div className="studio-activity-group" role="group" aria-labelledby="studio-activity-title">
            <p id="studio-activity-title" className="studio-activity-label">{STUDIO_ACTIVITY_LABEL}</p>
            <div className="studio-activity-children">{STUDIO_ACTIVITY_NAV.map(item => <Link key={item.key} href={item.href} aria-current={active === item.key ? "page" : undefined}>{item.label}</Link>)}</div>
          </div>
          {isOwner
            ? <Link className="studio-account-link" data-owner-home="true" href="/admin" prefetch={false}>관리자 화면</Link>
            : <a id="studio-login" className="studio-account-link" hidden>로그인</a>}
        </nav>
      </div>
    </div>
  </header>;
}
