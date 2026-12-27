import { getProjectLinkUrl, projectLinkLabels, type ProjectLink, type ProjectLinkKind } from "@/lib/project-links";

function LinkIcon({ kind }: { kind: ProjectLinkKind }) {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true" focusable="false">
    {kind === "website" ? <path d="M14 3h7v7h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H14V3ZM5 5h5v2H6v11h11v-4h2v6H4V5h1Z" />
      : kind === "github" || kind === "githubOrganization" ? <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.86c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03A9.6 9.6 0 0 1 12 6.84c.85 0 1.71.12 2.51.34 1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
      : kind === "googlePlay" ? <><path d="m4 3 10 9L4 21Z"/><path d="m5.7 2.5 10 8.3 3-2.7ZM5.7 21.5l13-5.6-3-2.7ZM17 12l3.4-2.9c2.1 1.2 2.1 4.6 0 5.8Z"/></>
      : <path d="M16.8 1.5c.2 1.8-.5 3.5-1.5 4.5-1 1-2.3 1.6-3.7 1.5-.2-1.7.6-3.3 1.5-4.3 1-1 2.4-1.6 3.7-1.7ZM20.4 17.2c-.5 1.3-.8 1.9-1.5 3.1-.9 1.5-2.1 3.2-3.6 3.2-1.3 0-1.7-.8-3.5-.8s-2.3.8-3.5.8c-1.4.1-2.5-1.5-3.5-3.1C2 15.9 1.5 11.1 3.2 8.5c1.2-1.8 3-2.8 4.8-2.8 1.5 0 2.5.8 3.8.8 1.2 0 2-.8 3.8-.8 1.5 0 3 .8 4.2 2.1-3.6 2-3 7.1.6 9.4Z"/>}
  </svg>;
}

export function ProjectLinks({ links = [], title }: { links?: ProjectLink[]; title: string }) {
  const available = links.flatMap(link => {
    const url = getProjectLinkUrl(link);
    return url ? [{ ...link, url }] : [];
  });
  if (!available.length) return null;
  return <div className="project-links" role="group" aria-label={`${title} 외부 링크`}>{available.map(link => {
    const label = link.label ?? projectLinkLabels[link.kind];
    return <a className="project-link" key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" aria-label={`${title} ${label} (새 탭)`}><LinkIcon kind={link.kind} /><span>{label}</span></a>;
  })}</div>;
}
