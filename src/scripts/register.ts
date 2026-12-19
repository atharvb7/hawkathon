// Team registration. Only the team leader fills the form: their own details, the team, and the
// details of every other member (the form shows as many member sections as the team size).
// It POSTs one JSON object per team to PUBLIC_REGISTER_URL (a Power Automate flow that adds one
// row to the Excel sheet). The sheet has 13 columns: see COLUMNS and toRow below.
// On success it dispatches a `hawk:registered` event with the entry for the confirmation card.

export const MAX_TEAM = 5;
export const MIN_TEAM = 2;

export type Member = { name: string; email: string; phone: string; course: string; year: string; diet: string };

export type Entry = {
  submittedAt: string;
  registrationId: string;
  teamName: string;
  teamSize: string;
  track: string;
  fromUai: 'Yes' | 'No';
  university: string;
  city: string;
  round1: 'Offline at UAI' | 'Online';
  food: 'Yes' | 'No';
  leaderName: string;
  leaderEmail: string;
  leaderPhone: string;
  leaderCourse: string;
  leaderYear: string;
  leaderDiet: string;
  heardFrom: string;
  /** Members other than the leader, in order (member 2, 3, ...). Sent inside the `members` cell. */
  members: Member[];
};

/** The exact object sent to Excel: 13 columns, one row per team.
 *  The whole team (leader first) goes in one `members` cell, one line per person. */
export const COLUMNS = [
  'submittedAt', 'teamId', 'teamName', 'teamSize', 'category', 'college', 'round1',
  'leaderName', 'leaderEmail', 'leaderPhone', 'members', 'food', 'heardFrom',
] as const;

/** "21 Dec 2026, 4:12 pm" in India time, whatever the visitor's own time zone is. */
export function indiaTime(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(new Date(iso));
}

export function toRow(e: Entry): Record<(typeof COLUMNS)[number], string> {
  const people: Member[] = [
    { name: e.leaderName, email: e.leaderEmail, phone: e.leaderPhone, course: e.leaderCourse, year: e.leaderYear, diet: e.leaderDiet },
    ...e.members,
  ];
  const line = (m: Member, i: number) =>
    [`${i + 1}. ${m.name}${i === 0 ? ' (leader)' : ''}`, m.email, m.phone, `${m.course}, ${m.year}`, m.diet].filter(Boolean).join(' | ');
  const counts: Record<string, number> = {};
  for (const m of people) if (m.diet) counts[m.diet] = (counts[m.diet] ?? 0) + 1;
  const food = e.food === 'Yes'
    ? `Yes (${Object.entries(counts).map(([d, n]) => `${d} ${n}`).join(', ')})`
    : 'No';
  return {
    submittedAt: indiaTime(e.submittedAt),
    teamId: e.registrationId,
    teamName: e.teamName,
    teamSize: e.teamSize,
    category: e.track,
    college: e.fromUai === 'Yes' ? e.university : `${e.university}, ${e.city}`,
    round1: e.round1 === 'Online' ? 'Online' : 'On campus',
    leaderName: e.leaderName,
    leaderEmail: e.leaderEmail,
    leaderPhone: e.leaderPhone,
    members: people.map(line).join('\n'),
    food,
    heardFrom: e.heardFrom,
  };
}

const UAI_NAME = 'Universal AI University';

function makeId(): string {
  // HK3-XXXXX, no lookalike characters.
  const abc = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return 'HK3-' + Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

function val(fd: FormData, k: string): string {
  return String(fd.get(k) ?? '').trim();
}
const phone = (s: string) => s.replace(/[^\d+]/g, '');

type Window = { opens: string; closes: string; opensLabel: string; closesLabel: string };

export function startRegister(endpoint: string, window: Window) {
  const form = document.querySelector<HTMLFormElement>('form[data-register]');
  if (!form) return;
  const status = form.querySelector<HTMLElement>('[data-status]');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const demo = import.meta.env.DEV || import.meta.env.PUBLIC_DEMO === 'true';

  // Show a field group only when its condition holds, and disable hidden inputs so they're
  // neither validated nor sent.
  //   data-when="name=value"   shown when that radio/select has that value
  //   data-member="3"          shown when team size is 3 or more
  const sync = () => {
    const fd = new FormData(form);
    const size = Number(fd.get('teamSize') || 0);
    const food = fd.get('food') === 'Yes';
    form.querySelectorAll<HTMLElement>('[data-when], [data-member]').forEach((el) => {
      let on = true;
      if (el.dataset.when) {
        const [name, value] = el.dataset.when.split('=');
        on = name === 'food' ? food === (value === 'Yes') : fd.get(name) === value;
      }
      if (el.dataset.member) on = on && size >= Number(el.dataset.member);
      el.hidden = !on;
    });
    form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((i) => {
      i.disabled = !!i.closest('[hidden]');
    });
    const hint = form.querySelector<HTMLElement>('[data-members-hint]');
    if (hint) hint.hidden = size >= MIN_TEAM;
  };
  form.addEventListener('change', sync);
  sync();

  const say = (msg: string, kind: 'error' | 'info' = 'error') => {
    if (!status) return;
    status.textContent = msg;
    status.dataset.kind = kind;
  };

  // Registration window
  const now = Date.now();
  const beforeOpen = now < new Date(window.opens).getTime();
  const afterClose = now > new Date(window.closes).getTime();
  if (!demo && (beforeOpen || afterClose)) {
    button?.setAttribute('disabled', '');
    say(beforeOpen
      ? `Registrations open on ${window.opensLabel}. Come back then, or follow @aipulseuai on Instagram for a reminder.`
      : `Registrations closed on ${window.closesLabel}. Follow @aipulseuai on Instagram for what's next.`, 'info');
    return;
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    say('', 'info');

    if (!form.checkValidity()) {
      form.classList.add('tried');
      form.reportValidity();
      form.querySelector<HTMLElement>(':invalid')?.focus();
      return;
    }

    const fd = new FormData(form);
    // Honeypot: real people never see or fill this field.
    if (val(fd, 'website')) return;

    const size = Number(val(fd, 'teamSize'));
    const fromUai = val(fd, 'fromUai') === 'Yes' ? 'Yes' : 'No';
    const food = val(fd, 'food') === 'Yes' ? 'Yes' : 'No';
    const members: Member[] = [];
    for (let n = 2; n <= size; n++) {
      members.push({
        name: val(fd, `m${n}Name`),
        email: val(fd, `m${n}Email`).toLowerCase(),
        phone: phone(val(fd, `m${n}Phone`)),
        course: val(fd, `m${n}Course`),
        year: val(fd, `m${n}Year`),
        diet: food === 'Yes' ? val(fd, `m${n}Diet`) : '',
      });
    }

    const leaderEmail = val(fd, 'leaderEmail').toLowerCase();
    const emails = [leaderEmail, ...members.map((m) => m.email)];
    if (new Set(emails).size !== emails.length) {
      say('Two people in the team have the same email. Each member needs their own email address.');
      return;
    }

    const entry: Entry = {
      submittedAt: new Date().toISOString(),
      registrationId: makeId(),
      teamName: val(fd, 'teamName'),
      teamSize: String(size),
      track: val(fd, 'track'),
      fromUai,
      university: fromUai === 'Yes' ? UAI_NAME : val(fd, 'university'),
      city: fromUai === 'Yes' ? 'Karjat' : val(fd, 'city'),
      round1: fromUai === 'Yes' ? 'Offline at UAI' : 'Online',
      food,
      leaderName: val(fd, 'leaderName'),
      leaderEmail,
      leaderPhone: phone(val(fd, 'leaderPhone')),
      leaderCourse: val(fd, 'leaderCourse'),
      leaderYear: val(fd, 'leaderYear'),
      leaderDiet: food === 'Yes' ? val(fd, 'leaderDiet') : '',
      heardFrom: val(fd, 'heardFrom'),
      members,
    };

    if (!endpoint) {
      if (demo) {
        // Local preview or a shared demo build (PUBLIC_DEMO=true): show the card without saving anything.
        console.info('[hawkathon] PUBLIC_REGISTER_URL not set; not sent anywhere.', toRow(entry));
        done(entry);
        return;
      }
      say("Registrations aren't connected yet. Follow @aipulseuai on Instagram and we'll tell you the moment they are.");
      return;
    }

    button?.setAttribute('disabled', '');
    form.setAttribute('aria-busy', 'true');
    say('Sending your team’s registration…', 'info');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toRow(entry)),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      done(entry);
    } catch (err) {
      console.error('[hawkathon] registration failed', err);
      say("That didn't go through. Check your internet and press the button again. Your details are still filled in.");
    } finally {
      button?.removeAttribute('disabled');
      form.removeAttribute('aria-busy');
    }
  });

  function done(entry: Entry) {
    try {
      localStorage.setItem('hawkathon:entry', JSON.stringify(entry));
    } catch {}
    document.dispatchEvent(new CustomEvent<Entry>('hawk:registered', { detail: entry }));
  }
}
