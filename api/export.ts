// GET /api/export — organisers only. Downloads every registration as a spreadsheet (CSV that
// opens in Excel), straight from the safety store, including rows still waiting to reach the
// Excel sheet (column "inExcel"). Use it as a backup or to check nothing is missing.
import { checkAdmin } from '../src/lib/admin.js';
import { Store } from '../src/lib/store.js';
import { safeCell, type Row } from '../src/lib/registration.js';

type Env = Record<string, string | undefined>;

export async function handleExport(req: Request, env: Env, f: typeof fetch): Promise<Response> {
  const denied = checkAdmin(req, env);
  if (denied) return denied;
  const store = Store.from(env, f);
  if (!store) return new Response('The safety store is not set up.', { status: 503, headers: { 'cache-control': 'no-store' } });
  const roundOne = new URL(req.url).searchParams.get('round') === '1';
  const csv = roundOne ? await exportRoundOne(store) : await store.exportCsv();
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="hawkathon-${roundOne ? 'round-1' : 'registrations'}-${stamp}.csv"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

async function exportRoundOne(store: Store) {
  const ids = await store.registrationIds();
  const columns = ['teamId', 'teamName', 'theme', 'problem', 'solution', 'deck', 'repository', 'video', 'live', 'submittedAt'];
  const lines = [columns.join(',')];
  const quote = (value = '') => `"${safeCell(value).replace(/"/g, '""')}"`;
  for (let start = 0; start < ids.length; start += 100) {
    const group = ids.slice(start, start + 100);
    const [teams, submissions] = await Promise.all([
      store.cmd(['MGET', ...group.map((id) => `hk3:team:${id}`)]),
      store.cmd(['MGET', ...group.map((id) => `hk3:round1:${id}`)]),
    ]) as [Array<string | null>, Array<string | null>];
    submissions.forEach((value, index) => {
      const teamValue = teams[index];
      if (!value || !teamValue) return;
      const team = JSON.parse(teamValue) as Row;
      const project = JSON.parse(value) as Record<string, string | undefined>;
      lines.push([
        group[index], team.teamName, team.category, project.problem, project.solution, project.deck,
        project.repository, project.video, project.live, project.submittedAt,
      ].map(quote).join(','));
    });
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function GET(request: Request): Promise<Response> {
  return handleExport(request, process.env, fetch);
}
