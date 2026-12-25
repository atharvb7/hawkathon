// GET /api/export — organisers only. Downloads every registration as a spreadsheet (CSV that
// opens in Excel), straight from the safety store, including rows still waiting to reach the
// Excel sheet (column "inExcel"). Use it as a backup or to check nothing is missing.
import { checkAdmin } from '../src/lib/admin.js';
import { Store } from '../src/lib/store.js';
import { safeCell, type Row } from '../src/lib/registration.js';
import { readShortlist, SHORTLIST_KEY } from '../src/lib/shortlist.js';

type Env = Record<string, string | undefined>;
const quote = (value = '') => `"${safeCell(value).replace(/"/g, '""')}"`;

export async function handleExport(req: Request, env: Env, f: typeof fetch): Promise<Response> {
  const denied = checkAdmin(req, env);
  if (denied) return denied;
  const store = Store.from(env, f);
  if (!store) return new Response('The safety store is not set up.', { status: 503, headers: { 'cache-control': 'no-store' } });
  const round = new URL(req.url).searchParams.get('round');
  const csv = round === '1' ? await exportRoundOne(store)
    : round === '2' ? await exportFinalistMeals(store) : await store.exportCsv();
  const fileType = round === '1' ? 'round-1' : round === '2' ? 'finalist-meals' : 'registrations';
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="hawkathon-${fileType}-${stamp}.csv"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

async function exportRoundOne(store: Store) {
  const ids = await store.registrationIds();
  const columns = ['teamId', 'teamName', 'theme', 'problem', 'solution', 'deck', 'repository', 'video', 'live', 'submittedAt'];
  const lines = [columns.join(',')];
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

async function exportFinalistMeals(store: Store) {
  const shortlist = readShortlist(await store.cmd(['GET', SHORTLIST_KEY]));
  const teams = shortlist?.teams ?? [];
  const lines = ['teamId,teamName,theme,veg,jain'];
  if (teams.length) {
    const meals = await store.cmd(['MGET', ...teams.map(({ id }) => `hk3:finale:meals:${id}`)]) as Array<string | null>;
    for (const [index, { id, name, theme }] of teams.entries()) {
      const value = meals[index];
      const choice = value ? JSON.parse(value) as { veg: number; jain: number } : null;
      lines.push([id, name, theme, choice ? String(choice.veg) : '', choice ? String(choice.jain) : ''].map(quote).join(','));
    }
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function GET(request: Request): Promise<Response> {
  return handleExport(request, process.env, fetch);
}
