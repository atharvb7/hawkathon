// Everything the Hawkathon page says lives here.
// Theme: "Soar", built on HawkAI's slogan: Soar high, soar far, soar fast, soar strong.
// Dates are rough for now. Change them here and the whole page follows.

export const event = {
  name: 'Hawkathon',
  edition: '2.0',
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
    "Hawkathon 2.0 is Universal AI University's flagship hackathon, now in its second year, run by AI Pulse. Teams of 2 to 5 choose one of three themes: Inclusive India, Safe India or Smarter India. Registrations are open from 21 December to 21 January; the grand finale is at UAI, Karjat in mid February.",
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
  { title: 'Pick a theme', text: 'Choose Inclusive India, Safe India or Smarter India. Each theme has a full brief on this page.' },
  { title: 'Round 1', text: 'Late January, after registrations close. Online for teams from other colleges, on campus for Universal AI University teams.' },
  { title: 'Grand finale', text: 'Mid February. The shortlisted teams meet at UAI, Karjat, to build, present and win.' },
];

// The three themes. Each shows as a box on the page; clicking it opens the full brief.
// The text in `brief` is the official wording, kept exactly as supplied. To change a theme, edit it
// here: the page, the registration form and the server's list of allowed themes all follow.
// (The Excel column for this is still called "category", so the Power Automate flow needs no change.)
export type Theme = {
  id: string;
  num: string;
  name: string;
  tagline: string;
  /** One line for the box on the page. */
  summary: string;
  /** The full brief, one paragraph each. */
  brief: string[];
  /** Quick-scan list of the areas the brief suggests exploring. */
  explore: string[];
};

export const themes: Theme[] = [
  {
    id: 'inclusive',
    num: '01',
    name: 'Inclusive India',
    tagline: 'Intelligence beyond barriers.',
    summary: 'Affordable, accessible technology that empowers rural and underserved communities.',
    brief: [
      'Millions of people across India face challenges in accessing modern technology due to limited internet connectivity, inadequate infrastructure, language barriers, financial constraints and limited digital literacy.',
      'Participants are challenged to develop innovative, affordable and accessible technological solutions that empower rural and underserved communities. The solutions should address real-world challenges while considering limited resources and infrastructure.',
      'Participants are encouraged to explore offline-first applications, on-device AI, local language models, regional language support and resource-efficient technologies that make essential services accessible to everyone, regardless of their location or circumstances.',
    ],
    explore: ['Offline-first applications', 'On-device AI', 'Local language models', 'Regional language support', 'Resource-efficient technologies'],
  },
  {
    id: 'safe',
    num: '02',
    name: 'Safe India',
    tagline: 'Technology that protects lives.',
    summary: 'Solutions that identify risks early, prevent harm and improve emergency response.',
    brief: [
      'Every day, people across India face preventable risks related to road accidents, medical emergencies, unsafe public spaces, natural disasters and inadequate emergency response systems.',
      'Participants are challenged to develop innovative technological solutions that proactively identify risks, prevent accidents, improve emergency response and enhance public health and safety.',
      'Solutions may focus on intelligent monitoring, early warning systems, real-time risk detection, emergency assistance or preventive technologies that help individuals, communities and authorities make timely and informed decisions.',
      'The objective is to create practical solutions that reduce risks, prevent harm and contribute to a safer living environment.',
    ],
    explore: ['Intelligent monitoring', 'Early warning systems', 'Real-time risk detection', 'Emergency assistance', 'Preventive technologies'],
  },
  {
    id: 'smarter',
    num: '03',
    name: 'Smarter India',
    tagline: 'Reinventing everyday systems.',
    summary: 'Intelligent solutions that improve productivity, optimise resources and simplify processes.',
    brief: [
      'Many existing systems across India continue to rely on inefficient processes, repetitive manual tasks, fragmented information and ineffective resource management.',
      'Participants are challenged to identify inefficiencies in everyday life, businesses, public services or infrastructure and develop intelligent technological solutions that improve productivity, optimize resources and simplify existing processes.',
      'Participants are encouraged to explore intelligent automation, autonomous agents, predictive analytics, smart infrastructure and data-driven decision-making to transform conventional systems into more efficient, sustainable and scalable alternatives.',
      'The objective is not simply to digitize existing processes, but to fundamentally improve how they operate.',
    ],
    explore: ['Intelligent automation', 'Autonomous agents', 'Predictive analytics', 'Smart infrastructure', 'Data-driven decision-making'],
  },
];

// What a strong team covers. Advice only; nobody picks a role in the form.
export const roles: { id: 'build' | 'code' | 'design' | 'talk'; name: string; text: string }[] = [
  { id: 'build', name: 'The builder', text: 'Turns the idea into something that really works, whether it is an app, a device or an automation.' },
  { id: 'code', name: 'The coder', text: 'Writes the logic and connects the AI, the data and the app.' },
  { id: 'design', name: 'The designer', text: 'Makes it simple enough for anyone to use in one look, in any language.' },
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
    text: 'Same themes, two venues.',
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
    a: 'Yes. Every theme is about a real problem around us, and a clear idea explained well counts as much as clever code. Teaming up with a senior helps.',
  },
  { q: 'Who can take part?', a: 'Any student from any college or university. UAI teams do Round 1 on campus. Everyone else does Round 1 online.' },
  { q: 'How big can a team be?', a: 'Two to five people. Solo entries are not allowed, so find at least one teammate.' },
  { q: 'Who fills in the registration form?', a: 'Only the team leader. They fill in their own details and the details of every other member, so the team is registered once.' },
  { q: 'When can we register?', a: 'From 21 December to 21 January. After that the form closes.' },
  { q: 'How do we choose a theme?', a: 'Pick the one your team cares about most. Open each theme on this page to read its full brief, then choose it in the registration form. The three themes are Inclusive India, Safe India and Smarter India.' },
  { q: 'What happens in Round 1?', a: 'Every team works on its chosen theme and presents its idea. Detailed instructions go to every registered team after registrations close. The best teams from both venues go to the finale.' },
  { q: 'How do I reach Karjat for the finale?', a: 'The finale is at Universal AI University, Kushivali, Karjat. Karjat is the last stop on the Central line, so any Karjat local from Mumbai gets you there, and long-distance trains from Pune stop there too. Finalists get directions from the station to campus.' },
  { q: 'Who do I contact with a question?', a: 'Email AI Pulse at aipulse@universalai.in, or message @aipulseuai on Instagram.' },
  { q: 'Will there be food?', a: 'Tell us in the form if you want food at the offline rounds and what you eat. That is how we plan the meals.' },
  { q: 'What are the prizes?', a: 'Prizes, judges and the exact dates will be announced soon. Follow AI Pulse on Instagram to hear first.' },
];

export const years = ['1st year', '2nd year', '3rd year', '4th year', '5th year', 'Postgraduate'];
export const diets = ['Veg', 'Non-veg', 'Jain'];
export const heardFromOptions = ['Instagram', 'WhatsApp group', 'A friend', 'Poster on campus', 'AI Pulse newsletter', 'LinkedIn', 'Other'];
