// Stand-ins for the outside services, shared by the tests and the load test:
//  - FakeRedis: an in-memory Upstash that speaks the same REST protocol (with optional network delay)
//  - FakeFlow: a Power Automate flow under pressure: slow, runs 5 at a time with 10 waiting (more is
//    refused with 429, like the real thing), and fails a share of requests at random
//  - world(): the server's dependencies wired to the two fakes, plus the helpers the tests use
import type { Deps } from '../api/register.ts';

export const OPEN = new Date('2026-12-26T10:00:00+05:30');
export const REDIS = 'https://fake-redis.example';
export const FLOW = 'https://flow.example/trigger';
export const ADMIN = 'correct-horse-battery-staple-42';

/** In-memory Redis speaking Upstash's REST protocol (only the commands the store uses). */
export class FakeRedis {
  kv = new Map<string, string>();
  lists = new Map<string, string[]>();
  sets = new Map<string, Set<string>>();
  down = false;
  failOn = '';
  ms = 1; // network delay per call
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
    await new Promise((r) => setTimeout(r, this.ms));
    if (this.down) return new Response('down', { status: 503 });
    if (path === '/pipeline' || path === '/multi-exec') return Response.json((body as (string | number)[][]).map((c) => ({ result: this.run(c) })));
    return Response.json({ result: this.run(body as (string | number)[]) });
  }
}

/** Power Automate under pressure. Records every row that reaches "Excel". */
export class FakeFlow {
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

export function world(opts: { store?: boolean; failRate?: number; redisMs?: number; flowMs?: number } = {}) {
  const redis = new FakeRedis();
  if (opts.redisMs !== undefined) redis.ms = opts.redisMs;
  const flow = new FakeFlow(opts.failRate ?? 0.25, opts.flowMs ?? 300);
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
export function team(i: number) {
  const p = (k: number) => ({ name: `Student ${i}-${k}`, email: `s${i}x${k}@example.com`, phone: `9${String(100000000 + i * 10 + k).padStart(9, '0')}`, course: 'BTech', year: '2nd year', diet: 'Veg' });
  return { turnstileToken: 'ok', team: { name: `Team ${i}`, size: '3', category: 'Inclusive Bharat', fromUai: 'Yes', university: 'Universal AI University', city: 'Karjat', food: 'Yes' }, people: [p(1), p(2), p(3)], consent: { shareDetails: true } };
}
export function post(body: unknown, ip = `10.0.${n % 250}.${(n++ % 250) + 1}`) {
  return new Request('https://hawkathon.example/api/register', { method: 'POST', headers: { 'content-type': 'application/json', host: 'hawkathon.example', origin: 'https://hawkathon.example', 'x-forwarded-for': ip }, body: JSON.stringify(body) });
}
export const basic = (pw: string) => ({ authorization: 'Basic ' + btoa('organiser:' + pw) });
