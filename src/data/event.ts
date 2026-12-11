// Everything the Hawkathon page says lives here. Theme: a battle royale with the hawk as the mascot.
// Squads drop in for Round 1, the zone closes at the shortlist, and the final circle is the finale at UAI.
// Dates are rough for now. Change them here and the whole page follows.

export const event = {
  name: 'Hawkathon',
  season: 'Season 01',
  host: 'AI Pulse',
  university: 'Universal AI University',
  place: 'Karjat',
  // Used for the "Drop in N days" countdown.
  round1Date: '2027-01-15T09:00:00+05:30',
  pulseSite: 'https://ai-pulse.fridayy.site',
  instagram: 'https://www.instagram.com/aipulseuai/',
  description:
    "Hawkathon is Universal AI University's flagship hackathon, run by AI Pulse. Squads of up to 4, two loadouts, Round 1 in mid January and the final circle at UAI, Karjat in mid February. Ready up.",
};

// Registrations are POSTed as JSON to this URL (a Power Automate flow that adds a row
// to the Excel sheet). Set PUBLIC_REGISTER_URL in a .env file. See README.md.
export const registerUrl: string = import.meta.env.PUBLIC_REGISTER_URL ?? '';

// How the match works: a real sequence, so it's numbered on the page.
export const match = [
  { title: 'Squad up', text: 'Teams of 1 to 4. Any year, any college. First-years are welcome.' },
  { title: 'Pick a loadout', text: 'Choose one of the two tracks: Physical AI or proactive software.' },
  { title: 'Drop in', text: 'Round 1 in mid January. Online for other colleges, on campus for UAI students.' },
  { title: 'Win the final circle', text: 'The best squads meet at UAI, Karjat, in mid February.' },
];

export type Track = {
  id: 'physical' | 'proactive';
  slot: string;
  name: string;
  pitch: string;
  plain: string;
  stats: { label: string; value: number }[];
  missions: { title: string; text: string }[];
  youCould: string;
};

export const tracks: Track[] = [
  {
    id: 'physical',
    slot: 'Loadout 01',
    name: 'Physical AI',
    pitch: 'AI that gets off the screen.',
    plain:
      'Most AI lives inside a phone or a laptop. Physical AI can see, hear and move things in the real world, using a camera, a sensor, a motor or a small robot. Spot a real-world problem and make something that notices it and does something about it.',
    stats: [
      { label: 'Hardware', value: 3 },
      { label: 'Coding', value: 2 },
      { label: 'Real-world testing', value: 4 },
    ],
    missions: [
      { title: 'The canteen queue', text: 'A camera that counts the people waiting and tells everyone the best time to go for lunch.' },
      { title: 'The thirsty plant', text: 'A small device that checks the soil, waters the plant only when it needs it, and tells you why.' },
      { title: 'The confusing bin', text: 'A dustbin that looks at what you throw away and sorts it into wet and dry waste by itself.' },
    ],
    youCould: 'No robot? No problem. An ESP32, an Arduino, a phone camera or even a simulation is enough to show it working.',
  },
  {
    id: 'proactive',
    slot: 'Loadout 02',
    name: 'Proactive software for untapped businesses',
    pitch: "Software that doesn't wait to be opened.",
    plain:
      "Normal apps wait for you to open them, tap around and type things in. The kirana store owner, the tailor, the tiffin aunty and the farmer have no time for that, so software never really worked for them. Make software that does the work on its own: it notices what's happening, then acts or reminds them, often right inside WhatsApp.",
    stats: [
      { label: 'Hardware', value: 1 },
      { label: 'Coding', value: 3 },
      { label: 'Talking to real users', value: 4 },
    ],
    missions: [
      { title: 'The kirana shop', text: "Notices which items are running low and drafts tomorrow's order to the supplier, ready to send." },
      { title: 'The tailor', text: 'Messages customers when their clothes are ready and gently reminds them about pending payments.' },
      { title: 'The farmer', text: 'Sends a voice note in Marathi when rain is coming or when the mandi price is good enough to sell.' },
    ],
    youCould: "You don't need a big app. A WhatsApp bot, a simple web page or a smart spreadsheet can be the whole product.",
  },
];

// The map: the zone shrinks from registrations to the final circle.
export type Zone = {
  when: string;
  tag: string;
  title: string;
  text: string;
  now?: boolean;
  split?: { title: string; text: string }[];
  final?: boolean;
};

export const zones: Zone[] = [
  { when: 'Now', tag: 'Lobby open', title: 'Registrations open', text: 'Every squad member registers on their own, using the same squad name.', now: true },
  { when: 'Early January', tag: 'Lobby closes', title: 'Registrations close', text: 'Problem statements and the exact Round 1 date land in your inbox and WhatsApp.' },
  {
    when: 'Mid January',
    tag: 'Zone 1',
    title: 'Round 1: the drop',
    text: 'Same problems, two drop points. Where you play depends on your college.',
    split: [
      { title: 'Online drop', text: 'Students from other colleges play from wherever they are.' },
      { title: 'Campus drop', text: 'Universal AI University students play offline at UAI.' },
    ],
  },
  { when: 'Late January', tag: 'Zone 2', title: 'Shortlist announced', text: 'The zone closes. The best squads from both drops move on to the finale.' },
  { when: 'Mid February', tag: 'Final circle', title: 'Grand finale at Karjat', text: 'Every shortlisted squad meets offline at Universal AI University. Build, present, take the crown.', final: true },
];

export const faq: { q: string; a: string }[] = [
  {
    q: "I'm in first year and I've barely coded. Can I play?",
    a: 'Yes. The problems are written so a first-year can understand them, and a clear idea explained well counts as much as clever code. Squad up with a senior if you like.',
  },
  { q: 'Who can take part?', a: 'Any student from any college or university. UAI students play Round 1 on campus. Everyone else plays Round 1 online.' },
  { q: 'How big can a squad be?', a: 'One to four people. Every squad member registers on their own using exactly the same squad name, so we can group you.' },
  { q: 'Do I need hardware for the Physical AI loadout?', a: 'Not necessarily. A phone camera, a cheap microcontroller or a simulation is enough to show your idea working.' },
  { q: 'What happens in Round 1?', a: 'You get the problem statements and a fixed time to work on one and show your idea. The best squads from the online and campus drops go to the finale.' },
  { q: 'How do I reach Karjat for the finale?', a: 'Karjat is the last stop on the Central line, so any Karjat local from Mumbai gets you there, and long-distance trains from Pune stop there too. Finalists get directions to campus.' },
  { q: 'Will there be food?', a: 'Tell us in the form if you want food at the offline rounds and what you eat. That is how we plan the meals.' },
  { q: 'What are the prizes?', a: 'Prizes, judges and the exact dates drop soon. Follow AI Pulse on Instagram to hear it first.' },
];

export const years = ['1st year', '2nd year', '3rd year', '4th year', '5th year', 'Postgraduate'];

// Squad select: four original characters, one per skill a squad needs. Purely for flavour and
// advice; nobody has to pick a role in the form.
export const squad: { id: 'bolt' | 'byte' | 'pixel' | 'echo'; name: string; role: string; ability: string; gear: string }[] = [
  { id: 'bolt', name: 'Bolt', role: 'The Builder', gear: 'Hard hat', ability: 'Makes it real. Wires up sensors, boards and motors so the idea actually moves.' },
  { id: 'byte', name: 'Byte', role: 'The Coder', gear: 'Headset', ability: 'Writes the logic. Connects the AI, the data and the app so it all works together.' },
  { id: 'pixel', name: 'Pixel', role: 'The Designer', gear: 'Backwards cap', ability: 'Makes it easy. Designs screens a shopkeeper or a farmer understands in one look.' },
  { id: 'echo', name: 'Echo', role: 'The Talker', gear: 'Bandana', ability: 'Talks to real users, then pitches the idea so the judges remember it.' },
];

// The match feed: game-style one-liners that are all true facts about the event.
export const feed: { who: string; what: string }[] = [
  { who: 'HawkAI', what: 'started the match' },
  { who: 'Lobby', what: 'is open. Registrations are live' },
  { who: 'Squads', what: 'of 1 to 4 allowed' },
  { who: 'Loadout 01', what: 'unlocked: Physical AI' },
  { who: 'Loadout 02', what: 'unlocked: Proactive software' },
  { who: 'First-years', what: 'are welcome in every squad' },
  { who: 'Zone 1', what: 'drops in mid January' },
  { who: 'Final circle', what: 'UAI, Karjat, mid February' },
];
