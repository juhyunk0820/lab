"use client";

import { STUDIO_THEME_ICON } from "@/lib/studio-shell";

export function ThemeToggle() {
  // The shared shell controller binds this static button in React and nonce HTML.
  return <button id="theme-toggle" className="theme-toggle" type="button" aria-pressed="false" aria-label="다크 테마" title="다크로 보기" hidden>
    <span dangerouslySetInnerHTML={{ __html: STUDIO_THEME_ICON }} /><span id="theme-label" className="studio-control-label">다크로 보기</span>
  </button>;
}
