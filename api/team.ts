import { portalServices, readPortalJson, reply, roundOneWindow, signedInTeam } from '../src/lib/team-portal.js';
import { readShortlist, SHORTLIST_KEY } from '../src/lib/shortlist.js';

type Env = Record<string, string | undefined>;
const LIMITS = { problem: 2_000, solution: 4_000, deck: 2_048, repository: 2_048, video: 2_048, live: 2_048 } as const;

function link(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export async function handleTeam(req: Request, env: Env, fetcher: typeof fetch, now = () => Date.now()) {
  if (req.method === 'POST' && (!env.TEAM_PORTAL_ORIGIN || req.headers.get('origin') !== env.TEAM_PORTAL_ORIGIN)) {
    return reply(403, { error: 'Open My Team on the Hawkathon site.' });
  }
  try {
    const services = portalServices(env, fetcher);
    if (!services) return reply(503, { error: 'My Team is being set up.' });
    const team = await signedInTeam(req, services);
    if (!team) return reply(401, { error: 'Sign in with your registration email.' });
    const key = `hk3:round1:${team.teamId}`;
    const mealsKey = `hk3:finale:meals:${team.teamId}`;
    const round = roundOneWindow(env, now());
    if (req.method === 'GET') {
      const [value, published] = round.state === 'closed'
        ? await services.store.cmd(['MGET', key, SHORTLIST_KEY]) as [unknown, unknown]
        : [await services.store.cmd(['GET', key]), null];
      const shortlist = readShortlist(published);
      const result = shortlist ? (shortlist.teams.some(({ id }) => id === team.teamId) ? 'qualified' : 'not-selected') : 'pending';
      if (new URL(req.url).searchParams.get('summary') === '1') {
        return reply(200, {
          team: { id: team.teamId, name: team.teamName, theme: team.category },
          round,
          submitted: typeof value === 'string',
          result,
        });
      }
      return reply(200, {
        team: { id: team.teamId, name: team.teamName, theme: team.category, size: team.teamSize, venue: team.round1, college: team.college, leader: team.leaderName },
        round,
        submission: typeof value === 'string' ? JSON.parse(value) : null,
        result,
        meals: result === 'qualified' ? await services.store.cmd(['GET', mealsKey]).then((saved) =>
          typeof saved === 'string' ? JSON.parse(saved) : null) : null,
      });
    }
    if (req.method !== 'POST') return reply(405, { error: 'Use GET or POST.' });
    const payload = await readPortalJson(req, 24 * 1024);
    if (!payload) return reply(400, { error: 'Please check your submission and try again.' });
    if (payload.action === 'finale-meals') {
      const shortlist = round.state === 'closed' ? readShortlist(await services.store.cmd(['GET', SHORTLIST_KEY])) : null;
      if (!shortlist?.teams.some(({ id }) => id === team.teamId)) {
        return reply(403, { error: 'Meal preferences are available to Grand Finale finalists.' });
      }
      const { veg, jain } = payload;
      const size = Number(team.teamSize);
      if (typeof veg !== 'number' || typeof jain !== 'number' || !Number.isInteger(veg) || !Number.isInteger(jain)
        || veg < 0 || jain < 0 || veg + jain > size || !Number.isInteger(size)) {
        return reply(400, { error: 'Enter whole meal counts that add up to no more than your team size.' });
      }
      const meals = { veg, jain };
      await services.store.cmd(['SET', mealsKey, JSON.stringify(meals)]);
      return reply(200, { meals });
    }
    if (round.state !== 'open') return reply(403, { error: 'Round 1 submissions are closed.' });
    const submission = {} as Record<keyof typeof LIMITS, string>;
    for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
      const value = payload[key];
      const text = typeof value === 'string' ? value.trim() : '';
      if ((!text && key !== 'live') || text.length > LIMITS[key]) {
        return reply(400, { error: 'Fill in all required fields and check the maximum lengths.' });
      }
      submission[key] = text;
    }
    const github = link(submission.repository);
    if (github?.hostname !== 'github.com' || github.pathname.split('/').filter(Boolean).length < 2) {
      return reply(400, { error: 'Enter an HTTPS link to your GitHub repository.' });
    }
    if (!link(submission.deck) || !link(submission.video) || (submission.live && !link(submission.live))) {
      return reply(400, { error: 'Use shareable HTTPS links for the deck, demo video and optional live project.' });
    }
    const submittedAt = now();
    if (roundOneWindow(env, submittedAt).state !== 'open') return reply(403, { error: 'Round 1 submissions are closed.' });
    const record = { ...submission, submittedAt: new Date(submittedAt).toISOString() };
    await services.store.cmd(['SET', key, JSON.stringify(record)]);
    return reply(200, { submission: record });
  } catch {
    return reply(503, { error: 'My Team is temporarily unavailable. Please try again shortly.' });
  }
}

export function GET(req: Request) {
  return handleTeam(req, process.env, fetch);
}

export function POST(req: Request) {
  return handleTeam(req, process.env, fetch);
}
