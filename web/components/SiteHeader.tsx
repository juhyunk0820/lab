"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import styles from "./OwnerNavigation.module.css";

export function SiteHeader({ isOwner = false }: { isOwner?: boolean }) {
  const pathname = usePathname();
  const [showLogin, setShowLogin] = useState(false);
  useEffect(() => {
    const hostname = window.location.hostname.toLowerCase();
    setShowLogin(hostname !== "trycloudflare.com" && !hostname.endsWith(".trycloudflare.com"));
  }, []);
  return <header className="site-header">
    <Link className="brand" href="/" aria-label="Lab 홈"><span className="brand-mark" aria-hidden="true"><i></i><i></i></span>강주현의 <span className="brand-lab">Lab</span></Link>
    <nav className="site-nav" aria-label="사이트 탐색">
      <Link href="/projects" aria-current={pathname.startsWith("/projects") ? "page" : undefined}>프로젝트</Link>
      <Link href="/blog" aria-current={pathname.startsWith("/blog") ? "page" : undefined}>이야기</Link>
      <Link href="/#about">소개</Link>
    </nav>
    <div className="site-actions">
      {isOwner
        ? <Link className={styles.adminLink} data-owner-home="true" href="/admin" prefetch={false}>관리자 화면</Link>
        : showLogin && <Link className="login-entry" href="/login" prefetch={false} aria-current={pathname === "/login" ? "page" : undefined}>로그인</Link>}
      <ThemeToggle />
    </div>
  </header>;
}
