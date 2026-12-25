// Safety store and load tests. A fake Upstash (in memory, same REST protocol) and a fake
// Power Automate that behaves like the real one under pressure: slow, at most 5 runs at once plus
// 10 waiting (beyond that it answers 429), and random failures. Run with: npm test (Node 24).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, type Deps } from '../api/register.ts';
import { handleExport } from '../api/export.ts';
import { handleDeliver } from '../api/deliver.ts';
import { handleTeamName } from '../api/team-name.ts';
import { Store } from '../src/lib/store.ts';

import { OPEN, REDIS, FLOW, ADMIN, FakeRedis, FakeFlow, world, team, post, basic } from './fakes.ts';

test('team name checks use the same normalisation and historical registrations as signup', async () => {
  const w = world();
  const store = Store.from(w.env, w.f)!;
  await store.save('HK2-OLD1', { teamName: 'Early Birds' } as never);
  const check = (name: string) => handleTeamName(
    new Request(`https://hawkathon.example/api/team-name?${new URLSearchParams({ name })}`),
    w.env, w.f,
  );
  assert.deepEqual(await (await check('early-birds')).json(), { available: false });
  assert.deepEqual(await (await check('Evening Birds')).json(), { available: true });
  assert.equal((await check('!!!')).status, 400);
  w.redis.down = true;
  assert.equal((await check('Evening Birds')).status, 503);
});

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
