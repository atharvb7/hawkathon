// Safety store and load tests. A fake Upstash (in memory, same REST protocol) and a fake
// Power Automate that behaves like the real one under pressure: slow, at most 5 runs at once plus
// 10 waiting (beyond that it answers 429), and random failures. Run with: npm test (Node 24).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, type Deps } from '../api/register.ts';
import { handleExport } from '../api/export.ts';
import { handleDeliver } from '../api/deliver.ts';
import { Store } from '../src/lib/store.ts';

const OPEN = new Date('2026-12-25T10:00:00+05:30');
const REDIS = 'https://fake-redis.example';
const FLOW = 'https://flow.example/trigger';
const ADMIN = 'correct-horse-battery-staple-42';

/** In-memory Redis speaking Upstash's REST protocol (only the commands the store uses). */
class FakeRedis {
  kv = new Map<string, string>();
  lists = new Map<string, string[]>();
  sets = new Map<string, Set<string>>();
  down = false;
  failOn = '';
  run(c: (string | number)[]): unknown {
    const [op, ...a] = c.map(String);
    if (this.failOn && op.toUpperCase() === this.failOn) throw new Error('fake redis: ' + op + ' failed');
    const list = (k: string) => this.lists.get(k) ?? (this.lists.set(k, []), this.lists.get(k)!);
    switch (op.toUpperCase()) {
      case 'SET': { if (a.includes('NX') && this.kv.has(a[0])) return null; this.kv.set(a[0], a[1]); return 'OK'; }
      case 'GET': return this.kv.get(a[0]) ?? null;
      case 'DEL': return this.kv.delete(a[0]) ? 1 : 0;
      case 'MGET': return a.map((k) => this.kv.get(k) ?? null);
      case 'INCR': { const n = Number(this.kv.get(a[0]) ?? 0) + 1; this.kv.set(a[0], String(n)); return n; }
      case 'EXPIRE': return 1;
      case 'RPUSH': return list(a[0]).push(...a.slice(1));
      case 'LINDEX': return list(a[0])[Number(a[1])] ?? null;
      case 'LREM': { const l = list(a[0]); const i = l.indexOf(a[2]); if (i >= 0) { l.splice(i, 1); return 1; } return 0; }
      case 'LLEN': return list(a[0]).length;
      case 'LRANGE': return list(a[0]).slice(Number(a[1]), Number(a[2]) === -1 ? undefined : Number(a[2]) + 1);
      case 'SADD': { const s = this.sets.get(a[0]) ?? new Set(); this.sets.set(a[0], s); s.add(a[1]); return 1; }
      case 'SMEMBERS': return [...(this.sets.get(a[0]) ?? [])];
      default: throw new Error('fake redis: unsupported ' + op);
    }
  }
  async handle(path: string, body: unknown): Promise<Response> {
    await new Promise((r) => setTimeout(r, 1));
    if (this.down) return new Response('down', { status: 503 });
    if (path === '/pipeline' || path === '/multi-exec') return Response.json((body as (string | number)[][]).map((c) => ({ result: this.run(c) })));
    return Response.json({ result: this.run(body as (string | number)[]) });
  }
}

/** Power Automate under pressure. Records every row that reaches "Excel". */
class FakeFlow {
  rows: Record<string, string>[] = [];
  running = 0;
  waiting = 0;
  maxRunning = 0;
  rejected = 0;
  failRate: number;
  ms: number;
  seed: number;
  constructor(failRate = 0.25, ms = 300, seed = 7) { this.failRate = failRate; this.ms = ms; this.seed = seed; }
  private rand() { this.seed = (this.seed * 1103515245 + 12345) % 2 ** 31; return this.seed / 2 ** 31; }
  async handle(body: string): Promise<Response> {
    if (this.running >= 5) {
      if (this.waiting >= 10) { this.rejected++; return new Response('WorkflowMaximumWaitingRunCountExceeded', { status: 429 }); }
      this.waiting++;
      while (this.running >= 5) await new Promise((r) => setTimeout(r, 20));
      this.waiting--;
    }
    this.running++; this.maxRunning = Math.max(this.maxRunning, this.running);
    await new Promise((r) => setTimeout(r, this.ms));
    this.running--;
    if (this.rand() < this.failRate) { this.rejected++; return new Response('Excel busy', { status: 502 }); }
    this.rows.push(JSON.parse(body));
    return Response.json({ ok: true });
  }
}

function world(opts: { store?: boolean; failRate?: number } = {}) {
  const redis = new FakeRedis();
  const flow = new FakeFlow(opts.failRate ?? 0.25);
  const background: Promise<unknown>[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const u = String(url);
    if (u.includes('turnstile')) return Response.json({ success: true });
    if (u.startsWith(REDIS)) return redis.handle(u.slice(REDIS.length), JSON.parse(String(init.body)));
    if (u.startsWith(FLOW)) return flow.handle(String(init.body));
    throw new Error('unexpected fetch ' + u);
  }) as typeof fetch;
  const env: Record<string, string> = { REGISTER_FLOW_URL: FLOW, TURNSTILE_SECRET_KEY: 'ts', VERCEL_ENV: 'production', ADMIN_PASSWORD: ADMIN, CRON_SECRET: 'cron-secret-value' };
  if (opts.store !== false) { env.KV_REST_API_URL = REDIS; env.KV_REST_API_TOKEN = 'token'; }
  const deps: Deps = { env, now: () => OPEN, fetch: f, hits: new Map(), leaders: new Map(), later: (p) => { background.push(p); } };
  return { redis, flow, deps, env, f, background };
}

let n = 0;
function team(i: number) {
  const p = (k: number) => ({ name: `Student ${i}-${k}`, email: `s${i}x${k}@example.com`, phone: `9${String(100000000 + i * 10 + k).padStart(9, '0')}`, course: 'BTech', year: '2nd year', diet: 'Veg' });
  return { turnstileToken: 'ok', team: { name: `Team ${i}`, size: '3', category: 'Inclusive Bharat', fromUai: 'Yes', food: 'Yes' }, people: [p(1), p(2), p(3)], consent: { shareDetails: true, adults: true } };
}
function post(body: unknown, ip = `10.0.${n % 250}.${(n++ % 250) + 1}`) {
  return new Request('https://hawkathon.example/api/register', { method: 'POST', headers: { 'content-type': 'application/json', host: 'hawkathon.example', origin: 'https://hawkathon.example', 'x-forwarded-for': ip }, body: JSON.stringify(body) });
}
const basic = (pw: string) => ({ authorization: 'Basic ' + btoa('organiser:' + pw) });

test('LOAD: 150 teams submit at the same moment, Power Automate is slow and flaky, nothing is lost', async () => {
  const w = world();
  const t0 = Date.now();
  // 50 teams from one campus Wi-Fi address, 100 from elsewhere, all at once.
  const responses = await Promise.all(Array.from({ length: 150 }, (_, i) => handle(post(team(i), i < 50 ? '49.36.1.1' : undefined), w.deps)));
  const answeredIn = Date.now() - t0;
  const codes = responses.map((r) => r.status);
  assert.ok(codes.every((c) => c === 200), `every team told "registered" (got ${[...new Set(codes)]})`);
  const ids = await Promise.all(responses.map(async (r) => (await r.json()).teamId as string));
  assert.equal(new Set(ids).size, 150, 'every team got its own ID');
  assert.ok(answeredIn < 5000, `answered quickly (${answeredIn} ms for all 150)`);

  // Background copying to Excel, then retries (as later registrations and the daily job would do).
  await Promise.all(w.background);
  const s = Store.from(w.env, w.f)!;
  let rounds = 0;
  while ((await s.counts()).waiting > 0 && rounds++ < 100) await s.deliver(FLOW, 45_000);

  assert.equal(w.flow.rows.length, 150, 'all 150 rows reached Excel');
  assert.equal(new Set(w.flow.rows.map((r) => r.teamId)).size, 150, 'no duplicates in Excel');
  assert.deepEqual(w.flow.rows.map((r) => r.teamId), ids, 'rows reached Excel in registration order');
  assert.equal(w.flow.maxRunning, 1, 'Excel only ever got one write at a time');
  console.log(`   150 teams answered in ${answeredIn} ms; Excel copy needed ${rounds} retry rounds after ${w.flow.rejected} failed attempts; 0 lost`);
});

test('LOAD, for comparison: the same burst WITHOUT the safety store shows errors to teams', async () => {
  const w = world({ store: false, failRate: 0 });
  const responses = await Promise.all(Array.from({ length: 60 }, (_, i) => handle(post(team(1000 + i)), w.deps)));
  const failed = responses.filter((r) => r.status !== 200).length;
  assert.ok(failed > 0, 'some teams get "please try again" when Power Automate is overloaded');
  console.log(`   without the store: ${failed} of 60 simultaneous teams were told to try again`);
});

test('Power Automate completely down: teams still register; rows reach Excel once it is back', async () => {
  const w = world({ failRate: 1 });
  const res = await Promise.all(Array.from({ length: 20 }, (_, i) => handle(post(team(2000 + i)), w.deps)));
  assert.ok(res.every((r) => r.status === 200));
  await Promise.all(w.background);
  assert.equal(w.flow.rows.length, 0);
  const s = Store.from(w.env, w.f)!;
  assert.equal((await s.counts()).waiting, 20, 'all 20 kept, waiting');
  w.flow.failRate = 0; // flow fixed
  const out = await (await handleDeliver(new Request('https://h.example/api/deliver', { headers: basic(ADMIN) }), w.env, w.f)).json();
  assert.equal(out.copiedToExcelNow, 20);
  assert.equal(out.stillWaiting, 0);
  assert.equal(w.flow.rows.length, 20);
});

test('the same team leader can only register once (across all servers)', async () => {
  const w = world({ failRate: 0 });
  assert.equal((await handle(post(team(3000)), w.deps)).status, 200);
  const again = await handle(post(team(3000)), w.deps);
  assert.equal(again.status, 409);
});

test('if the store is down, the team is told to try again (never a false "registered")', async () => {
  const w = world();
  w.redis.down = true;
  const r = await handle(post(team(4000)), w.deps);
  assert.equal(r.status, 503);
  assert.equal(w.flow.rows.length, 0);
});

test('organiser backup download: password protected, includes every team and Excel status', async () => {
  const w = world({ failRate: 1 });
  await Promise.all(Array.from({ length: 3 }, (_, i) => handle(post(team(5000 + i)), w.deps)));
  await Promise.all(w.background);
  const url = 'https://h.example/api/export';
  assert.equal((await handleExport(new Request(url), w.env, w.f)).status, 401);
  assert.equal((await handleExport(new Request(url, { headers: basic('wrong-password-123456') }), w.env, w.f)).status, 401);
  const ok = await handleExport(new Request(url, { headers: basic(ADMIN) }), w.env, w.f);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-disposition') ?? '', /attachment; filename="hawkathon-registrations-/);
  const csv = await ok.text();
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 4, 'header + 3 teams');
  assert.ok(lines[0].includes('"inExcel"'));
  assert.ok(lines.slice(1).every((l) => l.endsWith('"waiting"')));
});

test('organiser tools refuse to work with a short or missing password', async () => {
  const w = world();
  w.env.ADMIN_PASSWORD = 'short';
  assert.equal((await handleExport(new Request('https://h.example/api/export', { headers: basic('short') }), w.env, w.f)).status, 503);
});

test('the daily job is accepted with the cron secret only', async () => {
  const w = world({ failRate: 0 });
  const url = 'https://h.example/api/deliver';
  assert.equal((await handleDeliver(new Request(url, { headers: { authorization: 'Bearer cron-secret-value' } }), w.env, w.f)).status, 200);
  assert.equal((await handleDeliver(new Request(url, { headers: { authorization: 'Bearer guess' } }), w.env, w.f)).status, 401);
});

test('a copy run that runs out of time starts the next one by itself', async () => {
  const w = world({ failRate: 0 });
  w.env.VERCEL_PROJECT_PRODUCTION_URL = 'hawkathon.example';
  const kicked: string[] = [];
  const f = (async (url: string, init: RequestInit) => {
    if (String(url) === 'https://hawkathon.example/api/deliver') { kicked.push(new Headers(init.headers).get('authorization') ?? ''); return new Response('{}'); }
    return w.f(url, init);
  }) as typeof fetch;
  const s = Store.from(w.env, f)!;
  for (let i = 0; i < 5; i++) await s.save(`HK2-T${i}`, { teamId: `HK2-T${i}` } as never);
  const later: Promise<unknown>[] = [];
  // 200 ms of time; each row takes 300 ms, so only one gets copied in this run.
  const res = await handleDeliver(new Request('https://h.example/api/deliver', { headers: basic(ADMIN) }), w.env, f, (p) => later.push(p), 200);
  await Promise.all(later);
  const out = await res.json();
  assert.equal(out.copiedToExcelNow, 1);
  assert.equal(out.stillWaiting, 4);
  assert.deepEqual(kicked, ['Bearer cron-secret-value'], 'next run started, authenticated with the cron secret');
});

test('no endless hand-overs while Power Automate is failing', async () => {
  const w = world({ failRate: 1 });
  w.env.VERCEL_PROJECT_PRODUCTION_URL = 'hawkathon.example';
  let kicks = 0;
  const f = (async (url: string, init: RequestInit) => {
    if (String(url).endsWith('/api/deliver')) { kicks++; return new Response('{}'); }
    return w.f(url, init);
  }) as typeof fetch;
  const s = Store.from(w.env, f)!;
  await s.save('HK2-X', { teamId: 'HK2-X' } as never);
  const later: Promise<unknown>[] = [];
  const out = await (await handleDeliver(new Request('https://h.example/api/deliver', { headers: basic(ADMIN) }), w.env, f, (p) => later.push(p))).json();
  await Promise.all(later);
  assert.equal(out.stillWaiting, 1);
  assert.equal(kicks, 0, 'waits for the next registration or the daily job instead');
});

const rename = (t: ReturnType<typeof team>, name: string) => ({ ...t, team: { ...t.team, name } });

test('TEAM NAMES: a name that is already taken is refused (any capitals, spaces or punctuation)', async () => {
  const w = world({ failRate: 0 });
  assert.equal((await handle(post(rename(team(6000), 'Night Owls')), w.deps)).status, 200);
  for (const [i, variant] of ['night owls', 'NIGHT   OWLS', 'Night-Owls!', 'nightowls'].entries()) {
    const res = await handle(post(rename(team(6001 + i), variant)), w.deps);
    const out = await res.json();
    assert.equal(res.status, 409, variant);
    assert.equal(out.field, 'teamName');
    assert.match(out.error, /already registered with this team name/);
  }
  await Promise.all(w.background);
  assert.equal(w.flow.rows.length, 1, 'only the first team went to Excel');
});

test('TEAM NAMES: after a name clash the leader can simply try again with another name', async () => {
  const w = world({ failRate: 0 });
  await handle(post(rename(team(6100), 'Hawks')), w.deps);
  const clash = team(6101);
  assert.equal((await handle(post(rename(clash, 'hawks')), w.deps)).status, 409);
  const retry = await handle(post(rename(clash, 'Hawks United')), w.deps);
  assert.equal(retry.status, 200, 'same leader, new name: accepted (the leader was not locked out)');
});

test('TEAM NAMES: 20 teams grab the same name at the same instant, exactly one gets it', async () => {
  const w = world({ failRate: 0 });
  const res = await Promise.all(Array.from({ length: 20 }, (_, i) => handle(post(rename(team(6200 + i), 'Zero Gravity')), w.deps)));
  const codes = res.map((r) => r.status).sort();
  assert.equal(codes.filter((c) => c === 200).length, 1);
  assert.equal(codes.filter((c) => c === 409).length, 19);
  assert.equal((await Store.from(w.env, w.f)!.counts()).total, 1);
});

test('TEAM NAMES: if saving fails, the name and the leader are given back', async () => {
  const w = world({ failRate: 0 });
  w.redis.failOn = 'RPUSH';
  const t = rename(team(6300), 'Comeback Kids');
  assert.equal((await handle(post(t), w.deps)).status, 503);
  w.redis.failOn = '';
  assert.equal((await handle(post(t), w.deps)).status, 200, 'the same team can register once the store is back');
});

test('TEAM NAMES: teams registered before name checking existed are protected too (backfill)', async () => {
  const w = world({ failRate: 0 });
  const s = Store.from(w.env, w.f)!;
  await s.save('HK2-OLD1', { teamName: 'Early Birds' } as never);
  await s.save('HK2-OLD2', { teamName: 'Late Owls' } as never);
  assert.equal(await s.backfillTeamNames(), 2);
  assert.equal(await s.backfillTeamNames(), 0, 'running again does nothing');
  assert.equal((await handle(post(rename(team(6400), 'early-birds')), w.deps)).status, 409);
  assert.equal((await handle(post(rename(team(6401), 'Brand New')), w.deps)).status, 200);
  // the daily job runs it too
  const out = await (await handleDeliver(new Request('https://h.example/api/deliver', { headers: basic(ADMIN) }), w.env, w.f)).json();
  assert.equal(out.teamNamesIndexed, 0);
});

test('TEAM NAMES: registering itself protects the names of teams saved before the check existed', async () => {
  const w = world({ failRate: 0 });
  const s = Store.from(w.env, w.f)!;
  await s.save('HK2-OLD9', { teamName: 'Day One Squad' } as never); // saved earlier, never indexed
  const res = await handle(post(rename(team(6500), 'day one squad')), w.deps);
  assert.equal(res.status, 409, 'no need to run any other job first');
  assert.equal((await res.json()).field, 'teamName');
});

test("when Power Automate refuses a row, /api/deliver shows its own explanation", async () => {
  const w = world({ failRate: 0 });
  const refuse = (async (url: string, init: RequestInit) => {
    if (String(url).startsWith(FLOW)) {
      return new Response(JSON.stringify({ error: { code: 'TriggerInputSchemaMismatch', message: "The input body for trigger 'manual' of type 'Request' did not match its schema definition. Error details: 'Invalid type. Expected Integer but got String. Path 'teamSize'.'" } }), { status: 400, headers: { 'content-type': 'application/json' } });
    }
    return w.f(url, init);
  }) as typeof fetch;
  await Store.from(w.env, refuse)!.save('HK2-S1', { teamId: 'HK2-S1' } as never);
  const out = await (await handleDeliver(new Request('https://h.example/api/deliver', { headers: basic(ADMIN) }), w.env, refuse)).json();
  assert.equal(out.problem, 'flow answered 400');
  assert.match(out.problemDetail, /TriggerInputSchemaMismatch: .*Path 'teamSize'/);
  assert.equal(out.stillWaiting, 1, 'the team stays safely queued');
});
