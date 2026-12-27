/** Home content the owner can edit. Until something is saved the site shows these values. */
export type SiteContent = {
  /** One slug per home card, in order. An empty one is filled with a recent project. */
  featured: string[];
  stack: { area: string; text: string }[];
  career: { when: string; what: string; detail: string }[];
};

export const DEFAULT_SITE: SiteContent = {
  featured: ["kis-ai-trading", "home-lab", "ai-petdoctor"],
  stack: [
    { area: "앱", text: "React Native, Expo, React Native for Windows, Electron으로 iOS, Android, Windows 앱을 만들었습니다." },
    { area: "웹", text: "Next.js와 React, TypeScript로 이 사이트와 운용 데스크 웹을 만들었습니다." },
    { area: "서버", text: "Node.js로 거래 서버를, Spring Boot로 Artiv 서버를, Python으로 주식 자동매매 첫 버전의 매매 엔진을 만들었습니다. 집의 Windows 데스크탑을 홈 서버로 구축해 Lab과 거래 서버를 함께 운영하고 있습니다." },
    { area: "데이터", text: "PostgreSQL로 원장과 콘텐츠를 관리하고 백업과 복원을 시험했습니다." },
    { area: "운영", text: "Docker Compose, GitHub Actions, PowerShell, Tailscale Funnel로 배포와 복구를 자동화했습니다." },
    { area: "AI", text: "OpenAI API의 함수 호출로 AI가 앱 기능을 도구처럼 쓰게 했습니다." },
  ],
  career: [
    { when: "2025.10 – 2026.04", what: "대모산개발단", detail: "프론트엔드 개발자. AI 펫닥터와 Healing Sound 앱을 맡았습니다." },
    { when: "2019.03 – 2026.02", what: "세종대학교", detail: "컴퓨터공학과 학사" },
    { when: "2024", what: "캡스톤디자인 우수상", detail: "AI 기반 실시간 교통안내 시스템" },
  ],
};

const text = (value: unknown, limit: number) => typeof value === "string" && value.trim() !== "" && value.length <= limit;
type Row = Record<string, unknown>;
const rows = (value: unknown, keys: Record<string, number>) => Array.isArray(value) && value.length <= 12
  && value.every(row => row !== null && typeof row === "object" && Object.entries(keys).every(([key, limit]) => text((row as Row)[key], limit)));

/** Stored content is checked again on the way out; anything unexpected falls back to the defaults. */
export function parseSiteContent(value: unknown): SiteContent | null {
  if (value === null || typeof value !== "object") return null;
  const { featured, stack, career } = value as Row;
  if (!Array.isArray(featured) || featured.length > 3 || !featured.every(slug => typeof slug === "string" && /^[a-z0-9-]{0,64}$/.test(slug))
    || !rows(stack, { area: 40, text: 600 }) || !rows(career, { when: 60, what: 100, detail: 300 })) return null;
  return { featured, stack, career } as SiteContent;
}

/** Three home cards. A place that is empty, or whose project is not public, takes the newest project not chosen elsewhere. */
export function featuredProjects<T extends { slug: string }>(slugs: string[], newestFirst: T[]): T[] {
  const chosen = [0, 1, 2].map(i => slugs[i] ? newestFirst.find(project => project.slug === slugs[i]) : undefined);
  const rest = newestFirst.filter(project => !chosen.includes(project));
  return chosen.flatMap(project => project ?? rest.shift() ?? []);
}

/** One line per row, fields separated by " | ", so the editor needs no script to add or remove rows. */
export function parseLines<K extends string>(source: string, keys: readonly K[]) {
  return source.split("\n").map(line => line.trim()).filter(Boolean).map(line => {
    const parts = line.split("|").map(part => part.trim());
    if (parts.length !== keys.length || parts.some(part => !part)) throw new Error("invalid");
    return Object.fromEntries(keys.map((key, i) => [key, parts[i]])) as Record<K, string>;
  });
}
export const formatLines = <K extends string>(list: Record<K, string>[], keys: readonly K[]) =>
  list.map(row => keys.map(key => row[key]).join(" | ")).join("\n");
/** Twelve rows at their longest, so whatever was accepted can be saved again unchanged. */
export const MAX_LINES = 8000;
export const STACK_KEYS = ["area", "text"] as const;
export const CAREER_KEYS = ["when", "what", "detail"] as const;
