export const SHORTLIST_KEY = 'hk3:round1:shortlist';

export type ShortlistedTeam = { id: string; name: string; theme: string };
export type Shortlist = { publishedAt: string; teams: ShortlistedTeam[] };

export function readShortlist(value: unknown): Shortlist | null {
  return typeof value === 'string' ? JSON.parse(value) as Shortlist : null;
}
