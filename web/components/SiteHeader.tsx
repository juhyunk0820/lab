"use client";

import { PendingLink as Link } from "@/components/PendingLink";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { STUDIO_NAME, STUDIO_PRIMARY_NAV, STUDIO_ACTIVITY_NAV, STUDIO_ACTIVITY_LABEL, STUDIO_MANAGEMENT_NAV, STUDIO_MANAGEMENT_LABEL, STUDIO_MARK, STUDIO_MENU_ICON, STUDIO_ACTIVITY_ICON, STUDIO_ACCOUNT_ICON, activeStudioItem, installStudioControls, type StudioOwnerView } from "@/lib/studio-shell";

export function SiteHeader({ isOwner = false, owner = null, loginLink = true, catalogEditor = false, catalogRead = false }: {
  isOwner?: boolean; owner?: StudioOwnerView | null; loginLink?: boolean; catalogEditor?: boolean; catalogRead?: boolean;
}) {
  const pathname = usePathname() ?? "";
  const accountOwner = isOwner ? owner : null;
  useEffect(() => installStudioControls(), [pathname, isOwner]);
  const active = activeStudioItem(pathname);
  return <header className="site-header">
    <div id="studio-header-inner" className="studio-header-inner">
      {catalogRead
        ? <a id="studio-brand" className="studio-brand" href="/" aria-label="Juhkang Lab 홈"><span dangerouslySetInnerHTML={{ __html: STUDIO_MARK }} /><span>{STUDIO_NAME}</span></a>
        : <Link id="studio-brand" className="studio-brand" href="/" aria-label="Juhkang Lab 홈"><span dangerouslySetInnerHTML={{ __html: STUDIO_MARK }} /><span>{STUDIO_NAME}</span></Link>}
      <div className="studio-actions"><ThemeToggle /><button id="studio-menu-toggle" className="studio-menu-toggle" type="button" aria-label="탐색 메뉴" aria-expanded="false" aria-controls="studio-navigation" title="메뉴 열기" hidden><span dangerouslySetInnerHTML={{ __html: STUDIO_MENU_ICON }} /></button></div>
      <div id="studio-navigation" className="studio-menu" hidden>
        <nav className="site-nav" aria-label="사이트 탐색">
          {STUDIO_PRIMARY_NAV.map(item => catalogRead
            ? <a key={item.key} href={item.href} aria-current={active === item.key ? "page" : undefined}>{item.label}</a>
            : <Link key={item.key} href={item.href} aria-current={active === item.key ? "page" : undefined}>{item.label}</Link>)}
          <details id="studio-activity" className="studio-activity-group" aria-labelledby="studio-activity-title">
            <summary id="studio-activity-title" className="studio-activity-label">{STUDIO_ACTIVITY_LABEL}<span className="studio-activity-chevron" dangerouslySetInnerHTML={{ __html: STUDIO_ACTIVITY_ICON }} /></summary>
            <div className="studio-activity-children">{STUDIO_ACTIVITY_NAV.map(item => catalogRead
              ? <a key={item.key} href={item.href} aria-current={active === item.key ? "page" : undefined}>{item.label}</a>
              : <Link key={item.key} href={item.href} aria-current={active === item.key ? "page" : undefined}>{item.label}</Link>)}</div>
          </details>
          {accountOwner && <details id="studio-management" className="studio-activity-group" aria-labelledby="studio-management-title">
            <summary id="studio-management-title" className="studio-activity-label">{STUDIO_MANAGEMENT_LABEL}<span className="studio-activity-chevron" dangerouslySetInnerHTML={{ __html: STUDIO_ACTIVITY_ICON }} /></summary>
            <div className="studio-activity-children">{STUDIO_MANAGEMENT_NAV.map(item => <a key={item.key} href={item.href} aria-current={active === item.key ? "page" : undefined}>{item.label}</a>)}{catalogEditor && <a href="/admin/catalog">프로젝트 카탈로그</a>}</div>
          </details>}
        </nav>
        {(accountOwner || loginLink) && <div className="studio-menu-account">
          {accountOwner
            ? <><div className="studio-account-identity"><span dangerouslySetInnerHTML={{ __html: STUDIO_ACCOUNT_ICON }} /><div><span className="studio-account-id">{accountOwner.id}</span><span className="studio-account-role">오너</span></div></div><form method="post" action="/logout"><input type="hidden" name="csrf" value={accountOwner.csrf} /><button className="studio-account-logout" type="submit">로그아웃</button></form></>
            : <a id="studio-login" className="studio-account-link" href="/login" aria-current={pathname === "/login" ? "page" : undefined}><span dangerouslySetInnerHTML={{ __html: STUDIO_ACCOUNT_ICON }} />로그인하기</a>}
        </div>}
      </div>
    </div>
  </header>;
}
