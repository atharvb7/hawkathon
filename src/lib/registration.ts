// Server-side rules for a team registration. Runs inside the /api/register server step, never in
// the browser, so nothing here can be skipped by editing the page or calling the API directly.
//
// - checks every field (type, length, format, allowed values, team size = number of people)
// - cleans text and defuses spreadsheet formulas, so nothing typed can run in Excel
// - enforces the registration window using the server's clock
// - creates the team ID and the timestamp on the server
// - builds the 14-column row for the Excel sheet

import { event, themes, years, diets, heardFromOptions } from '../data/event.js';

export const COLUMNS = [
  'submittedAt', 'teamId', 'teamName', 'teamSize', 'category', 'college', 'round1',
  'leaderName', 'leaderEmail', 'leaderPhone', 'members', 'food', 'consent', 'heardFrom',
] as const;
export type Row = Record<(typeof COLUMNS)[number], string>;

/** The only values accepted for the Excel "category" column: the theme names. */
export const CATEGORIES = themes.map((t) => t.name);

export type Person = { name: string; email: string; phone: string; course: string; year: string; diet: string };

/** What the browser sends. Everything is untrusted until validate() says otherwise. */
export type Submission = {
  version?: unknown;
  turnstileToken?: unknown;
  website?: unknown; // honeypot: hidden field real people never fill
  team?: { name?: unknown; size?: unknown; category?: unknown; fromUai?: unknown; university?: unknown; city?: unknown; food?: unknown };
  people?: unknown; // leader first, then each member
  heardFrom?: unknown;
  consent?: { shareDetails?: unknown };
};

export type Problem = { status: number; error: string; field?: string };
export type Accepted = { row: Row; teamId: string; teamKey: string; submittedAt: string; leaderEmail: string };

/** What makes two team names "the same": capitals, spaces and punctuation don't count, so
 *  "Night Owls", "night  owls" and "Night-Owls!" are one name. */
export function teamKey(name: string): string {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

// ---------- cleaning ----------

const CONTROL = /[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁠-⁩﻿]/g;

/** Plain, single-line text: no control or invisible characters, no "|" (it separates people
 *  in the members cell), collapsed spaces. Non-strings become "". */
export function clean(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v.normalize('NFC').replace(CONTROL, ' ').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
}

/** Excel treats a cell starting with = + - @ (or tab/CR, or their full-width forms) as a formula.
 *  Prefixing an apostrophe makes Excel keep it as plain text. */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r＝＋－＠]/.test(v) ? `'${v}` : v;
}

export function indiaTime(d: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(d);
}

export function makeTeamId(): string {
  const abc = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no lookalike characters
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return 'HK2-' + Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

// ---------- field rules ----------

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const HAS_LETTER = /\p{L}/u;

function text(v: unknown, field: string, label: string, min: number, max: number): string | Problem {
  const s = clean(v);
  if (s.length < min) return { status: 400, field, error: `Please fill in ${label}.` };
  if (s.length > max) return { status: 400, field, error: `${label[0].toUpperCase() + label.slice(1)} is too long (${max} characters at most).` };
  return s;
}

export function validateTeamName(value: unknown): { name: string; key: string } | Problem {
  const name = text(value, 'teamName', 'the team name', 2, 40);
  if (isProblem(name)) return name;
  const key = teamKey(name);
  if (key.length < 2) return { status: 400, field: 'teamName', error: 'Please use a team name with at least two letters or numbers.' };
  return { name, key };
}
function name(v: unknown, field: string, label: string): string | Problem {
  const s = text(v, field, label, 2, 80);
  if (typeof s === 'string' && !HAS_LETTER.test(s)) return { status: 400, field, error: `Please enter a real name for ${label.replace(/^the /, '')}.` };
  return s;
}
function email(v: unknown, field: string, who: string): string | Problem {
  const s = clean(v).toLowerCase();
  if (!s) return { status: 400, field, error: `Please fill in ${who}'s email.` };
  if (s.length > 120 || !EMAIL.test(s)) return { status: 400, field, error: `${who}'s email doesn't look right.` };
  return s;
}
function phone(v: unknown, field: string, who: string): string | Problem {
  const s = clean(v).replace(/[\s\-().]/g, '');
  if (!/^\+?\d{10,15}$/.test(s)) return { status: 400, field, error: `${who}'s WhatsApp number should have 10 to 15 digits.` };
  return s;
}
function oneOf(v: unknown, list: readonly string[], field: string, error: string): string | Problem {
  const s = clean(v);
  return list.includes(s) ? s : { status: 400, field, error };
}
const isProblem = (x: unknown): x is Problem => typeof x === 'object' && x !== null && 'status' in x;

// ---------- the check ----------

export function validate(input: unknown, now: Date): Accepted | Problem {
  const opens = new Date(event.registration.opens).getTime();
  const closes = new Date(event.registration.closes).getTime();
  if (now.getTime() < opens) return { status: 403, error: `Registrations open on ${event.registration.opensLabel}.` };
  if (now.getTime() > closes) return { status: 403, error: `Registrations closed on ${event.registration.closesLabel}.` };

  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { status: 400, error: 'The registration was empty or malformed.' };
  const s = input as Submission;
  if (clean(s.website)) return { status: 400, error: 'Something went wrong. Refresh the page and try again.' };

  const t = (typeof s.team === 'object' && s.team) ? s.team : {};
  const validatedName = validateTeamName(t.name);
  if ('status' in validatedName) return validatedName;
  const { name: teamName, key } = validatedName;
  const size = Number(clean(t.size));
  if (!Number.isInteger(size) || size < event.teamMin || size > event.teamMax) return { status: 400, field: 'teamSize', error: `Teams have ${event.teamMin} to ${event.teamMax} members.` };
  // Accept submissions from tabs opened before the theme names changed.
  const themeName = clean(t.category).replace(/ India$/, ' Bharat');
  const category = oneOf(themeName, CATEGORIES, 'track', 'Please choose a theme.'); if (isProblem(category)) return category;
  const fromUai = oneOf(t.fromUai, ['Yes', 'No'], 'fromUai', `Please say whether your team is from ${event.university}.`); if (isProblem(fromUai)) return fromUai;
  const university = fromUai === 'Yes' ? 'Universal AI University' : text(t.university, 'university', 'your college or university', 2, 120);
  if (isProblem(university)) return university;
  let college = university;
  // Older UAI form submissions had no city field. New forms always send it.
  if (fromUai === 'No' || clean(t.city)) {
    const city = text(t.city, 'city', 'your city', 2, 60); if (isProblem(city)) return city;
    college = `${university}, ${city}`;
  }
  // Earlier forms may still be open in a participant's browser.
  const shortForm = s.version === 2;
  const food = shortForm ? '' : oneOf(t.food, ['Yes', 'No'], 'food', 'Please say whether your team wants food.');
  if (isProblem(food)) return food;

  if (!Array.isArray(s.people) || s.people.length !== size) return { status: 400, field: 'teamSize', error: `Please fill in the details of all ${size} team members.` };
  const people: Person[] = [];
  for (let i = 0; i < s.people.length; i++) {
    const raw = s.people[i];
    const p = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    const pre = i === 0 ? 'leader' : `m${i + 1}`;
    const who = i === 0 ? 'the team leader' : `member ${i + 1}`;
    const Who = i === 0 ? 'The team leader' : `Member ${i + 1}`;
    const n = name(p.name, `${pre}Name`, who); if (isProblem(n)) return n;
    if (shortForm && i > 0) {
      people.push({ name: n, email: '', phone: '', course: '', year: '', diet: '' });
      continue;
    }
    const e = email(p.email, `${pre}Email`, Who); if (isProblem(e)) return e;
    const ph = phone(p.phone, `${pre}Phone`, Who); if (isProblem(ph)) return ph;
    const c = text(p.course, `${pre}Course`, `${who}'s course`, 2, 60); if (isProblem(c)) return c;
    const y = oneOf(p.year, years, `${pre}Year`, `Please choose ${who}'s year.`); if (isProblem(y)) return y;
    let d = '';
    if (food === 'Yes') { const dd = oneOf(p.diet, diets, `${pre}Diet`, `Please choose ${who}'s food preference.`); if (isProblem(dd)) return dd; d = dd; }
    people.push({ name: n, email: e, phone: ph, course: c, year: y, diet: d });
  }
  const emails = people.map((p) => p.email).filter(Boolean);
  if (new Set(emails).size !== emails.length) return { status: 400, error: 'Two people in the team have the same email. Each member needs their own email address.' };
  const phones = people.map((p) => p.phone.replace(/^\+?91(?=\d{10}$)/, '')).filter(Boolean);
  if (new Set(phones).size !== phones.length) return { status: 400, error: 'Two people in the team have the same WhatsApp number. Each member needs their own number.' };

  const heard = clean(s.heardFrom) === '' ? '' : oneOf(s.heardFrom, heardFromOptions, 'heardFrom', 'Please choose how you heard about Hawkathon, or leave it blank.');
  if (isProblem(heard)) return heard;

  const c = (typeof s.consent === 'object' && s.consent) ? s.consent : {};
  if (c.shareDetails !== true) return { status: 400, field: 'consentShare', error: 'Please confirm every team member agreed to share their details.' };

  // Everything checked. Build the row; every cell goes through safeCell.
  const teamId = makeTeamId();
  const submittedAt = indiaTime(now);
  const line = (p: Person, i: number) =>
    [`${i + 1}. ${p.name}${i === 0 ? ' (leader)' : ''}`, p.email, p.phone, [p.course, p.year].filter(Boolean).join(', '), p.diet].filter(Boolean).join(' | ');
  const counts: Record<string, number> = {};
  for (const p of people) if (p.diet) counts[p.diet] = (counts[p.diet] ?? 0) + 1;
  const leader = people[0];
  const row: Row = {
    submittedAt,
    teamId,
    teamName,
    teamSize: String(size),
    category,
    college,
    round1: fromUai === 'Yes' ? 'On campus' : 'Online',
    leaderName: leader.name,
    leaderEmail: leader.email,
    leaderPhone: leader.phone,
    members: people.map(line).join('\n'),
    food: shortForm ? 'At finalist confirmation' : food === 'Yes' ? `Yes (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')})` : 'No',
    consent: 'Yes: all members agreed to share their details',
    heardFrom: heard,
  };
  for (const k of COLUMNS) row[k] = safeCell(row[k]);
  return { row, teamId, teamKey: key, submittedAt, leaderEmail: leader.email };
}
