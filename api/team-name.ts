import { validateTeamName } from '../src/lib/registration.js';
import { Store } from '../src/lib/store.js';

type Env = Record<string, string | undefined>;
const reply = (status: number, body: object) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});

export async function handleTeamName(req: Request, env: Env, fetcher: typeof fetch, now = Date.now()) {
  const name = validateTeamName(new URL(req.url).searchParams.get('name'));
  if ('status' in name) return reply(name.status, { error: name.error });
  const store = Store.from(env, fetcher);
  if (!store) return reply(503, { error: 'Name availability is temporarily unavailable.' });

  try {
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    const bucket = Math.floor(now / 600_000);
    const rateKey = `hk3:name-check:${ip}:${bucket}`;
    const [count] = await store.many([['INCR', rateKey], ['EXPIRE', rateKey, 900]], true);
    if (Number(count) > 120) return reply(429, { error: 'Too many name checks. Try again in a few minutes.' });
    return reply(200, { available: !await store.teamNameTaken(name.key) });
  } catch {
    return reply(503, { error: 'Name availability is temporarily unavailable.' });
  }
}

export function GET(req: Request) {
  return handleTeamName(req, process.env, fetch);
}
