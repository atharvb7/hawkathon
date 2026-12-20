// GET /api/deliver — copies any registrations still waiting into the Excel sheet.
// Runs automatically once a day (Vercel cron, see vercel.json) as a safety net; every new
// registration also triggers it. Organisers can open it in a browser (password prompt) to retry
// straight away, for example after fixing the Power Automate flow. Shows how many are waiting.
import { checkAdmin } from '../src/lib/admin.js';
import { waitUntil } from '@vercel/functions';
import { Store, continueCopying } from '../src/lib/store.js';

type Env = Record<string, string | undefined>;

export async function handleDeliver(req: Request, env: Env, f: typeof fetch, later: (p: Promise<unknown>) => void = () => {}, budgetMs = 50_000): Promise<Response> {
  const denied = checkAdmin(req, env, true);
  if (denied) return denied;
  const store = Store.from(env, f);
  const flow = env.REGISTER_FLOW_URL;
  const head = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
  if (!store || !flow) return new Response(JSON.stringify({ ok: false, error: 'The safety store or REGISTER_FLOW_URL is not set up.' }), { status: 503, headers: head });
  // Reserve the names of any teams registered before name checking existed (cheap after the first run).
  const namesIndexed = await store.backfillTeamNames().catch(() => 0);
  const result = await store.deliver(flow, budgetMs, f);
  const counts = await store.counts();
  // Ran out of time with rows still waiting and Power Automate working: keep going in a new run.
  if (!result.error && result.waiting > 0 && result.delivered > 0) later(continueCopying(env, f));
  return new Response(JSON.stringify({ ok: !result.error, copiedToExcelNow: result.delivered, stillWaiting: result.waiting, totalRegistrations: counts.total, teamNamesIndexed: namesIndexed, anotherCopyRunning: !!result.busy, problem: result.error ?? null, problemDetail: result.detail || null }, null, 2), { headers: head });
}

export function GET(request: Request): Promise<Response> {
  return handleDeliver(request, process.env, fetch, (p) => waitUntil(p));
}
