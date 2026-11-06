"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import styles from "./OwnerNavigation.module.css";

export function SiteHeader({ isOwner = false }: { isOwner?: boolean }) {
  const pathname = usePathname();
  const [showLogin, setShowLogin] = useState(false);
  const [activeAnchor, setActiveAnchor] = useState("");
  useEffect(() => {
    const hostname = window.location.hostname.toLowerCase();
    setShowLogin(["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname));
  }, []);
  useEffect(() => {
    const syncAnchor = () => setActiveAnchor(window.location.hash.slice(1));
    syncAnchor();
    window.addEventListener("hashchange", syncAnchor);
    window.addEventListener("popstate", syncAnchor);
    return () => {
      window.removeEventListener("hashchange", syncAnchor);
      window.removeEventListener("popstate", syncAnchor);
    };
  }, [pathname]);

  function goToStudio() {
    setActiveAnchor("");
    if (pathname === "/") window.scrollTo({ top: 0, behavior: "auto" });
  }

  return <header className="site-header">
    <Link className="brand" href="/" aria-label="Lab 홈" onClick={goToStudio}>juhyun / lab</Link>
    <p className="sidebar-caption">강주현의 개인 작업실</p>
    <nav className="site-nav" aria-label="사이트 탐색">
      <Link href="/" onClick={goToStudio} aria-current={pathname === "/" && activeAnchor !== "github-activity" ? "page" : undefined}>스튜디오</Link>
      <Link href="/projects" aria-current={pathname.startsWith("/projects") ? "page" : undefined}>프로젝트</Link>
      <Link href="/blog" aria-current={pathname.startsWith("/blog") ? "page" : undefined}>최근 작업 기록</Link>
      <Link href="/#github-activity" onClick={() => setActiveAnchor("github-activity")} aria-current={pathname === "/" && activeAnchor === "github-activity" ? "location" : undefined}>GitHub 커밋</Link>
    </nav>
    <div className="site-actions">
      {isOwner
        ? <Link className={styles.adminLink} data-owner-home="true" href="/admin" prefetch={false}>관리자 화면</Link>
        : showLogin && <Link className="login-entry" href="/login" prefetch={false} aria-current={pathname === "/login" ? "page" : undefined}>로그인</Link>}
      <ThemeToggle />
    </div>
  </header>;
}
