// Registration form: shows/hides conditional fields, validates, and POSTs one JSON row
// to PUBLIC_REGISTER_URL (a Power Automate flow that adds the row to the Excel sheet).
// On success it dispatches a `hawk:registered` event with the entry, so the page can
// show the themed confirmation card.

export type Entry = {
  submittedAt: string;
  registrationId: string;
  fullName: string;
  email: string;
  phone: string;
  fromUai: 'Yes' | 'No';
  university: string;
  city: string;
  course: string;
  year: string;
  teamName: string;
  teamSize: string;
  track: string;
  round1: 'Offline at UAI' | 'Online';
  food: 'Yes' | 'No';
  diet: string;
  heardFrom: string;
};

const UAI_NAME = 'Universal AI University';

function makeId(): string {
  // HK27-XXXXX, no lookalike characters.
  const abc = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return 'HK27-' + Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

function val(fd: FormData, k: string): string {
  return String(fd.get(k) ?? '').trim();
}

export function startRegister(endpoint: string) {
  const form = document.querySelector<HTMLFormElement>('form[data-register]');
  if (!form) return;
  const status = form.querySelector<HTMLElement>('[data-status]');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');

  // Conditional fields: <div data-when="name=value"> is shown only when that radio is checked.
  const conditionals = Array.from(form.querySelectorAll<HTMLElement>('[data-when]'));
  const sync = () => {
    const fd = new FormData(form);
    for (const el of conditionals) {
      const [name, value] = el.dataset.when!.split('=');
      const on = fd.get(name) === value;
      el.hidden = !on;
      el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((i) => {
        i.disabled = !on;
      });
    }
  };
  form.addEventListener('change', sync);
  sync();

  const say = (msg: string, kind: 'error' | 'info' = 'error') => {
    if (!status) return;
    status.textContent = msg;
    status.dataset.kind = kind;
  };

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    say('', 'info');

    if (!form.checkValidity()) {
      form.classList.add('tried');
      form.reportValidity();
      const bad = form.querySelector<HTMLElement>(':invalid');
      bad?.focus();
      return;
    }

    const fd = new FormData(form);
    // Honeypot: real people never see or fill this field.
    if (val(fd, 'website')) return;

    const fromUai = val(fd, 'fromUai') === 'Yes' ? 'Yes' : 'No';
    const food = val(fd, 'food') === 'Yes' ? 'Yes' : 'No';
    const entry: Entry = {
      submittedAt: new Date().toISOString(),
      registrationId: makeId(),
      fullName: val(fd, 'fullName'),
      email: val(fd, 'email').toLowerCase(),
      phone: val(fd, 'phone').replace(/[^\d+]/g, ''),
      fromUai,
      university: fromUai === 'Yes' ? UAI_NAME : val(fd, 'university'),
      city: fromUai === 'Yes' ? 'Karjat' : val(fd, 'city'),
      course: val(fd, 'course'),
      year: val(fd, 'year'),
      teamName: val(fd, 'teamName'),
      teamSize: val(fd, 'teamSize'),
      track: val(fd, 'track'),
      round1: fromUai === 'Yes' ? 'Offline at UAI' : 'Online',
      food,
      diet: food === 'Yes' ? val(fd, 'diet') : '',
      heardFrom: val(fd, 'heardFrom'),
    };

    if (!endpoint) {
      if (import.meta.env.DEV || import.meta.env.PUBLIC_DEMO === 'true') {
        // Local preview or a shared demo build (PUBLIC_DEMO=true): show the registration card without saving anything.
        console.info('[hawkathon] PUBLIC_REGISTER_URL not set; not sent anywhere.', entry);
        done(entry);
        return;
      }
      say("Registrations aren't open yet. Follow @aipulseuai on Instagram and we'll tell you the moment they are.");
      return;
    }

    button?.setAttribute('disabled', '');
    form.setAttribute('aria-busy', 'true');
    say('Sending your registration…', 'info');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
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
