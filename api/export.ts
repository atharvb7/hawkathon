// GET /api/export — organisers only. Downloads every registration as a spreadsheet (CSV that
// opens in Excel), straight from the safety store, including rows still waiting to reach the
// Excel sheet (column "inExcel"). Use it as a backup or to check nothing is missing.
import { checkAdmin } from '../src/lib/admin.ts';
import { Store } from '../src/lib/store.ts';

type Env = Record<string, string | undefined>;

export async function handleExport(req: Request, env: Env, f: typeof fetch): Promise<Response> {
  const auth = checkAdmin(req, env);
  if (!auth.ok) return auth.response;
  const store = Store.from(env, f);
  if (!store) return new Response('The safety store is not set up.', { status: 503, headers: { 'cache-control': 'no-store' } });
  const csv = await store.exportCsv();
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="hawkathon-registrations-${stamp}.csv"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

export function GET(request: Request): Promise<Response> {
  return handleExport(request, process.env, fetch);
}
