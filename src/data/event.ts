// Everything the Hawkathon page says lives here.
const registration = {
  opens: '2026-12-25T00:00:00+05:30',
  closes: '2027-01-21T23:59:59+05:30',
  opensLabel: '25 December',
  closesLabel: '21 January',
};
const registrationDates = `${registration.opensLabel} to ${registration.closesLabel}`;
const finale = { dates: '17–18 February', duration: '24 hours', teamsPerTheme: 14, fee: '₹500' };

export const event = {
  name: 'Hawkathon',
  edition: '2.0',
  year: '2027',
  host: 'Ai Pulse',
  university: 'Universal Ai University',
  place: 'Karjat',
  slogan: ['Soar high.', 'Soar far.', 'Soar fast.', 'Soar strong.'],
  theme: 'Reimagine Bharat',
  prizePool: '₹1,00,000+',
  registration,
  registrationDates,
  finale,
  teamMin: 2,
  teamMax: 5,
  pulseSite: 'https://ai-pulse.fridayy.site',
  instagram: 'https://www.instagram.com/aipulseuai/',
  email: 'aipulse@universalai.in',
  address: 'Universal Ai University, Kushivali, Karjat',
  description:
    `Reimagine Bharat at Hawkathon 2.0, Universal Ai University's flagship hackathon. Teams of 2 to 5 choose Inclusive Bharat, Safe Bharat or Smarter Bharat. Register from ${registrationDates}. The 24-hour Grand Finale takes place on ${finale.dates} 2027 in Karjat.`,
};

export const sponsorship = {
  deadline: '15 January 2027',
  contact: 'Tejas Adhiya, President of Ai Pulse',
  benefits: [
    { title: 'Brand visibility', text: 'Feature on the event website, social channels and campus materials, with placement based on your package.' },
    { title: 'Meet student builders', text: 'Connect with teams for internships, hiring and mentorship.' },
    { title: 'Put your product to work', text: 'Give students tools or credits to build with during the hackathon.' },
  ],
  packages: ['Title', 'Powered By', 'Diamond', 'Gold', 'Silver'],
};

// Privacy notice shown next to the form. Confirm these with the club before launch.
export const privacy = {
  // Who to contact about your data.
  contact: 'aipulse@universalai.in',
  // How long the registration data is kept.
  keepUntil: 'two months after the grand finale, after which it is deleted',
};

export const roundOneRequirements = [
  'Problem statement',
  'Solution description',
  'PPT or PDF deck',
  'GitHub repository link',
  'Demo video (2–3 minutes)',
  'Live project link (optional, gives your team an advantage)',
] as const;

// Registrations are sent to /api/register (api/register.ts), a small server step on Vercel that
// checks everything and then passes the row to the Power Automate flow. The flow's link is a
// server-only secret (REGISTER_FLOW_URL) and never appears in the page. See README.md.

// How it works: a real sequence, so it's numbered on the page.
export const format = [
  { title: 'Form a team', text: 'Two to five people, any year, any college. First-years are welcome. The team leader registers the whole team.' },
  { title: 'Pick a theme', text: 'Choose Inclusive Bharat, Safe Bharat or Smarter Bharat. Each theme has a full brief on this page.' },
  { title: 'Round 1', text: `Free for every team. Prepare your submission for your chosen theme. The top ${finale.teamsPerTheme} teams from each theme qualify for the Grand Finale.`, submissionLink: true },
  { title: 'Grand Finale', text: `${finale.dates} ${event.year}. Finalists build and present at a 24-hour hackathon in Karjat. The participation fee is ${finale.fee} per qualifying team.` },
];

// The three themes. Each shows as a box on the page; clicking it opens the full brief.
// The page, the registration form and the server's list of allowed themes share this data.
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
    name: 'Inclusive Bharat',
    tagline: 'Intelligence beyond barriers.',
    summary: 'Affordable, accessible technology that empowers rural and underserved communities.',
    brief: [
      'Millions of people across Bharat face challenges in accessing modern technology due to limited internet connectivity, inadequate infrastructure, language barriers, financial constraints and limited digital literacy.',
      'Participants are challenged to develop innovative, affordable and accessible technological solutions that empower rural and underserved communities. The solutions should address real-world challenges while considering limited resources and infrastructure.',
      'Participants are encouraged to explore offline-first applications, on-device Ai, local language models, regional language support and resource-efficient technologies that make essential services accessible to everyone, regardless of their location or circumstances.',
    ],
    explore: ['Offline-first applications', 'On-device Ai', 'Local language models', 'Regional language support', 'Resource-efficient technologies'],
  },
  {
    id: 'safe',
    num: '02',
    name: 'Safe Bharat',
    tagline: 'Technology that protects lives.',
    summary: 'Solutions that identify risks early, prevent harm and improve emergency response.',
    brief: [
      'Every day, people across Bharat face preventable risks related to road accidents, medical emergencies, unsafe public spaces, natural disasters and inadequate emergency response systems.',
      'Participants are challenged to develop innovative technological solutions that proactively identify risks, prevent accidents, improve emergency response and enhance public health and safety.',
      'Solutions may focus on intelligent monitoring, early warning systems, real-time risk detection, emergency assistance or preventive technologies that help individuals, communities and authorities make timely and informed decisions.',
      'The objective is to create practical solutions that reduce risks, prevent harm and contribute to a safer living environment.',
    ],
    explore: ['Intelligent monitoring', 'Early warning systems', 'Real-time risk detection', 'Emergency assistance', 'Preventive technologies'],
  },
  {
    id: 'smarter',
    num: '03',
    name: 'Smarter Bharat',
    tagline: 'Reinventing everyday systems.',
    summary: 'Intelligent solutions that improve productivity, optimise resources and simplify processes.',
    brief: [
      'Many existing systems across Bharat continue to rely on inefficient processes, repetitive manual tasks, fragmented information and ineffective resource management.',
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
  { id: 'code', name: 'The coder', text: 'Writes the logic and connects the Ai, the data and the app.' },
  { id: 'design', name: 'The designer', text: 'Makes it simple enough for anyone to use in one look, in any language.' },
  { id: 'talk', name: 'The storyteller', text: 'Talks to real users, then presents the idea so the judges remember it.' },
];

export type Stage = {
  when: string;
  title: string;
  text: string;
  now?: boolean;
  split?: { title: string; text: string }[];
  submissionLink?: boolean;
  resultsLink?: boolean;
  final?: boolean;
};

// Round 1 and the shortlist are rough until the exact dates are fixed.
export const timeline: Stage[] = [
  { when: registration.opensLabel, title: 'Registrations open', text: 'The team leader registers the whole team, with every member’s details.', now: true },
  { when: registration.closesLabel, title: 'Registrations close', text: 'The exact Round 1 date and instructions are sent to every registered team.' },
  {
    when: 'Late January',
    title: 'Round 1',
    text: 'Free for all teams. Prepare your submission before the round opens.',
    submissionLink: true,
    split: [
      { title: 'Online', text: 'Students from other colleges' },
      { title: 'On campus', text: 'Universal Ai University students' },
    ],
  },
  { when: 'Early February', title: 'Shortlist', text: `The top ${finale.teamsPerTheme} teams from each theme advance.`, resultsLink: true },
  { when: finale.dates, title: 'Grand Finale', text: `A 24-hour hackathon at ${event.address}. ${finale.fee} per qualifying team.`, final: true },
];

export const faq: { q: string; a: string; list?: readonly string[]; id?: string }[] = [
  {
    q: "I'm in first year and I've barely coded. Can I take part?",
    a: 'Yes. Every theme is about a real problem around us, and a clear idea explained well counts as much as clever code. Teaming up with a senior helps.',
  },
  { q: 'Who can take part?', a: 'Any student from any college or university. UAI teams do Round 1 on campus. Everyone else does Round 1 online.' },
  { q: 'How big can a team be?', a: 'Two to five people. Solo entries are not allowed, so find at least one teammate.' },
  { q: 'Who fills in the registration form?', a: 'Only the team leader. They fill in their own details and the details of every other member, so the team is registered once.' },
  { q: 'When can we register?', a: `From ${registrationDates}. After that the form closes.` },
  { q: 'How do we choose a theme?', a: 'Open the briefs for Inclusive Bharat, Safe Bharat and Smarter Bharat, then choose your theme in the registration form.' },
  { q: 'What happens in Round 1?', a: `Round 1 is completely free. Teams present an idea for their chosen theme. The top ${finale.teamsPerTheme} teams from each theme advance to the Grand Finale. Registered teams receive instructions after registrations close.` },
  { q: 'What do we submit for Round 1?', a: 'Prepare one submission per team for your chosen theme.', list: roundOneRequirements, id: 'round-1-submission' },
  { q: 'When is the Grand Finale, and what does it cost?', a: `Round 2 is a 24-hour hackathon on ${finale.dates} ${event.year} at ${event.address}. Each qualifying team pays a ${finale.fee} participation fee.` },
  { q: 'Is transport provided for the Grand Finale?', a: 'Yes. A shuttle bus will pick up finalists from Karjat railway station and drop them back there after the event.' },
  { q: 'Who do I contact with a question?', a: 'Email Ai Pulse at aipulse@universalai.in, or message @aipulseuai on Instagram.' },
  { q: 'Are meals included?', a: 'Yes, meals are included for finalists. Share your dietary preferences in the registration form so we can plan ahead.' },
  { q: 'What is the prize pool?', a: `The total prize pool is ${event.prizePool} across all three themes.` },
];

export const years = ['1st year', '2nd year', '3rd year', '4th year', '5th year', 'Postgraduate'];
export const diets = ['Veg', 'Jain'];
export const heardFromOptions = ['Instagram', 'WhatsApp group', 'A friend', 'Poster on campus', 'AI Pulse newsletter', 'LinkedIn', 'Other'];
