// Team registration form (browser side). Only the team leader fills it: their own details, the
// team, and each member's details (the form shows as many member sections as the team size).
//
// It sends everything to /api/register, a server step that checks every field again, enforces the
// dates, adds the team ID and time, and only then writes the row to the Excel sheet. The checks
// here are just for quick feedback; the server is what actually protects the sheet.
// Nothing about the team is kept in the browser after sending.

import { event } from '../data/event';
import { connectDirectory } from './registration-directory';
import { previewNameAvailable, rememberPreviewTeam } from './team-preview';

export const MAX_TEAM = 5;
export const MIN_TEAM = 2;

/** What the confirmation card needs. Built from the form plus the server's answer. */
export type Entry = {
  teamId: string;
  teamName: string;
  teamSize: string;
  track: string;
  university: string;
  round1: 'Online' | 'On campus';
  leaderName: string;
  leaderEmail: string;
};

type RegWindow = { opens: string; closes: string; opensLabel: string; closesLabel: string };

declare global {
  interface Window { turnstile?: { reset: (el?: string | HTMLElement) => void } }
}

const val = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

export function startRegister(win: RegWindow) {
  const form = document.querySelector<HTMLFormElement>('form[data-register]');
  if (!form) return;
  const status = form.querySelector<HTMLElement>('[data-status]');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const devPreview = import.meta.env.DEV; // `npm run dev` has no server step; pretend it worked

  const university = form.querySelector<HTMLInputElement>('input[name="university"]')!;
  const city = form.querySelector<HTMLInputElement>('input[name="city"]')!;
  connectDirectory(university, document.getElementById('university-options')!, 'colleges');
  connectDirectory(city, document.getElementById('city-options')!, 'cities');

  const teamName = form.querySelector<HTMLInputElement>('input[name="teamName"]')!;
  const nameStatus = form.querySelector<HTMLElement>('[data-name-status]')!;
  let nameTimer: ReturnType<typeof setTimeout> | undefined;
  let nameCheck: AbortController | undefined;
  const showAvailability = (message = '', state = '') => {
    nameStatus.textContent = message;
    nameStatus.dataset.state = state;
  };
  const cancelCheck = () => {
    clearTimeout(nameTimer);
    nameCheck?.abort();
    showAvailability();
  };
  teamName.addEventListener('input', () => {
    cancelCheck();
    const candidate = teamName.value.trim();
    if (candidate.replace(/[^\p{L}\p{N}]+/gu, '').length < 2) return;
    nameTimer = setTimeout(async () => {
      const pending = new AbortController();
      nameCheck = pending;
      showAvailability('Checking team name…');
      try {
        let available = devPreview && previewNameAvailable(candidate);
        if (!devPreview) {
          const response = await fetch(`/api/team-name?${new URLSearchParams({ name: candidate })}`, { signal: pending.signal });
          if (!response.ok) throw new Error('Name check unavailable');
          const result = await response.json() as { available: boolean };
          if (typeof result.available !== 'boolean') throw new Error('Name check unavailable');
          available = result.available;
        }
        if (!pending.signal.aborted) showAvailability(available ? 'Team name available' : 'That team name is taken',
          available ? 'available' : 'taken');
      } catch {
        if (!pending.signal.aborted) showAvailability('We’ll check availability when you register.');
      }
    }, 400);
  });

  // Keep the other college's details if a team switches affiliations while filling the form.
  let usingUaiDetails = false;
  let otherCollege = { university: '', city: '' };
  form.addEventListener('reset', () => {
    usingUaiDetails = false;
    otherCollege = { university: '', city: '' };
    university.readOnly = false;
    cancelCheck();
  });

  // Show a field group only when its condition holds, and disable hidden inputs so they're
  // neither validated nor sent.
  //   data-when="name=value"   shown when that radio/select has that value
  //   data-member="3"          shown when team size is 3 or more
  const sync = () => {
    const fd = new FormData(form);
    const size = Number(fd.get('teamSize') || 0);
    const fromUai = fd.get('fromUai') === 'Yes';
    if (fromUai !== usingUaiDetails) {
      if (fromUai) {
        otherCollege = { university: university.value, city: city.value };
        university.value = event.university;
        city.value = event.place;
      } else {
        university.value = otherCollege.university;
        city.value = otherCollege.city;
      }
      university.readOnly = fromUai;
      usingUaiDetails = fromUai;
    }
    form.querySelectorAll<HTMLElement>('[data-when], [data-member]').forEach((el) => {
      let on = true;
      if (el.dataset.when) {
        const [name, value] = el.dataset.when.split('=');
        on = fd.get(name) === value;
      }
      if (el.dataset.member) on = on && size >= Number(el.dataset.member);
      el.hidden = !on;
    });
    form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((i) => {
      if (i.closest('.cf-turnstile')) return;
      i.disabled = !!i.closest('[hidden]');
    });
    const hint = form.querySelector<HTMLElement>('[data-members-hint]');
    if (hint) hint.hidden = size >= MIN_TEAM;
  };
  form.addEventListener('change', sync);
  sync();

  // A message shown right under the field it's about (e.g. "team name already taken").
  const slotFor = (name: string) => form.querySelector<HTMLElement>(`[data-error-for="${CSS.escape(name)}"]`);
  const clearFieldErrors = () => {
    form.querySelectorAll<HTMLElement>('[data-error-for]').forEach((s) => { s.hidden = true; s.textContent = ''; });
    form.querySelectorAll('[aria-invalid="true"]').forEach((i) => i.removeAttribute('aria-invalid'));
  };
  form.addEventListener('input', (ev) => {
    const el = ev.target as HTMLInputElement;
    const slot = el?.name ? slotFor(el.name) : null;
    if (slot) { slot.hidden = true; slot.textContent = ''; el.removeAttribute('aria-invalid'); }
  });

  const say = (msg: string, kind: 'error' | 'info' = 'error') => {
    if (!status) return;
    status.textContent = msg;
    status.dataset.kind = kind;
  };

  // Registration window (the server enforces it too; this just explains it early).
  const now = Date.now();
  const beforeOpen = now < new Date(win.opens).getTime();
  const afterClose = now > new Date(win.closes).getTime();
  if (!devPreview && (beforeOpen || afterClose)) {
    button?.setAttribute('disabled', '');
    say(beforeOpen
      ? `Registrations open on ${win.opensLabel}. Come back then, or follow @aipulseuai on Instagram for a reminder.`
      : `Registrations closed on ${win.closesLabel}. Follow @aipulseuai on Instagram for what's next.`, 'info');
    return;
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    cancelCheck();
    say('', 'info');
    clearFieldErrors();

    if (!form.checkValidity()) {
      form.classList.add('tried');
      form.reportValidity();
      form.querySelector<HTMLElement>(':invalid')?.focus();
      return;
    }

    const fd = new FormData(form);
    const size = Number(val(fd, 'teamSize'));
    const food = val(fd, 'food');
    const person = (pre: string) => ({
      name: val(fd, `${pre}Name`),
      email: val(fd, `${pre}Email`),
      phone: val(fd, `${pre}Phone`),
      course: val(fd, `${pre}Course`),
      year: val(fd, `${pre}Year`),
      diet: food === 'Yes' ? val(fd, `${pre}Diet`) : '',
    });
    const people = [person('leader')];
    for (let n = 2; n <= size; n++) people.push(person(`m${n}`));

    const emails = people.map((p) => p.email.toLowerCase());
    if (new Set(emails).size !== emails.length) {
      say('Two people in the team have the same email. Each member needs their own email address.');
      return;
    }

    const payload = {
      turnstileToken: val(fd, 'cf-turnstile-response'),
      website: val(fd, 'website'),
      team: {
        name: val(fd, 'teamName'), size: String(size), category: val(fd, 'track'),
        fromUai: val(fd, 'fromUai'), university: val(fd, 'university'), city: val(fd, 'city'), food,
      },
      people,
      heardFrom: val(fd, 'heardFrom'),
      consent: { shareDetails: fd.get('consentShare') === 'on' },
    };
    const fromUai = payload.team.fromUai === 'Yes';
    const summary = (teamId: string): Entry => ({
      teamId,
      teamName: payload.team.name,
      teamSize: String(size),
      track: payload.team.category,
      university: fromUai ? event.university : payload.team.university,
      round1: fromUai ? 'On campus' : 'Online',
      leaderName: people[0].name,
      leaderEmail: people[0].email,
    });

    if (devPreview) {
      console.info('[hawkathon] dev preview: nothing was sent.');
      const entry = summary(`HK2-DEMO-${crypto.randomUUID().slice(0, 4).toUpperCase()}`);
      rememberPreviewTeam(entry);
      done(entry);
      return;
    }

    button?.setAttribute('disabled', '');
    form.setAttribute('aria-busy', 'true');
    say('Sending your team’s registration…', 'info');
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; teamId?: string; error?: string; field?: string };
      if (res.ok && out.ok && out.teamId) {
        done(summary(out.teamId));
        return;
      }
      const message = out.error || "That didn't go through. Please press Register again. Your details are still filled in.";
      say(message);
      if (out.field) {
        const input = form.querySelector<HTMLElement>(`[name="${CSS.escape(out.field)}"]`);
        const slot = slotFor(out.field);
        if (slot) { slot.textContent = message; slot.hidden = false; input?.setAttribute('aria-invalid', 'true'); }
        input?.focus();
      }
    } catch {
      say("That didn't go through. Check your internet and press Register again. Your details are still filled in.");
    } finally {
      button?.removeAttribute('disabled');
      form.removeAttribute('aria-busy');
      window.turnstile?.reset(); // a human-check token can only be used once
    }
  });

  function done(entry: Entry) {
    document.dispatchEvent(new CustomEvent<Entry>('hawk:registered', { detail: entry }));
  }
}
