// Password check for organiser-only endpoints (/api/export, /api/deliver).
// Browsers show a username/password prompt (HTTP Basic auth); any username works, the password
// is ADMIN_PASSWORD. Vercel's daily cron job authenticates with CRON_SECRET instead.
import { createHash, timingSafeEqual } from 'node:crypto';

type Env = Record<string, string | undefined>;

const same = (a: string, b: string) => {
  const x = createHash('sha256').update(a).digest();
  const y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y);
};

export type AdminCheck = { ok: true } | { ok: false; response: Response };

export function checkAdmin(req: Request, env: Env, allowCron = false): AdminCheck {
  const auth = req.headers.get('authorization') ?? '';
  if (allowCron && env.CRON_SECRET && auth.startsWith('Bearer ') && same(auth.slice(7), env.CRON_SECRET)) return { ok: true };

  const password = env.ADMIN_PASSWORD ?? '';
  if (password.length < 16) {
    return { ok: false, response: new Response('Organiser access is not set up (ADMIN_PASSWORD must be at least 16 characters).', { status: 503, headers: { 'cache-control': 'no-store' } }) };
  }
  if (auth.startsWith('Basic ')) {
    let given = '';
    try { given = atob(auth.slice(6)).split(':').slice(1).join(':'); } catch {}
    if (given && same(given, password)) return { ok: true };
  }
  return {
    ok: false,
    response: new Response('Organisers only.', {
      status: 401,
      headers: { 'www-authenticate': 'Basic realm="Hawkathon organisers", charset="UTF-8"', 'cache-control': 'no-store' },
    }),
  };
}
