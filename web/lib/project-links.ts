/** Explicit, reviewed destinations only; never derive links from project names. */
export type ProjectLinkKind = "github" | "githubOrganization" | "googlePlay" | "appStore";
export type ProjectLink = { kind: ProjectLinkKind; url: string; label?: string };
export const projectLinkLabels = { github: "GitHub", githubOrganization: "GitHub · Organization", googlePlay: "Google Play", appStore: "App Store" } as const;

export function getProjectLinkUrl(link: ProjectLink): string | null {
  try {
    const url = new URL(link.url);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
    if (link.kind === "github" && url.hostname === "github.com" && /^\/[\w-]+\/[\w.-]+\/?$/.test(url.pathname) && !url.search) return url.href;
    if (link.kind === "githubOrganization" && url.hostname === "github.com" && /^\/[A-Za-z0-9][A-Za-z0-9-]{0,38}\/?$/.test(url.pathname) && !url.search) return url.href;
    if (link.kind === "googlePlay" && url.hostname === "play.google.com" && url.pathname === "/store/apps/details" && /^[\w]+(?:\.[\w]+)+$/.test(url.searchParams.get("id") ?? "")) return url.href;
    if (link.kind === "appStore" && url.hostname === "apps.apple.com" && /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id\d+\/?$/.test(url.pathname) && !url.search) return url.href;
    return null;
  } catch { return null; }
}
