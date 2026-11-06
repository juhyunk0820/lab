export type ContributionDay = { date: string; count: number; level: number };
export type ContributionSnapshot = { version: 1; login: string; includesRestricted: boolean; restricted: number; start: string; end: string; collectedAt: string; total: number; days: ContributionDay[] };
export const CONTRIBUTION_LOGIN: string;
export const CONTRIBUTION_PROFILE: string;
export const CONTRIBUTION_STALE_MS: number;
export function contributionWindow(now?: number): { start: string; end: string };
export function validateContributionSnapshot(input: unknown, now?: number): ContributionSnapshot | null;
export function fetchContributionCalendar(token: string, fetcher?: typeof fetch, now?: number, includeRestricted?: boolean): Promise<ContributionSnapshot>;
