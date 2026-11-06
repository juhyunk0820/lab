export type ReleaseChange = { type: 'added' | 'changed' | 'fixed' | 'security'; text: string };
export type PublishedRelease = { version: string; commit: string; releasedAt: string; sourceId: string; title: string; summary: string; changes: ReleaseChange[]; releaseUrl: string };
export function validatePublishedReleases(input: unknown, now?: number): PublishedRelease[] | null;
export function releaseCardSvg(release: PublishedRelease | null): string;
