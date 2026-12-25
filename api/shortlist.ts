import { event, themes } from '../src/data/event.js';
import { checkAdmin } from '../src/lib/admin.js';
import { Store } from '../src/lib/store.js';
import { readPortalJson, reply, roundOneWindow } from '../src/lib/team-portal.js';
import { readShortlist, SHORTLIST_KEY, type ShortlistedTeam } from '../src/lib/shortlist.js';

export async function handleShortlist(req: Request, env: Record<string, string | undefined>, fetcher: typeof fetch, now = Date.now) {
  if (req.method === 'POST') {
    if (!env.TEAM_PORTAL_ORIGIN || req.headers.get('origin') !== env.TEAM_PORTAL_ORIGIN) {
      return reply(403, { error: 'Open the organiser page on the Hawkathon site.' });
    }
    const denied = checkAdmin(req, env);
    if (denied) return denied;
    if (roundOneWindow(env, now()).state !== 'closed') {
      return reply(409, { error: 'Configure the Round 1 dates and wait for submissions to close before publishing results.' });
    }
  }

  try {
    const store = Store.from(env, fetcher);
    if (!store) return reply(503, { error: 'The event database is unavailable.' });
    if (req.method === 'GET') return reply(200, { shortlist: readShortlist(await store.cmd(['GET', SHORTLIST_KEY])) });

    const body = await readPortalJson(req, 8192);
    const ids = body?.teamIds;
    const max = event.finale.teamsPerTheme;
    if (!Array.isArray(ids) || !ids.length || ids.length > max * themes.length
      || ids.some((id) => typeof id !== 'string' || !/^HK2-[A-Z0-9]{6}$/.test(id))
      || new Set(ids).size !== ids.length) {
      return reply(400, { error: 'Enter valid team IDs, with no duplicates and up to 14 per theme.' });
    }
    const [rows, submissions] = await Promise.all([
      store.cmd(['MGET', ...ids.map((id) => `hk3:team:${id}`)]),
      store.cmd(['MGET', ...ids.map((id) => `hk3:round1:${id}`)]),
    ]) as [unknown[], unknown[]];
    const counts = new Map<string, number>();
    const teams: ShortlistedTeam[] = [];
    for (const [index, id] of ids.entries()) {
      const row = typeof rows[index] === 'string' ? JSON.parse(rows[index] as string) : null;
      if (!row || !submissions[index] || !themes.some((theme) => theme.name === row.category)) {
        return reply(400, { error: `${id} needs a valid team registration and a saved Round 1 submission.` });
      }
      const count = (counts.get(row.category) ?? 0) + 1;
      if (count > max) return reply(400, { error: `${row.category} can have up to ${max} finalists.` });
      counts.set(row.category, count);
      teams.push({ id, name: row.teamName, theme: row.category });
    }
    const shortlist = { publishedAt: new Date(now()).toISOString(), teams };
    await store.cmd(['SET', SHORTLIST_KEY, JSON.stringify(shortlist)]);
    return reply(200, { shortlist });
  } catch {
    return reply(503, { error: 'The shortlist is temporarily unavailable.' });
  }
}

export const GET = (request: Request) => handleShortlist(request, process.env, fetch);
export const POST = (request: Request) => handleShortlist(request, process.env, fetch);
