import { previewPortal } from './team-preview';

const login = document.querySelector<HTMLFormElement>('[data-login]')!;
const verify = document.querySelector<HTMLFormElement>('[data-code]')!;
const submissionForm = document.querySelector<HTMLFormElement>('[data-submission]')!;
const signin = document.querySelector<HTMLElement>('[data-signin]')!;
const dashboard = document.querySelector<HTMLElement>('[data-dashboard]')!;
const loginStatus = document.querySelector<HTMLElement>('[data-login-status]')!;
const teamStatus = document.querySelector<HTMLElement>('[data-team-message]')!;
const receipt = document.querySelector<HTMLElement>('[data-receipt]')!;
const emailField = login.elements.namedItem('email') as HTMLInputElement;
const codeField = verify.elements.namedItem('code') as HTMLInputElement;
const sendCodeButton = login.querySelector<HTMLButtonElement>('button')!;

type Submission = {
  problem: string; solution: string; deck: string; repository: string; video: string; live: string; submittedAt: string;
};
type Dashboard = {
  team: { id: string; name: string; theme: string; size: string; venue: string };
  round: { state: 'scheduled' | 'open' | 'closed'; opensAt: string | null; closesAt: string | null };
  submission: Submission | null;
};

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});
const indiaTime = (date: string) => `${dateFormat.format(new Date(date))} IST`;
const message = async (response: Response) => {
  const body = await response.json().catch(() => ({})) as { error?: string };
  return body.error ?? 'This service is temporarily unavailable. Please try again shortly.';
};
const request = (path: string, body?: object) => import.meta.env.DEV ? Promise.resolve(previewPortal(path, body))
  : fetch(path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : undefined);

let requestedEmail = '';
let refreshRound: ReturnType<typeof setTimeout> | undefined;

function showReceipt(submission: Submission | null) {
  receipt.textContent = submission ? `Submission saved on ${indiaTime(submission.submittedAt)}.` : '';
}

async function loadDashboard(refreshOnly = false) {
  const response = await request('/api/team');
  if (response.status === 401) {
    dashboard.hidden = true;
    signin.hidden = false;
    verify.hidden = true;
    login.hidden = false;
    return;
  }
  if (!response.ok) {
    (dashboard.hidden ? loginStatus : teamStatus).textContent = await message(response);
    return;
  }
  const { team, round, submission } = await response.json() as Dashboard;
  document.querySelector<HTMLElement>('[data-team-name]')!.textContent = team.name;
  document.querySelector<HTMLElement>('[data-team-details]')!.textContent =
    `${team.id} · ${team.theme} · ${team.size} members · ${team.venue}`;
  document.querySelector<HTMLElement>('[data-round-status]')!.textContent =
    round.state === 'open' && round.closesAt ? `Submissions close on ${indiaTime(round.closesAt)}.`
      : round.state === 'open' ? 'Round 1 submissions are open in this local preview.'
      : round.state === 'closed' ? 'Round 1 submissions have closed.'
      : round.opensAt ? `Submissions open on ${indiaTime(round.opensAt)}.`
      : 'You’re registered. The Round 1 submission window will appear here when it’s announced.';
  showReceipt(submission);
  submissionForm.hidden = round.state !== 'open';
  if (!refreshOnly && submission) {
    for (const name of ['problem', 'solution', 'deck', 'repository', 'video', 'live'] as const) {
      (submissionForm.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement).value = submission[name];
    }
  }
  signin.hidden = true;
  dashboard.hidden = false;
  clearTimeout(refreshRound);
  const next = round.state === 'open' ? round.closesAt : round.state === 'scheduled' ? round.opensAt : null;
  if (next) {
    refreshRound = setTimeout(() => void loadDashboard(true).catch(() => {
      teamStatus.textContent = 'Refresh My Team to see the latest Round 1 status.';
    }), Math.min(Math.max(1_000, Date.parse(next) - Date.now() + 1_000), 2_000_000_000));
  }
}

login.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  sendCodeButton.disabled = true;
  loginStatus.textContent = '';
  try {
    const data = new FormData(login);
    requestedEmail = emailField.value.trim();
    const response = await request('/api/team-auth', {
      action: 'request', email: requestedEmail, captchaToken: String(data.get('cf-turnstile-response') ?? ''),
    });
    if (!response.ok) { loginStatus.textContent = await message(response); return; }
    login.hidden = true;
    verify.hidden = false;
    loginStatus.textContent = import.meta.env.DEV ? 'Use local test code 123456.'
      : 'If that email belongs to a registered team leader, a code is on its way.';
    codeField.focus();
  } catch {
    loginStatus.textContent = 'Couldn’t request a code. Please try again.';
  } finally {
    sendCodeButton.disabled = false;
    window.turnstile?.reset();
  }
});

verify.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const button = verify.querySelector<HTMLButtonElement>('button')!;
  button.disabled = true;
  try {
    const response = await request('/api/team-auth', { action: 'verify', email: requestedEmail, code: codeField.value.trim() });
    if (!response.ok) { loginStatus.textContent = await message(response); return; }
    verify.reset();
    await loadDashboard();
  } catch {
    loginStatus.textContent = 'Couldn’t sign in. Please try again.';
  } finally {
    button.disabled = false;
  }
});

document.querySelector<HTMLButtonElement>('[data-change-email]')?.addEventListener('click', () => {
  verify.reset();
  verify.hidden = true;
  login.hidden = false;
  loginStatus.textContent = 'Please wait at least a minute between requests for a new code.';
  emailField.focus();
});

document.querySelector<HTMLButtonElement>('[data-signout]')?.addEventListener('click', async () => {
  try {
    const response = await request('/api/team-auth', { action: 'signout' });
    if (response.ok) { location.reload(); return; }
    teamStatus.textContent = await message(response);
  } catch {
    teamStatus.textContent = 'Couldn’t sign out. Please try again.';
  }
});

submissionForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  teamStatus.textContent = '';
  const button = submissionForm.querySelector<HTMLButtonElement>('button')!;
  button.disabled = true;
  try {
    const response = await request('/api/team', Object.fromEntries(new FormData(submissionForm)));
    if (!response.ok) { teamStatus.textContent = await message(response); return; }
    const { submission } = await response.json() as { submission: Submission };
    showReceipt(submission);
    teamStatus.textContent = 'Round 1 submission saved.';
  } catch {
    teamStatus.textContent = 'Couldn’t save your submission. Your answers are still here.';
  } finally {
    button.disabled = false;
  }
});

sendCodeButton.disabled = false;
void loadDashboard().catch(() => { loginStatus.textContent = 'My Team is temporarily unavailable.'; });
