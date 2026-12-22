// LOAD TEST: 500 teams register at the same moment, over real HTTP.
//
//   npm run loadtest          (needs `ulimit -n` of at least 4096; the script raises it if it can)
//
// It runs the site's real server code (api/register.ts, the safety store, the rules) behind a real
// HTTP server, and sends the requests from real sockets. Only the outside services are stand-ins:
//   - the database (Upstash) is an in-memory fake with a realistic network delay per call
//   - Power Automate is a fake that is slow, fails a share of requests at random, runs 5 at a time
//     with 10 waiting and answers 429 beyond that, like the real one
// Each scenario checks its own expectations; the script exits with an error if any is not met.
import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { handle } from '../../api/register.ts';
import { handleDeliver } from '../../api/deliver.ts';
import { Store } from '../../src/lib/store.ts';
import { world, team, ADMIN } from '../fakes.ts';

type World = ReturnType<typeof world>;
const N = Number(process.env.TEAMS ?? 500);
const results: { name: string; ok: boolean; lines: string[] }[] = [];

function startServer(w: World): Promise<{ url: string; close: () => void }> {
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const r = await handle(new Request('http://localhost' + req.url, { method: req.method, headers, body: req.method === 'GET' ? undefined : Buffer.concat(chunks) }), w.deps);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(await r.text());
  });
  server.maxConnections = 20000;
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(server.address() as { port: number }).port}/api/register`, close: () => { server.closeAllConnections(); server.close(); } })));
}

type Reply = { status: number; ms: number; error?: string; field?: string; teamId?: string };
async function send(url: string, body: unknown, ip: string): Promise<Reply> {
  const t0 = performance.now();
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://hawkathon.example', 'x-forwarded-host': 'hawkathon.example', 'x-forwarded-for': ip }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
    const j = (await res.json()) as { error?: string; field?: string; teamId?: string };
    return { status: res.status, ms: performance.now() - t0, ...j };
  } catch (e) {
    return { status: 0, ms: performance.now() - t0, error: (e as Error).message };
  }
}
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const tally = (rs: Reply[]) => { const t: Record<string, number> = {}; for (const r of rs) t[r.status] = (t[r.status] ?? 0) + 1; return Object.entries(t).map(([k, v]) => `${v}x HTTP ${k}`).join(', '); };
const timing = (rs: Reply[]) => `answered in p50 ${pct(rs.map((r) => r.ms), 50).toFixed(0)} ms, p95 ${pct(rs.map((r) => r.ms), 95).toFixed(0)} ms, slowest ${Math.max(...rs.map((r) => r.ms)).toFixed(0)} ms`;

/** Lets the background copying finish, then keeps retrying (like the daily job) until nothing waits. */
async function drain(w: World): Promise<number> {
  await Promise.all(w.background);
  let rounds = 0;
  const req = () => new Request('https://h.example/api/deliver', { headers: { authorization: 'Basic ' + btoa('organiser:' + ADMIN) } });
  for (; rounds < 1500; rounds++) {
    const out = (await (await handleDeliver(req(), w.env, w.f, () => {}, 45_000)).json()) as { stillWaiting: number };
    if (out.stillWaiting === 0) break;
  }
  return rounds;
}

async function scenario(name: string, opts: Parameters<typeof world>[0], run: (w: World, url: string, check: (label: string, ok: boolean) => void, say: (s: string) => void) => Promise<void>) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return; // e.g. ONLY="slow day" npm run loadtest
  const w = world(opts);
  const srv = await startServer(w);
  const lines: string[] = [];
  let ok = true;
  const check = (label: string, good: boolean) => { lines.push(`${good ? '  ✔' : '  ✖'} ${label}`); if (!good) ok = false; };
  const say = (s: string) => lines.push('    ' + s);
  const t0 = performance.now();
  try { await run(w, srv.url, check, say); } catch (e) { check('scenario crashed: ' + (e as Error).message, false); }
  srv.close();
  lines.push(`    (scenario took ${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  results.push({ name, ok, lines });
  console.log(`\n${ok ? 'PASS' : 'FAIL'}  ${name}\n${lines.join('\n')}`);
}

/** The delivered rows must be exactly the registered teams: none lost, none doubled, in order, one write at a time. */
async function checkExcel(w: World, expected: string[], check: (l: string, ok: boolean) => void, say: (s: string) => void) {
  const rounds = await drain(w);
  const rows = w.flow.rows.map((r) => r.teamId);
  const registeredOrder = (w.redis.lists.get('hk3:all') ?? []).filter((id) => expected.includes(id));
  check(`all ${expected.length} registered teams reached Excel (found ${rows.length})`, rows.length === expected.length && expected.every((id) => rows.includes(id)));
  check('no team appears twice in Excel', new Set(rows).size === rows.length);
  check('rows reached Excel in the order teams registered', JSON.stringify(rows) === JSON.stringify(registeredOrder));
  check('Excel only ever received one write at a time', w.flow.maxRunning <= 1);
  say(`Excel copy: ${rounds} retry rounds, ${w.flow.rejected} refused or failed attempts, all recovered`);
}

/** Network address for team i when the teams are spread over this many different networks. */
const ips = (networks: number) => (i: number) => `49.${Math.floor((i % networks) / 250)}.${(i % networks) % 250}.1`;

console.log(`Load test: ${N} teams, real HTTP, simulated database (25 ms per call) and Power Automate (slow, flaky, 5 at a time)`);

await scenario(`${N} teams at the same instant, each from a different network`, { redisMs: 25, flowMs: 20, failRate: 0.25 }, async (w, url, check, say) => {
  const t0 = performance.now();
  const rs = await Promise.all(Array.from({ length: N }, (_, i) => send(url, team(i), ips(N)(i))));
  const burst = performance.now() - t0;
  check(`every team was told "registered" (${tally(rs)})`, rs.every((r) => r.status === 200));
  check('every team got its own ID', new Set(rs.map((r) => r.teamId)).size === N);
  say(`${N} registrations handled in ${(burst / 1000).toFixed(2)} s (${(N / (burst / 1000)).toFixed(0)} per second); ${timing(rs)}`);
  await checkExcel(w, rs.map((r) => r.teamId!), check, say);
});

await scenario(`${N} teams from 25 campus-style networks (${N / 25} teams behind each address)`, { redisMs: 25, flowMs: 20, failRate: 0.25 }, async (w, url, check, say) => {
  const rs = await Promise.all(Array.from({ length: N }, (_, i) => send(url, team(i), ips(25)(i))));
  check(`nobody was blocked: ${N / 25} teams per shared address is under the limit (${tally(rs)})`, rs.every((r) => r.status === 200));
  say(timing(rs));
  await checkExcel(w, rs.map((r) => r.teamId!), check, say);
});

await scenario(`${N} teams all behind ONE address (the extreme: a whole campus on a single Wi-Fi IP)`, { redisMs: 25, flowMs: 20, failRate: 0.25 }, async (w, url, check, say) => {
  const rs = await Promise.all(Array.from({ length: N }, (_, i) => send(url, team(i), '203.0.113.7')));
  const ok200 = rs.filter((r) => r.status === 200), blocked = rs.filter((r) => r.status === 429);
  check(`the limit of 60 per 10 minutes per address held: ${ok200.length} accepted, ${blocked.length} asked to wait (${tally(rs)})`, ok200.length === 60 && blocked.length === N - 60);
  check('the blocked ones were told to wait and try again, not given a false "registered"', blocked.every((r) => /wait a few minutes/.test(r.error ?? '')));
  say('Design choice: stops one address from flooding the sheet. 60 teams in 10 minutes from one Wi-Fi is far above normal.');
  await checkExcel(w, ok200.map((r) => r.teamId!), check, say);
});

await scenario('duplicates: repeated team names and repeated team leaders arrive among fresh teams', { redisMs: 25, flowMs: 20, failRate: 0.25 }, async (w, url, check, say) => {
  const first = await Promise.all(Array.from({ length: 400 }, (_, i) => send(url, team(i), ips(400)(i))));
  check(`first 400 teams registered (${tally(first)})`, first.every((r) => r.status === 200));
  const batch: { kind: 'fresh' | 'name' | 'leader'; body: ReturnType<typeof team> }[] = [];
  for (let j = 0; j < 100; j++) batch.push({ kind: 'fresh', body: team(500 + j) });
  for (let j = 0; j < 50; j++) { const t = team(1000 + j); batch.push({ kind: 'name', body: { ...t, team: { ...t.team, name: `  team-${j}!! ` } } }); } // same name as "Team j"
  for (let j = 0; j < 50; j++) { const t = team(2000 + j); batch.push({ kind: 'leader', body: { ...t, team: { ...t.team, name: `Fresh name ${j}` }, people: [{ ...t.people[0], email: team(j).people[0].email }, ...t.people.slice(1)] } }); }
  const order = batch.map((_, i) => i).sort(() => Math.random() - 0.5);
  const rs = new Array<Reply>(batch.length);
  await Promise.all(order.map(async (i) => { rs[i] = await send(url, batch[i].body, `61.0.${i % 250}.${(i >> 2) % 250 + 1}`); }));
  const by = (k: string) => rs.filter((_, i) => batch[i].kind === k);
  check('100 fresh teams all registered', by('fresh').every((r) => r.status === 200));
  check('50 teams reusing an existing name were refused, each pointed at the team name field', by('name').every((r) => r.status === 409 && r.field === 'teamName'));
  check('50 teams reusing an existing leader email were refused', by('leader').every((r) => r.status === 409));
  const accepted = [...first, ...by('fresh')].map((r) => r.teamId!);
  await checkExcel(w, accepted, check, say);
  check('only the 500 genuine teams are in Excel (no duplicates got through)', w.flow.rows.length === 500);
});

await scenario('Power Automate completely DOWN during the whole burst, then it comes back', { redisMs: 25, flowMs: 20, failRate: 1 }, async (w, url, check, say) => {
  const rs = await Promise.all(Array.from({ length: N }, (_, i) => send(url, team(i), ips(N)(i))));
  check(`teams are still told "registered" while Excel is down (${tally(rs)})`, rs.every((r) => r.status === 200));
  await Promise.all(w.background);
  const waiting = (await Store.from(w.env, w.f)!.counts()).waiting;
  check(`nothing is lost: all ${N} are safely waiting in the store (${waiting} waiting)`, waiting === N && w.flow.rows.length === 0);
  w.flow.failRate = 0; // flow repaired
  await checkExcel(w, rs.map((r) => r.teamId!), check, say);
});

await scenario('a slow day: the database answers in 150 ms per call instead of 25 ms', { redisMs: 150, flowMs: 20, failRate: 0.25 }, async (w, url, check, say) => {
  const rs = await Promise.all(Array.from({ length: N }, (_, i) => send(url, team(i), ips(N)(i))));
  check(`all ${N} still registered (${tally(rs)})`, rs.every((r) => r.status === 200));
  say(timing(rs));
  check('even with a slow database, 95% of teams were answered within 15 seconds', pct(rs.map((r) => r.ms), 95) < 15_000);
  await checkExcel(w, rs.map((r) => r.teamId!), check, say);
});

const failed = results.filter((r) => !r.ok);
console.log(`\n==== ${results.length - failed.length} of ${results.length} scenarios passed ====`);
process.exit(failed.length ? 1 : 0);
