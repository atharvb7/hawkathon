import { previewPortal } from './team-preview';

type HomeTeam = {
  team: { id: string; name: string; theme: string };
  round: { state: 'scheduled' | 'open' | 'closed'; opensAt: string | null };
  submitted: boolean;
  result?: 'pending' | 'qualified' | 'not-selected';
};

export function connectHomeTeam() {
  const panel = document.querySelector<HTMLElement>('[data-home-team]')!;
  const registered = document.querySelector<HTMLElement>('[data-home-registered]')!;
  const guests = document.querySelectorAll<HTMLElement>('[data-guest-only]');
  const action = panel.querySelector<HTMLAnchorElement>('[data-home-team-action]')!;
  const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

  async function update() {
    try {
      const response = import.meta.env.DEV ? previewPortal('/api/team?summary=1') : await fetch('/api/team?summary=1');
      const data: HomeTeam | null = response.ok ? await response.json() : null;
      if (data) {
        const { team, round, submitted } = data;
        panel.querySelector('[data-home-team-label]')!.textContent = `Registered · ${team.theme}`;
        panel.querySelector('[data-home-team-name]')!.textContent = team.name;
        panel.querySelector('[data-home-team-status]')!.textContent = data.result === 'qualified'
          ? 'You qualified for the Grand Finale. Open My Team for the next steps.'
          : data.result === 'not-selected'
            ? 'Round 1 results are published. Open My Team to see your result.'
            : round.state === 'open'
          ? (submitted ? 'Round 1 submission saved. You can update it before the deadline.' : 'Round 1 is open. Submit your project from My Team.')
          : round.state === 'closed'
            ? (submitted ? 'Your Round 1 submission is saved. Check My Team for updates.' : 'Round 1 submissions have closed.')
            : round.opensAt
              ? `Round 1 opens ${dateFormat.format(new Date(round.opensAt))} IST.`
              : 'Your registration is confirmed. Check My Team for the Round 1 schedule.';
        action.textContent = data.result && data.result !== 'pending' ? 'See Round 1 result'
          : round.state === 'open' ? (submitted ? 'View or edit submission' : 'Submit Round 1') : 'Open My Team';
      }
      panel.hidden = registered.hidden = !data;
      for (const guest of guests) guest.hidden = Boolean(data);
    } catch {
      // Keep the public page usable during a connection failure.
    }
  }

  void update();
  addEventListener('pageshow', (event) => { if (event.persisted) void update(); });
}
