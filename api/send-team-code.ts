import { Webhook } from 'standardwebhooks';
import { Store } from '../src/lib/store.js';
import { EMAIL_OTP_PATTERN, readEmail, registeredTeam, reply } from '../src/lib/team-portal.js';

type Env = Record<string, string | undefined>;
type Provider = 'brevo' | 'resend';
const DAILY_BUDGET = { brevo: 280, resend: 100 };
const DEFINITE_REJECTIONS = new Set([400, 401, 402, 403, 422, 429]);

// Reserve one slot in a rolling 24-hour window. This is shared by all Vercel instances.
const RESERVE = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1] - 86400000)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then return 0 end
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[3])
redis.call('EXPIRE', KEYS[1], 86401)
return 1
`;

const hookError = (status: number, message: string) => reply(status, { error: { http_code: status, message } });

async function send(provider: Provider, env: Env, fetcher: typeof fetch, email: string, code: string, id: string) {
  const subject = 'Your Hawkathon sign-in code';
  const text = `Your Hawkathon sign-in code is ${code}. It expires in 10 minutes. If you didn’t request it, ignore this email.`;
  const headers = { 'Content-Type': 'application/json' };
  if (provider === 'brevo') {
    return fetcher('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { ...headers, 'api-key': env.BREVO_API_KEY! },
      body: JSON.stringify({
        sender: { name: 'Hawkathon', email: env.OTP_FROM_EMAIL },
        to: [{ email }], subject, textContent: text,
      }),
    });
  }
  return fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: { ...headers, Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Idempotency-Key': `hawkathon-otp/${id}` },
    body: JSON.stringify({ from: `Hawkathon <${env.OTP_FROM_EMAIL}>`, to: [email], subject, text }),
  });
}

export async function handleTeamEmail(req: Request, env: Env, fetcher: typeof fetch, now = Date.now) {
  const secret = env.SUPABASE_SEND_EMAIL_HOOK_SECRET?.trim().replace(/^v1,whsec_/, '');
  if (!secret || !env.BREVO_API_KEY || !env.RESEND_API_KEY || !readEmail(env.OTP_FROM_EMAIL)) {
    return hookError(503, 'Team email delivery is not configured.');
  }
  const id = req.headers.get('webhook-id') ?? '';
  const raw = await req.text();
  if (!/^[\w-]{1,128}$/.test(id) || raw.length > 32_768) return hookError(400, 'Invalid email event.');

  let event: { user?: { email?: string }; email_data?: { token?: string; email_action_type?: string } };
  try {
    event = new Webhook(secret).verify(raw, Object.fromEntries(req.headers)) as typeof event;
  } catch {
    console.warn('[team-email] Supabase hook signature rejected');
    return hookError(401, 'Email event could not be verified.');
  }
  const email = readEmail(event?.user?.email);
  const code = event?.email_data?.token;
  const action = event?.email_data?.email_action_type;
  const isSignIn = action === 'magiclink' || action === 'signup';
  if (!email || typeof code !== 'string' || !EMAIL_OTP_PATTERN.test(code) || !isSignIn) {
    console.warn('[team-email] Supabase hook payload rejected', {
      hasEmail: Boolean(email), codeLength: typeof code === 'string' ? code.length : null, isSignIn,
    });
    return hookError(400, 'Unsupported email event.');
  }

  const deadline = AbortSignal.timeout(4300);
  const limitedFetch: typeof fetch = (input, init) => fetcher(input, {
    ...init, signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline,
  });
  const store = Store.from(env, limitedFetch);
  if (!store) return hookError(503, 'Team email delivery is not configured.');

  const receipt = `hk3:portal:mail:${id}`;
  try {
    if (!await registeredTeam(store, email)) return hookError(403, 'Team email is unavailable.');
    if (await store.cmd(['SET', receipt, 'sending', 'NX', 'EX', 600]) !== 'OK') {
      return await store.cmd(['GET', receipt]) === 'sent'
        ? reply(200, {})
        : hookError(503, 'Team email delivery is temporarily unavailable.');
    }
    for (const provider of ['brevo', 'resend'] as const) {
      const reserved = await store.cmd(['EVAL', RESERVE, 1, `hk3:portal:mail-budget:${provider}`, now(), DAILY_BUDGET[provider], id]);
      if (reserved !== 1) continue;
      const response = await send(provider, env, limitedFetch, email, code, id);
      if (response.ok) {
        await store.cmd(['SET', receipt, 'sent', 'EX', 600]);
        return reply(200, {});
      }
      const reason = await response.json().catch(() => ({})) as { code?: string };
      console.warn('[team-email] Provider rejected send', { provider, status: response.status });
      // Only try the next provider if this one explicitly refused to send.
      if (!DEFINITE_REJECTIONS.has(response.status) && reason?.code !== 'not_enough_credits') break;
    }
  } catch {
    console.warn('[team-email] Delivery interrupted before confirmation');
  }
  return hookError(503, 'Team email delivery is temporarily unavailable.');
}

export function POST(req: Request) {
  return handleTeamEmail(req, process.env, fetch);
}
