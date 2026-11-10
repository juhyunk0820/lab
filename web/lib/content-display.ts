export const noteCategoryLabels = { development: "개발 기록", story: "다양한 이야기" } as const;
export const projectKindLabels = { career: "경력 프로젝트", personal: "개인 프로젝트", team: "팀 프로젝트" } as const;
export const hostingLabels = { local: "이 Lab에서 운영", external: "외부 운영", none: "호스팅 없음" } as const;
export const localStatusLabels = { healthy: "정상", stopped: "정지", partial: "이상 또는 일부 확인", stale: "관측 오래됨", unknown: "알 수 없음" } as const;

export function formatDate(date: string) {
  return date.replaceAll("-", ".");
}

export function getPortfolioSourceUrl(sourceUrl?: string): string | null {
  if (!sourceUrl) return null;
  try {
    const url = new URL(sourceUrl);
    return url.protocol === "https:" && url.hostname === "juhyunkang-portfolio.notion.site" && !url.port && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
