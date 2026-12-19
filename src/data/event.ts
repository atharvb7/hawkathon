// Everything the Hawkathon page says lives here.
// Theme: "Soar", built on HawkAI's slogan: Soar high, soar far, soar fast, soar strong.
// Dates are rough for now. Change them here and the whole page follows.

export const event = {
  name: 'Hawkathon',
  edition: '3.0',          // third year of Hawkathon
  year: '2027',
  host: 'AI Pulse',
  university: 'Universal AI University',
  place: 'Karjat',
  slogan: ['Soar high.', 'Soar far.', 'Soar fast.', 'Soar strong.'],
  // Registration window (India time). Before it opens or after it closes, the form can't be sent.
  registration: {
    opens: '2026-12-21T00:00:00+05:30',
    closes: '2027-01-21T23:59:59+05:30',
    opensLabel: '21 December',
    closesLabel: '21 January',
  },
  teamMin: 2,
  teamMax: 5,
  pulseSite: 'https://ai-pulse.fridayy.site',
  instagram: 'https://www.instagram.com/aipulseuai/',
  email: 'aipulse@universalai.in',
  address: 'Universal AI University, Kushivali, Karjat',
  description:
    "Hawkathon 3.0 is Universal AI University's flagship hackathon, now in its third year, run by AI Pulse. Teams of 2 to 5, two real-world tracks. Registrations are open from 21 December to 21 January; the grand finale is at UAI, Karjat in mid February.",
};

// Privacy notice shown next to the form. Confirm these with the club before launch.
export const privacy = {
  // Who to contact about your data.
  contact: 'aipulse@universalai.in',
  // How long the registration data is kept.
  keepUntil: 'two months after the grand finale, after which it is deleted',
};

// Registrations are sent to /api/register (api/register.ts), a small server step on Vercel that
// checks everything and then passes the row to the Power Automate flow. The flow's link is a
// server-only secret (REGISTER_FLOW_URL) and never appears in the page. See README.md.

// How it works: a real sequence, so it's numbered on the page.
export const format = [
  { title: 'Form a team', text: 'Two to five people, any year, any college. First-years are welcome. The team leader registers the whole team.' },
  { title: 'Pick a category', text: 'Choose Physical AI or proactive software for untapped businesses, then read its problem statements below.' },
  { title: 'Round 1', text: 'Late January, after registrations close. Online for teams from other colleges, on campus for Universal AI University teams.' },
  { title: 'Grand finale', text: 'Mid February. The shortlisted teams meet at UAI, Karjat, to build, present and win.' },
];

// Problem statement categories (the tracks). Each shows as a box on the page; clicking it opens
// that category's problem statements.
// - To add a problem statement: add { title, text } to a category's `problems` list.
// - To add a category: copy a whole block below, give it a new `id` and `num`, and fill it in.
//   The page lays out any number of categories and alternates their colours.
export type Track = {
  id: string;
  num: string;
  name: string;
  pitch: string;
  short: string;
  plain: string;
  goodFit: string[];
  problems: { title: string; text: string }[];
  youCould: string;
};

export const tracks: Track[] = [
  {
    id: 'physical',
    num: '01',
    name: 'Physical AI',
    pitch: 'AI that gets off the screen.',
    short: 'Make something that sees, senses or moves in the real world: cameras, sensors, motors, small robots.',
    plain:
      'Most AI lives inside a phone or a laptop. Physical AI can see, hear and move things in the real world, using a camera, a sensor, a motor or a small robot. Spot a real-world problem and make something that notices it and does something about it.',
    goodFit: ['Sensors and boards', 'Cameras and vision', 'Testing in the real world'],
    problems: [
      { title: 'The canteen queue', text: 'A camera that counts the people waiting and tells everyone the best time to go for lunch.' },
      { title: 'The thirsty plant', text: 'A small device that checks the soil, waters the plant only when it needs it, and tells you why.' },
      { title: 'The confusing bin', text: 'A dustbin that looks at what you throw away and sorts it into wet and dry waste by itself.' },
    ],
    youCould: 'No robot? No problem. An ESP32, an Arduino, a phone camera or even a simulation is enough to show it working.',
  },
  {
    id: 'proactive',
    num: '02',
    name: 'Proactive software for untapped businesses',
    pitch: "Software that doesn't wait to be opened.",
    short: 'Software that works on its own for kirana shops, tailors, farmers and other businesses software never reached.',
    plain:
      "Normal apps wait for you to open them, tap around and type things in. The kirana store owner, the tailor, the tiffin aunty and the farmer have no time for that, so software never really worked for them. Make software that does the work on its own: it notices what's happening, then acts or reminds them, often right inside WhatsApp.",
    goodFit: ['Coding and automation', 'WhatsApp and chat bots', 'Talking to real users'],
    problems: [
      { title: 'The kirana shop', text: "Notices which items are running low and drafts tomorrow's order to the supplier, ready to send." },
      { title: 'The tailor', text: 'Messages customers when their clothes are ready and gently reminds them about pending payments.' },
      { title: 'The farmer', text: 'Sends a voice note in Marathi when rain is coming or when the mandi price is good enough to sell.' },
    ],
    youCould: "You don't need a big app. A WhatsApp bot, a simple web page or a smart spreadsheet can be the whole product.",
  },
];

// What a strong team covers. Advice only; nobody picks a role in the form.
export const roles: { id: 'build' | 'code' | 'design' | 'talk'; name: string; text: string }[] = [
  { id: 'build', name: 'The builder', text: 'Wires up sensors, boards and motors so the idea actually works in the real world.' },
  { id: 'code', name: 'The coder', text: 'Writes the logic and connects the AI, the data and the app.' },
  { id: 'design', name: 'The designer', text: 'Makes it simple enough for a shopkeeper or a farmer to use in one look.' },
  { id: 'talk', name: 'The storyteller', text: 'Talks to real users, then presents the idea so the judges remember it.' },
];

export type Stage = {
  when: string;
  title: string;
  text: string;
  now?: boolean;
  split?: { title: string; text: string }[];
  final?: boolean;
};

// Round 1 and the shortlist are rough until the exact dates are fixed.
export const timeline: Stage[] = [
  { when: '21 December', title: 'Registrations open', text: 'The team leader registers the whole team, with every member’s details.', now: true },
  { when: '21 January', title: 'Registrations close', text: 'The exact Round 1 date and instructions are sent to every registered team.' },
  {
    when: 'Late January',
    title: 'Round 1',
    text: 'Same problems, two venues.',
    split: [
      { title: 'Online', text: 'Students from other colleges' },
      { title: 'On campus', text: 'Universal AI University students' },
    ],
  },
  { when: 'Early February', title: 'Shortlist', text: 'The strongest teams from both venues move on to the finale.' },
  { when: 'Mid February', title: 'Grand finale', text: 'Offline at Universal AI University, Kushivali, Karjat.', final: true },
];

export const faq: { q: string; a: string }[] = [
  {
    q: "I'm in first year and I've barely coded. Can I take part?",
    a: 'Yes. The problems are written so a first-year can understand them, and a clear idea explained well counts as much as clever code. Teaming up with a senior helps.',
  },
  { q: 'Who can take part?', a: 'Any student from any college or university. UAI teams do Round 1 on campus. Everyone else does Round 1 online.' },
  { q: 'How big can a team be?', a: 'Two to five people. Solo entries are not allowed, so find at least one teammate.' },
  { q: 'Who fills in the registration form?', a: 'Only the team leader. They fill in their own details and the details of every other member, so the team is registered once.' },
  { q: 'When can we register?', a: 'From 21 December to 21 January. After that the form closes.' },
  { q: 'Do I need hardware for the Physical AI track?', a: 'Not necessarily. A phone camera, a cheap microcontroller or a simulation is enough to show your idea working.' },
  { q: 'What happens in Round 1?', a: 'You get the problem statements and a fixed time to work on one and present your idea. The best teams from both venues go to the finale.' },
  { q: 'How do I reach Karjat for the finale?', a: 'The finale is at Universal AI University, Kushivali, Karjat. Karjat is the last stop on the Central line, so any Karjat local from Mumbai gets you there, and long-distance trains from Pune stop there too. Finalists get directions from the station to campus.' },
  { q: 'Who do I contact with a question?', a: 'Email AI Pulse at aipulse@universalai.in, or message @aipulseuai on Instagram.' },
  { q: 'Will there be food?', a: 'Tell us in the form if you want food at the offline rounds and what you eat. That is how we plan the meals.' },
  { q: 'What are the prizes?', a: 'Prizes, judges and the exact dates will be announced soon. Follow AI Pulse on Instagram to hear first.' },
];

export const years = ['1st year', '2nd year', '3rd year', '4th year', '5th year', 'Postgraduate'];
export const diets = ['Veg', 'Non-veg', 'Jain'];
export const heardFromOptions = ['Instagram', 'WhatsApp group', 'A friend', 'Poster on campus', 'AI Pulse newsletter', 'LinkedIn', 'Other'];
