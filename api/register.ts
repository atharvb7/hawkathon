// POST /api/register — the only way a registration reaches the Excel sheet.
// Runs on Vercel as a server function. The Power Automate link (REGISTER_FLOW_URL) is a server
// secret, so it never appears in the page and nobody can write to the sheet directly.
//
// With the safety store configured (Upstash), a registration is:
//   checked -> saved to the store -> team told "registered" -> copied to Excel in the background,
//   one row at a time, retried until Power Automate accepts it.
// Without it, the row goes straight to Power Automate and the team is told only after it's saved.
//
// Environment variables (Vercel > Settings > Environment Variables):
//   REGISTER_FLOW_URL          the Power Automate HTTP link (secret, Production only)
//   TURNSTILE_SECRET_KEY       Cloudflare Turnstile secret key (secret); required in production
//   PUBLIC_TURNSTILE_SITE_KEY  Cloudflare Turnstile site key (public; used by the page)
//   KV_REST_API_URL / KV_REST_API_TOKEN  the safety store (added by the Upstash integration)
//   ALLOWED_ORIGINS            optional, comma-separated extra origins allowed to call this
//
// Never logs personal data: only status codes and short reasons.

import { waitUntil } from '@vercel/functions';
import { validate, type Problem } from '../src/lib/registration.js';
import { Store, continueCopying } from '../src/lib/store.js';

const MAX_BODY = 16 * 1024; // a full team is ~2 KB
const WINDOW_MS = 10 * 60 * 1000;
// Per network address. Generous on purpose: a whole campus Wi-Fi, or a mobile network like Jio,
// can share one address. Bots are stopped by Turnstile, not by this.
export const MAX_PER_WINDOW = 60;
const SAME_LEADER_MS = 10 * 60 * 1000;
const DELIVER_BUDGET_MS = 45_000;
const NAME_TAKEN = 'Another team has already registered with this team name. Please choose a different team name.';

type Env = Record<string, string | undefined>;
export type Deps = {
  env: Env;
  now: () => Date;
  fetch: typeof fetch;
  hits: Map<string, number[]>;
  leaders: Map<string, number>;
  /** Team names taken, when there is no safety store (per server only). */
  names?: Map<string, string>;
  /** Keeps background work (copying to Excel) running after the response is sent. */
  later: (p: Promise<unknown>) => void;
};

const defaultDeps: Deps = {
  env: process.env as Env,
  now: () => new Date(),
  fetch: (input, init) => fetch(input, init),
  hits: new Map(),
  leaders: new Map(),
  names: new Map(),
  later: (p) => waitUntil(p),
};

function json(status: number, body: object): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
const fail = (p: Problem) => json(p.status, { ok: false, error: p.error, field: p.field });

function clientIp(req: Request): string {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
}

/** Per-instance fallback when the store isn't set up (or doesn't answer). */
function tooManyLocal(deps: Deps, ip: string, now: number): boolean {
  const list = (deps.hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  deps.hits.set(ip, list);
  if (deps.hits.size > 5000) for (const [k, v] of deps.hits) if (v.every((t) => now - t >= WINDOW_MS)) deps.hits.delete(k);
  return list.length > MAX_PER_WINDOW;
}

function originAllowed(req: Request, env: Env): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true; // non-browser clients send none; Turnstile still applies to them
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const allowed = new Set((env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  if (host) { allowed.add(`https://${host}`); allowed.add(`http://${host}`); }
  return allowed.has(origin);
}

async function humanCheck(token: unknown, ip: string, deps: Deps): Promise<Problem | null> {
  const secret = deps.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (deps.env.VERCEL_ENV === 'production') {
      console.error('[register] TURNSTILE_SECRET_KEY is not set in production; refusing registrations');
      return { status: 503, error: "Registration isn't fully set up yet. Please try again a little later." };
    }
    return null; // local and preview builds can run without it
  }
  if (typeof token !== 'string' || !token || token.length > 4096) return { status: 403, error: "We couldn't confirm you're a person. Refresh the page and try again." };
  try {
    const res = await deps.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000),
    });
    const out = (await res.json()) as { success?: boolean };
    if (out.success === true) return null;
  } catch (err) {
    console.error('[register] turnstile check failed:', (err as Error).name);
    return { status: 503, error: "We couldn't check the form right now. Please try again in a minute." };
  }
  return { status: 403, error: "We couldn't confirm you're a person. Refresh the page and try again." };
}

export async function handle(req: Request, deps: Deps = defaultDeps): Promise<Response> {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'Use POST.' });
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return json(415, { ok: false, error: 'Send JSON.' });
  if (!originAllowed(req, deps.env)) return json(403, { ok: false, error: 'Registrations are only accepted from the Hawkathon website.' });

  const now = deps.now();
  const ip = clientIp(req);
  const store = Store.from(deps.env, deps.fetch);
  let count: number;
  try { count = store ? await store.hit(ip, now.getTime()) : 0; } catch { count = 0; }
  const limited = store && count ? count > MAX_PER_WINDOW : tooManyLocal(deps, ip, now.getTime());
  if (limited) return json(429, { ok: false, error: 'Too many registrations from this network right now. Please wait a few minutes and try again.' });

  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY) return json(413, { ok: false, error: 'That registration is too large.' });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(413, { ok: false, error: 'That registration is too large.' });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json(400, { ok: false, error: 'The registration was empty or malformed.' }); }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return json(400, { ok: false, error: 'The registration was empty or malformed.' });

  const human = await humanCheck((body as { turnstileToken?: unknown })?.turnstileToken, ip, deps);
  if (human) return fail(human);

  const result = validate(body, now);
  if ('status' in result) return fail(result);

  const flow = deps.env.REGISTER_FLOW_URL;

  // Safety store path: save first, answer, then copy to Excel in the background.
  if (store) {
    let claimed: boolean;
    // Make sure the names of teams registered before name checking existed are reserved too
    // (a couple of cheap commands once everything is indexed).
    await store.backfillTeamNames().catch(() => 0);
    try {
      claimed = await store.claimLeader(result.leaderEmail, result.teamId);
    } catch (err) {
      console.error('[register] store unavailable:', (err as Error).message);
      return json(503, { ok: false, error: "We couldn't save your registration just now. Please press Register again." });
    }
    if (!claimed) return json(409, { ok: false, error: 'A team led by this email is already registered. To change anything, email aipulse@universalai.in instead of registering again.' });
    const undo = async () => {
      await store.releaseLeader(result.leaderEmail).catch(() => {});
      await store.releaseTeamName(result.teamKey, result.teamId).catch(() => {});
    };
    try {
      if (!(await store.claimTeamName(result.teamKey, result.teamId))) {
        await store.releaseLeader(result.leaderEmail).catch(() => {});
        return json(409, { ok: false, field: 'teamName', error: NAME_TAKEN });
      }
      await store.save(result.teamId, result.row);
    } catch (err) {
      console.error('[register] save failed:', (err as Error).message);
      await undo();
      return json(503, { ok: false, error: "We couldn't save your registration just now. Please press Register again." });
    }
    if (flow) {
      deps.later(store.deliver(flow, DELIVER_BUDGET_MS, deps.fetch).then(
        async (r) => {
          if (r.error) console.error('[register] excel copy paused:', r.error, 'waiting:', r.waiting);
          else if (r.waiting > 0 && r.delivered > 0) await continueCopying(deps.env, deps.fetch);
        },
        (err) => console.error('[register] excel copy failed:', (err as Error).message),
      ));
    } else {
      console.error('[register] REGISTER_FLOW_URL is not set; registration kept in the store, waiting for Excel');
    }
    return json(200, { ok: true, teamId: result.teamId, submittedAt: result.submittedAt });
  }

  // Direct path (no store): the team is told "registered" only after Excel has the row.
  // Same team leader again within a few minutes (double submit or resubmission): refuse.
  const t = now.getTime();
  for (const [k, v] of deps.leaders) if (t - v > SAME_LEADER_MS) deps.leaders.delete(k);
  if (deps.leaders.has(result.leaderEmail)) return json(409, { ok: false, error: 'This team leader registered a team a few minutes ago. If something was wrong, email aipulse@universalai.in instead of registering again.' });
  deps.names ??= new Map();
  if (deps.names.has(result.teamKey)) return json(409, { ok: false, field: 'teamName', error: NAME_TAKEN });

  if (!flow) {
    console.error('[register] REGISTER_FLOW_URL is not set');
    return json(503, { ok: false, error: "Registrations aren't connected yet. Please try again later." });
  }
  try {
    const res = await deps.fetch(flow, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(result.row),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) {
      console.error('[register] flow answered', res.status);
      return json(502, { ok: false, error: "We couldn't save your registration just now. Please press Register again." });
    }
  } catch (err) {
    console.error('[register] flow unreachable:', (err as Error).name);
    return json(502, { ok: false, error: "We couldn't save your registration just now. Please press Register again." });
  }

  deps.leaders.set(result.leaderEmail, t);
  deps.names.set(result.teamKey, result.teamId);
  return json(200, { ok: true, teamId: result.teamId, submittedAt: result.submittedAt });
}

export function POST(request: Request): Promise<Response> {
  return handle(request);
}

/** Opening the address in a browser just explains how it's used. */
export function GET(request: Request): Promise<Response> {
  return handle(request);
}
