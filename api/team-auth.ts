import { createHash } from 'node:crypto';
import { createTeamSession, EMAIL_OTP_PATTERN, portalServices, readEmail, readPortalJson, registeredTeam, reply, revokeTeamSession, sessionCookie } from '../src/lib/team-portal.js';

type Env = Record<string, string | undefined>;

export async function handleTeamAuth(req: Request, env: Env, fetcher: typeof fetch) {
  if (!env.TEAM_PORTAL_ORIGIN) return reply(503, { error: 'Team sign-in is being set up.' });
  if (req.headers.get('origin') !== env.TEAM_PORTAL_ORIGIN) return reply(403, { error: 'Open My Team on the Hawkathon site.' });
  const body = await readPortalJson(req, 8_192);
  if (!body) return reply(400, { error: 'Please try again from My Team.' });
  try {
    const services = portalServices(env, fetcher);
    if (body.action === 'signout') {
      if (services) await revokeTeamSession(services.store, req);
      return reply(200, { ok: true }, { 'Set-Cookie': sessionCookie() });
    }
    if (!services || !env.SUPABASE_SEND_EMAIL_HOOK_SECRET) return reply(503, { error: 'Team sign-in is being set up.' });
    const email = readEmail(body.email);
    if (!email) return reply(400, { error: 'Enter the team leader’s registration email.' });
    const emailKey = createHash('sha256').update(email).digest('hex');
    if (body.action === 'request') {
      const captchaToken = typeof body.captchaToken === 'string' ? body.captchaToken : '';
      if (!captchaToken) return reply(400, { error: 'Complete the human check and try again.' });
      const fresh = await services.store.cmd(['SET', `hk3:portal:request:${emailKey}`, '1', 'NX', 'EX', 60]);
      if (fresh !== 'OK') {
        return reply(429, { error: 'Wait one minute between sign-in code requests.' }, { 'Retry-After': '60' });
      }
      // Keep the first response generic for addresses that cannot sign in.
      if (!await registeredTeam(services.store, email)) return reply(200, { ok: true });
      const { error } = await services.supabase.auth.signInWithOtp({ email, options: { captchaToken } });
      if (error) {
        const code = error.code && /^[a-z_]{1,64}$/.test(error.code) ? error.code : undefined;
        console.warn('[team-auth] Supabase rejected OTP request', { status: error.status, code });
        if (code === 'captcha_failed') {
          return reply(400, { error: 'The human check expired or could not be verified. Complete it again and retry in one minute.' });
        }
        if (error.status === 429) {
          return reply(429, { error: 'Too many sign-in code requests. Wait a minute and try again.' });
        }
        return reply(503, { error: 'Email delivery is temporarily unavailable. Please try again in a minute.' });
      }
      return reply(200, { ok: true });
    }
    if (body.action !== 'verify' || typeof body.code !== 'string' || !EMAIL_OTP_PATTERN.test(body.code)) {
      return reply(400, { error: 'Enter the sign-in code from your email.' });
    }
    const attempt = `hk3:portal:verify:${emailKey}:${Math.floor(Date.now() / 600_000)}`;
    const [attempts] = await services.store.many([['INCR', attempt], ['EXPIRE', attempt, 600]], true);
    if (Number(attempts) > 8) return reply(429, { error: 'Too many guesses. Wait a few minutes before trying again.' });
    const { data, error } = await services.supabase.auth.verifyOtp({ email, token: body.code, type: 'email' });
    const team = !error && data.session && data.user?.email_confirmed_at && readEmail(data.user.email) === email
      ? await registeredTeam(services.store, email) : null;
    if (!team) {
      return reply(401, { error: 'This code is invalid or expired. Request a new code from My Team.' });
    }
    return reply(200, { ok: true }, {
      'Set-Cookie': await createTeamSession(services.store, req, email, team.teamId, body.remember === true),
    });
  } catch {
    return reply(503, { error: 'Team sign-in is temporarily unavailable. Please try again shortly.' });
  }
}

export function POST(req: Request) {
  return handleTeamAuth(req, process.env, fetch);
}
