// Used only by Astro's local development builds. These are demonstration registrations.
import type { Entry } from './register';

const TEAMS = 'hawkathon-preview-teams';
const SESSION = 'hawkathon-preview-session';
const DEMO_CODE = '123456';

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T ?? fallback; }
  catch { return fallback; }
}

function teams() { return read<Entry[]>(TEAMS, []); }

export function rememberPreviewTeam(entry: Entry) {
  const email = entry.leaderEmail.toLowerCase();
  const otherTeams = teams().filter((team) => team.leaderEmail.toLowerCase() !== email);
  sessionStorage.setItem(TEAMS, JSON.stringify([...otherTeams, entry]));
}

export function previewNameAvailable(name: string) {
  const key = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  return !teams().some((team) => key(team.teamName) === key(name));
}

export function previewPortal(path: string, body?: object) {
  const input = body as { action?: string; email?: string; code?: string } | undefined;
  const find = (email: string | null) => teams().find((entry) => entry.leaderEmail.toLowerCase() === email);
  if (path === '/api/team-auth') {
    if (input?.action === 'signout') {
      sessionStorage.removeItem(SESSION);
      return Response.json({ ok: true });
    }
    const email = input?.email?.trim().toLowerCase() ?? '';
    if (!find(email)) return Response.json({ error: 'Register a test team in this local tab using that email first.' }, { status: 400 });
    if (input?.action === 'request') return Response.json({ ok: true });
    if (input?.code !== DEMO_CODE) return Response.json({ error: 'Use the local test code shown on this page.' }, { status: 401 });
    sessionStorage.setItem(SESSION, email);
    return Response.json({ ok: true });
  }
  const team = find(sessionStorage.getItem(SESSION));
  if (!team) return Response.json({ error: 'Sign in with your registration email.' }, { status: 401 });
  const key = `hawkathon-preview-submission:${team.leaderEmail.toLowerCase()}`;
  if (body) {
    const submission = { ...body, submittedAt: new Date().toISOString() };
    sessionStorage.setItem(key, JSON.stringify(submission));
    return Response.json({ submission });
  }
  const submission = read(key, null);
  return Response.json({
    team: { id: team.teamId, name: team.teamName, theme: team.track, size: team.teamSize, venue: team.round1, college: team.university, leader: team.leaderName },
    round: { state: 'open', opensAt: null, closesAt: null },
    submission,
    submitted: Boolean(submission),
  });
}
