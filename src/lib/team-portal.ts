import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { clean, safeCell } from './registration.js';
import { Store } from './store.js';

type Env = Record<string, string | undefined>;
const SESSION = '__Host-hawkathon-team';
export const EMAIL_OTP_PATTERN = /^[0-9]{6,10}$/;
const sessionKey = (token: string) => `hk3:portal:session:${createHash('sha256').update(token).digest('hex')}`;

export function reply(status: number, body: object, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } });
}

export function portalServices(env: Env, fetcher: typeof fetch) {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TEAM_PORTAL_ORIGIN } = env;
  const store = Store.from(env, fetcher);
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !TEAM_PORTAL_ORIGIN || !store) return null;
  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: fetcher },
  });
  return { store, supabase, origin: TEAM_PORTAL_ORIGIN };
}

export function readEmail(value: unknown) {
  const email = clean(value).toLowerCase();
  return email.length <= 120 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) ? email : '';
}

export async function registeredTeam(store: Store, email: string) {
  const team = email && await store.findTeamForLeader(email);
  return team && team.leaderEmail === safeCell(email) ? team : null;
}

export function sessionCookie(accessToken = '', lifetime = 0) {
  return `${SESSION}=${encodeURIComponent(accessToken)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${lifetime}`;
}

function readSessionCookie(req: Request) {
  return req.headers.get('cookie')?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(SESSION + '='))?.slice(SESSION.length + 1) ?? '';
}

export async function createTeamSession(store: Store, req: Request, email: string, teamId: string, remember: boolean) {
  const lifetime = remember ? 21 * 24 * 60 * 60 : 3600;
  const token = `h1_${randomBytes(32).toString('base64url')}`;
  await revokeTeamSession(store, req);
  await store.cmd(['SET', sessionKey(token), JSON.stringify({ email, teamId }), 'EX', lifetime]);
  return sessionCookie(token, lifetime);
}

export async function revokeTeamSession(store: Store, req: Request) {
  const token = readSessionCookie(req);
  if (/^h1_[A-Za-z0-9_-]{43}$/.test(token)) await store.cmd(['DEL', sessionKey(token)]);
}

export async function signedInTeam(req: Request, services: NonNullable<ReturnType<typeof portalServices>>) {
  const raw = readSessionCookie(req);
  if (/^h1_[A-Za-z0-9_-]{43}$/.test(raw)) {
    const value = await services.store.cmd(['GET', sessionKey(raw)]);
    if (typeof value !== 'string') return null;
    const { email, teamId } = JSON.parse(value) as { email: string; teamId: string };
    const team = await registeredTeam(services.store, email);
    return team?.teamId === teamId ? team : null;
  }
  // Allow existing Supabase-backed sessions to expire on their original schedule.
  if (!/^[A-Za-z0-9_.-]+$/.test(raw)) return null;
  const { data, error } = await services.supabase.auth.getUser(raw);
  if (error || !data.user?.email_confirmed_at) return null;
  return registeredTeam(services.store, readEmail(data.user.email));
}

export function roundOneWindow(env: Env, now = Date.now()) {
  const readDate = (value = '') => /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
  const opens = readDate(env.ROUND_1_OPENS_AT);
  const closes = readDate(env.ROUND_1_CLOSES_AT);
  if (!Number.isFinite(opens) || !Number.isFinite(closes) || opens >= closes) {
    return { state: 'scheduled', opensAt: null, closesAt: null } as const;
  }
  return {
    state: now < opens ? 'scheduled' : now < closes ? 'open' : 'closed',
    opensAt: new Date(opens).toISOString(),
    closesAt: new Date(closes).toISOString(),
  } as const;
}

export async function readPortalJson(req: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  if (req.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') return null;
  const stream = req.body?.getReader();
  if (!stream) return null;
  let size = 0;
  const decoder = new TextDecoder();
  let text = '';
  try {
    for (;;) {
      const chunk = await stream.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) { await stream.cancel(); return null; }
      text += decoder.decode(chunk.value, { stream: true });
    }
    const body: unknown = JSON.parse(text + decoder.decode());
    return typeof body === 'object' && body !== null && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}
