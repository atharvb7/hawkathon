import { createHash } from 'node:crypto';
import { portalServices, readEmail, readPortalJson, registeredTeam, reply, sessionCookie } from '../src/lib/team-portal.js';

type Env = Record<string, string | undefined>;

export async function handleTeamAuth(req: Request, env: Env, fetcher: typeof fetch) {
  if (!env.TEAM_PORTAL_ORIGIN) return reply(503, { error: 'Team sign-in is being set up.' });
  if (req.headers.get('origin') !== env.TEAM_PORTAL_ORIGIN) return reply(403, { error: 'Open My Team on the Hawkathon site.' });
  const body = await readPortalJson(req, 8_192);
  if (!body) return reply(400, { error: 'Please try again from My Team.' });
  if (body.action === 'signout') return reply(200, { ok: true }, { 'Set-Cookie': sessionCookie() });

  try {
    const services = portalServices(env, fetcher);
    if (!services || !env.SUPABASE_SEND_EMAIL_HOOK_SECRET) return reply(503, { error: 'Team sign-in is being set up.' });
    const email = readEmail(body.email);
    if (!email) return reply(400, { error: 'Enter the team leader’s registration email.' });
    const emailKey = createHash('sha256').update(email).digest('hex');
    if (body.action === 'request') {
      const captchaToken = typeof body.captchaToken === 'string' ? body.captchaToken : '';
      if (!captchaToken) return reply(400, { error: 'Complete the human check and try again.' });
      const fresh = await services.store.cmd(['SET', `hk3:portal:request:${emailKey}`, '1', 'NX', 'EX', 60]);
      // Use the same success response whether or not this address is registered.
      if (fresh !== 'OK' || !await registeredTeam(services.store, email)) return reply(200, { ok: true });
      const { error } = await services.supabase.auth.signInWithOtp({ email, options: { captchaToken } });
      if (error) return reply(503, { error: 'Email delivery is temporarily unavailable. Please try again in a minute.' });
      return reply(200, { ok: true });
    }
    if (body.action !== 'verify' || typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) {
      return reply(400, { error: 'Enter the six-digit code from your email.' });
    }
    const attempt = `hk3:portal:verify:${emailKey}:${Math.floor(Date.now() / 600_000)}`;
    const [attempts] = await services.store.many([['INCR', attempt], ['EXPIRE', attempt, 600]], true);
    if (Number(attempts) > 8) return reply(429, { error: 'Too many guesses. Wait a few minutes before trying again.' });
    const { data, error } = await services.supabase.auth.verifyOtp({ email, token: body.code, type: 'email' });
    if (error || !data.session || !data.user?.email_confirmed_at || readEmail(data.user.email) !== email
      || !await registeredTeam(services.store, email)) {
      return reply(401, { error: 'This code is invalid or expired. Request a new code from My Team.' });
    }
    return reply(200, { ok: true }, {
      'Set-Cookie': sessionCookie(data.session.access_token, Math.min(data.session.expires_in, 3600)),
    });
  } catch {
    return reply(503, { error: 'Team sign-in is temporarily unavailable. Please try again shortly.' });
  }
}

export function POST(req: Request) {
  return handleTeamAuth(req, process.env, fetch);
}
