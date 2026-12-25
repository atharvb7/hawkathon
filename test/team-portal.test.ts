import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Webhook } from 'standardwebhooks';
import { handleTeamAuth } from '../api/team-auth.ts';
import { handleTeam } from '../api/team.ts';
import { handleTeamEmail } from '../api/send-team-code.ts';
import { handleShortlist } from '../api/shortlist.ts';
import { handleExport } from '../api/export.ts';
import { cardHawk } from '../src/scripts/card.ts';

const origin = 'https://hawkathon.example';
const leaderEmail = 'leader@example.com';
const teamId = 'HK2-ABCD23';
const secret = Buffer.alloc(32, 42).toString('base64');
const env = {
  TEAM_PORTAL_ORIGIN: origin, SUPABASE_URL: 'https://project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test',
  KV_REST_API_URL: 'https://redis.example', KV_REST_API_TOKEN: 'test',
  SUPABASE_SEND_EMAIL_HOOK_SECRET: `v1,whsec_${secret}`,
  BREVO_API_KEY: 'test', RESEND_API_KEY: 'test', OTP_FROM_EMAIL: 'codes@example.com',
  ROUND_1_OPENS_AT: '2027-01-22T10:00:00+05:30', ROUND_1_CLOSES_AT: '2027-01-25T18:00:00+05:30',
  ADMIN_PASSWORD: 'test-organiser-password',
};

function world({ brevoUsed = 0, brevoStatus = 201, otpStatus = 200 } = {}) {
  const sent: string[] = [];
  const values = new Map<string, unknown>([
    [`hk3:leader:${leaderEmail}`, teamId],
    [`hk3:team:${teamId}`, JSON.stringify({
      teamId, teamName: 'Night Owls', leaderEmail, category: 'Safe Bharat', teamSize: '3', round1: 'Online',
    })],
  ]);
  const usage = { brevo: brevoUsed, resend: 0 };
  const redis = ([op, key, value, ...rest]: string[]) => {
    if (op === 'GET') return { result: values.get(key) ?? null };
    if (op === 'MGET') return { result: [key, value, ...rest].filter(Boolean).map((item) => values.get(item) ?? null) };
    if (op === 'LRANGE') return { result: [teamId] };
    if (op === 'DEL') return { result: Number(values.delete(key)) };
    if (op === 'SET') {
      if (rest.includes('NX') && values.has(key)) return { result: null };
      values.set(key, value);
      return { result: 'OK' };
    }
    if (op === 'EVAL') {
      const provider = rest[0].endsWith('brevo') ? 'brevo' : 'resend';
      const limit = Number(rest[2]);
      if (usage[provider] >= limit) return { result: 0 };
      usage[provider]++;
      return { result: 1 };
    }
    if (op === 'INCR') {
      const count = Number(values.get(key) ?? 0) + 1;
      values.set(key, count);
      return { result: count };
    }
    if (op === 'EXPIRE') return { result: 1 };
    throw new Error(`Unrecognised Redis operation: ${op}`);
  };
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'redis.example') {
      const payload = JSON.parse(String(init?.body));
      return Response.json(url.pathname === '/multi-exec' ? payload.map(redis) : redis(payload));
    }
    if (url.hostname === 'project.supabase.co') {
      const user = { id: 'leader', email: leaderEmail, email_confirmed_at: '2026-12-25T00:00:00Z' };
      if (url.pathname.endsWith('/otp')) {
        sent.push('supabase');
        return Response.json(otpStatus === 200 ? {} : { error_code: 'unexpected_failure' }, { status: otpStatus });
      }
      if (url.pathname.endsWith('/verify')) {
        return Response.json({ access_token: 'valid-token', refresh_token: 'refresh-token', expires_in: 3600, token_type: 'bearer', user });
      }
      if (url.pathname.endsWith('/user')) {
        const token = new Headers(init?.headers).get('authorization');
        return token === 'Bearer valid-token' ? Response.json(user) : Response.json({ msg: 'Invalid token' }, { status: 401 });
      }
    }
    if (url.hostname === 'api.brevo.com' || url.hostname === 'api.resend.com') {
      const provider = url.hostname === 'api.brevo.com' ? 'brevo' : 'resend';
      sent.push(provider);
      return Response.json({}, { status: provider === 'brevo' ? brevoStatus : 200 });
    }
    throw new Error(`Unexpected request to ${url.origin}`);
  };
  return { fetcher, sent };
}

function post(path: string, payload: object, cookie = '', requestOrigin = origin) {
  return new Request(origin + path, {
    method: 'POST', headers: { origin: requestOrigin, cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
}

test('registered leaders get a secure session, while unknown emails use the same request response', async () => {
  const w = world();
  for (const email of ['unknown@example.com', leaderEmail]) {
    const output = await handleTeamAuth(post('/api/team-auth', { action: 'request', email, captchaToken: 'test' }), env, w.fetcher);
    assert.deepEqual(await output.json(), { ok: true });
  }
  assert.deepEqual(w.sent, ['supabase']);
  const response = await handleTeamAuth(post('/api/team-auth', { action: 'verify', email: leaderEmail, code: '01234567', remember: true }), env, w.fetcher);
  assert.equal(response.status, 200);
  const session = response.headers.get('set-cookie') ?? '';
  assert.match(session, /__Host-hawkathon-team=h1_[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=1814400/);
  const cookie = session.split(';')[0];
  const summary = () => handleTeam(new Request(origin + '/api/team?summary=1', { headers: { cookie } }), env, w.fetcher);
  const current = await (await summary()).json();
  assert.deepEqual(Object.keys(current.team).sort(), ['id', 'name', 'theme']);
  assert.equal(current.team.id, teamId);
  assert.equal(current.submitted, false);
  await handleTeamAuth(post('/api/team-auth', { action: 'signout' }, cookie), env, w.fetcher);
  assert.equal((await summary()).status, 401);
});

test('retrying a failed OTP request reports the cooldown without claiming another send', async () => {
  const w = world({ otpStatus: 503 });
  const requestCode = (email: string) => handleTeamAuth(
    post('/api/team-auth', { action: 'request', email, captchaToken: 'test' }), env, w.fetcher,
  );

  assert.equal((await requestCode(leaderEmail)).status, 503);
  assert.equal((await requestCode('unknown@example.com')).status, 200);
  for (const email of [leaderEmail, 'unknown@example.com']) {
    const retry = await requestCode(email);
    assert.equal(retry.status, 429);
    assert.equal(retry.headers.get('Retry-After'), '60');
    assert.match((await retry.json()).error, /Wait one minute/);
  }
  assert.deepEqual(w.sent, ['supabase']);
});

test('Round 1 enforces authentication and the deadline, and keeps one saved submission per team', async () => {
  const w = world();
  const cookie = '__Host-hawkathon-team=valid-token';
  const payload = {
    problem: 'Make services easier to reach.', solution: 'Build an accessible tool.', deck: 'https://example.com/deck.pdf',
    repository: 'https://github.com/team/repo', video: 'https://example.com/demo', live: '',
  };
  const time = (date: string) => () => Date.parse(date);
  const open = time(env.ROUND_1_OPENS_AT);
  assert.equal((await handleTeam(post('/api/team', payload), env, w.fetcher, open)).status, 401);
  assert.equal((await handleTeam(post('/api/team', payload, cookie, 'https://other.example'), env, w.fetcher, open)).status, 403);
  assert.equal((await handleTeam(post('/api/team', payload, cookie), env, w.fetcher, time(env.ROUND_1_CLOSES_AT))).status, 403);
  assert.equal((await handleTeam(post('/api/team', { ...payload, video: '' }, cookie), env, w.fetcher, open)).status, 400);
  assert.equal((await handleTeam(post('/api/team', { ...payload, teamId: 'HK2-OTHER2' }, cookie), env, w.fetcher, open)).status, 200);
  const response = await handleTeam(new Request(origin + '/api/team', { headers: { cookie } }), env, w.fetcher, open);
  const result = await response.json();
  assert.equal(result.team.id, teamId);
  assert.equal(result.submission.repository, payload.repository);
  assert.equal(result.submission.live, '');
  assert.equal('leaderEmail' in result.team, false);
});

test('organisers can export submissions and publish only valid finalists after Round 1 closes', async () => {
  const w = world();
  const open = () => Date.parse(env.ROUND_1_OPENS_AT);
  const closed = () => Date.parse(env.ROUND_1_CLOSES_AT);
  const cookie = '__Host-hawkathon-team=valid-token';
  const authorization = 'Basic ' + btoa('organiser:' + env.ADMIN_PASSWORD);
  const saveMeals = (veg: number, jain: number) => handleTeam(
    post('/api/team', { action: 'finale-meals', veg, jain }, cookie), env, w.fetcher, closed,
  );
  const publish = (teamIds: string[], authenticated = true) => new Request(origin + '/api/shortlist', {
    method: 'POST', body: JSON.stringify({ teamIds }),
    headers: { origin, 'Content-Type': 'application/json', ...(authenticated ? { authorization } : {}) },
  });
  assert.equal((await handleShortlist(publish([teamId], false), env, w.fetcher, closed)).status, 401);
  assert.equal((await handleShortlist(publish([teamId]), env, w.fetcher, open)).status, 409);
  assert.equal((await handleShortlist(publish([teamId]), env, w.fetcher, closed)).status, 400);
  assert.equal((await saveMeals(2, 1)).status, 403);
  const submission = {
    problem: '=1+1', solution: 'Solution', repository: 'https://github.com/team/demo',
    deck: 'https://example.com/deck', video: 'https://example.com/demo', live: '',
  };
  assert.equal((await handleTeam(post('/api/team', submission, cookie), env, w.fetcher, open)).status, 200);
  const csv = await handleExport(new Request(origin + '/api/export?round=1', { headers: { authorization } }), env, w.fetcher);
  assert.match(await csv.text(), /"'=1\+1"/);
  const publication = await handleShortlist(publish([teamId]), env, w.fetcher, closed);
  assert.equal(publication.status, 200, await publication.text());
  const result = await handleShortlist(new Request(origin + '/api/shortlist'), env, w.fetcher, closed);
  assert.deepEqual((await result.json()).shortlist.teams, [{ id: teamId, name: 'Night Owls', theme: 'Safe Bharat' }]);
  const summary = await handleTeam(new Request(origin + '/api/team?summary=1', { headers: { cookie } }), env, w.fetcher, closed);
  assert.equal((await summary.json()).result, 'qualified');
  assert.equal((await saveMeals(3, 1)).status, 400);
  assert.equal((await saveMeals(2, 1)).status, 200);
  const dashboard = await handleTeam(new Request(origin + '/api/team', { headers: { cookie } }), env, w.fetcher, closed);
  assert.deepEqual((await dashboard.json()).meals, { veg: 2, jain: 1 });
  const mealsCsv = await handleExport(new Request(origin + '/api/export?round=2', { headers: { authorization } }), env, w.fetcher);
  assert.match(await mealsCsv.text(), /"Night Owls","Safe Bharat","2","1"/);
});

test('team cards assign a stable pose and spread teams across the supplied hawks', () => {
  assert.equal(cardHawk(teamId), cardHawk(teamId));
  assert.equal(new Set(Array.from({ length: 30 }, (_, index) => cardHawk(`HK2-${index}`))).size, 3);
});

function mailEvent(id: string, signed = true, code = '123456') {
  const date = new Date();
  const body = JSON.stringify({
    user: { email: leaderEmail },
    email_data: { token: code, email_action_type: 'magiclink' },
  });
  return new Request(origin + '/api/send-team-code', {
    method: 'POST', body, headers: {
      'webhook-id': id,
      'webhook-timestamp': String(Math.floor(date.getTime() / 1000)),
      'webhook-signature': signed ? new Webhook(secret).sign(id, date, body) : 'invalid',
    },
  });
}

test('only signed webhooks send mail, with Resend taking over when Brevo reaches its reserved budget', async () => {
  const normal = world();
  assert.equal((await handleTeamEmail(mailEvent('msg_x', false), env, normal.fetcher)).status, 401);
  assert.equal((await handleTeamEmail(mailEvent('msg_x'), env, normal.fetcher)).status, 200);
  assert.equal((await handleTeamEmail(mailEvent('msg_x'), env, normal.fetcher)).status, 200);
  assert.deepEqual(normal.sent, ['brevo']);

  const full = world({ brevoUsed: 280 });
  assert.equal((await handleTeamEmail(mailEvent('msg_y'), env, full.fetcher)).status, 200);
  assert.deepEqual(full.sent, ['resend']);

  const limited = world({ brevoStatus: 429 });
  assert.equal((await handleTeamEmail(mailEvent('msg_z'), env, limited.fetcher)).status, 200);
  assert.deepEqual(limited.sent, ['brevo', 'resend']);
});

test('Resend handles a definite Brevo rejection but avoids a duplicate send after a server error', async () => {
  const rejected = world({ brevoStatus: 403 });
  assert.equal((await handleTeamEmail(mailEvent('msg_rejected'), env, rejected.fetcher)).status, 200);
  assert.deepEqual(rejected.sent, ['brevo', 'resend']);

  const ambiguous = world({ brevoStatus: 500 });
  assert.equal((await handleTeamEmail(mailEvent('msg_ambiguous'), env, ambiguous.fetcher)).status, 503);
  assert.deepEqual(ambiguous.sent, ['brevo']);
});

test('the email hook accepts an eight-digit code and rejects malformed codes', async () => {
  const w = world();
  assert.equal((await handleTeamEmail(mailEvent('msg_long', true, '01234567'), env, w.fetcher)).status, 200);
  assert.equal((await handleTeamEmail(mailEvent('msg_bad', true, '12345x'), env, w.fetcher)).status, 400);
  assert.deepEqual(w.sent, ['brevo']);
});
