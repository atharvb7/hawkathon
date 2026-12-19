// POST /api/register — the only way a registration reaches the Excel sheet.
// Runs on Vercel as a server function. The Power Automate link (REGISTER_FLOW_URL) is a server
// secret, so it never appears in the page and nobody can write to the sheet directly.
//
// Environment variables (Vercel > Settings > Environment Variables, Production only):
//   REGISTER_FLOW_URL      the Power Automate "When an HTTP request is received" link (secret)
//   TURNSTILE_SECRET_KEY   Cloudflare Turnstile secret key (secret); required in production
//   PUBLIC_TURNSTILE_SITE_KEY  Cloudflare Turnstile site key (public; used by the page)
//   ALLOWED_ORIGINS        optional, comma-separated extra origins allowed to call this
//
// Never logs personal data: only status codes and short reasons.

import { validate, type Problem } from '../src/lib/registration.ts';

const MAX_BODY = 16 * 1024; // a full team is ~2 KB
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5; // per IP, per server instance
const SAME_LEADER_MS = 10 * 60 * 1000;

type Env = Record<string, string | undefined>;
export type Deps = {
  env: Env;
  now: () => Date;
  fetch: typeof fetch;
  hits: Map<string, number[]>;
  leaders: Map<string, number>;
};

const defaultDeps: Deps = {
  env: process.env as Env,
  now: () => new Date(),
  fetch: (...a) => fetch(...a),
  hits: new Map(),
  leaders: new Map(),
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

/** Best-effort limit per server instance. Turnstile is the real bot protection. */
function tooMany(deps: Deps, ip: string, now: number): boolean {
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
  if (tooMany(deps, ip, now.getTime())) return json(429, { ok: false, error: 'Too many attempts from this network. Please wait a few minutes and try again.' });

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

  // Same team leader again within a few minutes (double submit or resubmission): refuse.
  const t = now.getTime();
  for (const [k, v] of deps.leaders) if (t - v > SAME_LEADER_MS) deps.leaders.delete(k);
  if (deps.leaders.has(result.leaderEmail)) return json(409, { ok: false, error: 'This team leader registered a team a few minutes ago. If something was wrong, email aipulse@universalai.in instead of registering again.' });

  const flow = deps.env.REGISTER_FLOW_URL;
  if (!flow) {
    console.error('[register] REGISTER_FLOW_URL is not set');
    return json(503, { ok: false, error: "Registrations aren't connected yet. Please try again later." });
  }
  try {
    const res = await deps.fetch(flow, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(result.row),
      signal: AbortSignal.timeout(15000),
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
  return json(200, { ok: true, teamId: result.teamId, submittedAt: result.submittedAt });
}

export function POST(request: Request): Promise<Response> {
  return handle(request);
}
