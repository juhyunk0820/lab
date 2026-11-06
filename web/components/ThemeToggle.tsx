"use client";

import { useEffect, useState } from "react";

const storageKey = "silver-a-theme";
type Theme = "light" | "dark";

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    function sync(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return;
      const next = event.newValue === "dark" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      setTheme(next);
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function toggle() {
    const next = theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    setTheme(next);
    try { localStorage.setItem(storageKey, next); } catch { /* Storage may be disabled. */ }
  }

  return <button className="theme-toggle" type="button" onClick={toggle} aria-pressed={theme === "dark"} aria-label="다크 테마" title={theme === "light" ? "다크로 보기" : "라이트로 보기"}>
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {theme === "light" ? <><circle cx="12" cy="12" r="3.8" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> : <path d="M20.4 14a8.5 8.5 0 0 1-10.4-10.4A8.5 8.5 0 1 0 20.4 14Z" />}
    </svg><span className="sr-only">{theme === "light" ? "다크로 보기" : "라이트로 보기"}</span>
  </button>;
}
