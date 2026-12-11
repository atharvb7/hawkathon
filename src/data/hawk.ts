// Hawk artwork, as plain SVG strings so the page can inline them and canvases can draw them.
// - HAWK_EMBLEM: a small HawkAI-coloured emblem for the nav, footer and favicon.
// - squadHawk(): the four original squad characters (Bolt, Byte, Pixel, Echo), each the same
//   esports-style hawk head in its own colours with its own gear.

type Palette = { head: string; cap: string; blade1: string; blade2: string; blade3: string; detail: string };

const INK = '#0A0B1E';

function head(p: Palette) {
  return `
    <path fill="${p.blade1}" d="M232 76 L22 34 L150 130 Z"/>
    <path fill="${p.blade2}" d="M196 126 L4 150 L160 186 Z"/>
    <path fill="${p.blade3}" d="M178 186 L30 272 L196 236 Z"/>
    <path fill="${p.head}" d="M300 60 L206 64 L146 112 L128 196 L156 256 L112 338 L170 302 L186 344 L222 290 L262 300 L292 232 L334 150 Z"/>
    <path fill="${p.cap}" d="M300 60 L206 64 L146 112 L138 150 L210 114 L328 112 Z"/>
    <path fill="${p.detail}" stroke-width="6" d="M150 210 L200 226 L162 240 Z M168 262 L214 268 L186 284 Z"/>
    <path fill="#FFE600" d="M292 60 L338 62 C378 70 400 108 396 158 C392 198 372 226 346 240 C354 214 350 198 334 192 L298 190 L326 148 Z"/>
    <path fill="${INK}" stroke-width="6" d="M346 240 C354 214 350 198 334 192 L362 190 C374 208 366 228 346 240 Z"/>
    <path fill="none" stroke-width="7" d="M326 148 L374 164"/>
    <path fill="${INK}" d="M240 166 L274 164 L246 220 L230 212 Z"/>
    <path fill="#FFE600" d="M234 128 L306 118 L296 148 L246 152 Z"/>
    <circle cx="280" cy="134" r="9" fill="${INK}" stroke="none"/>
    <path fill="${INK}" d="M200 110 L330 92 L318 118 L226 134 Z"/>`;
}

function svg(body: string, label: string, viewBox = '0 0 400 360') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${label}"><g stroke="${INK}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
}

export const HAWK_EMBLEM = svg(
  head({ head: '#8FD43A', cap: '#1E3DDB', blade1: '#1E3DDB', blade2: '#5FA82A', blade3: '#1E3DDB', detail: '#5FA82A' }),
  'Hawkathon hawk',
);

// Gear, drawn on top of the head. The viewBox is extended upward (-60) so hats fit.
const GEAR = {
  // Hard hat with a ridge and a brim
  bolt: `
    <path fill="#FFE600" d="M146 100 C150 22 300 -8 322 76 Z"/>
    <path fill="none" stroke-width="7" d="M236 18 C246 40 250 62 250 84"/>
    <path fill="#FFE600" d="M118 104 L344 70 L350 92 L122 124 Z"/>
    <circle cx="196" cy="62" r="12" fill="#FF4A1C"/>`,
  // Over-ear headset with a mic boom reaching to the beak
  byte: `
    <path fill="none" stroke-width="30" d="M160 124 C150 10 300 -12 310 70"/>
    <path fill="none" stroke="#8FD43A" stroke-width="12" d="M160 124 C150 10 300 -12 310 70"/>
    <rect x="140" y="118" width="64" height="86" rx="18" fill="#1E3DDB"/>
    <rect x="156" y="136" width="32" height="50" rx="10" fill="#8FD43A" stroke-width="6"/>
    <path fill="none" stroke-width="10" d="M190 196 C226 252 286 248 312 226"/>
    <rect x="300" y="210" width="34" height="26" rx="10" fill="#FFE600"/>`,
  // Backwards cap with the brim pointing back
  pixel: `
    <path fill="#FFE600" d="M148 104 C152 30 288 8 320 80 Z"/>
    <path fill="#FFE600" d="M170 84 L60 46 L58 72 L156 108 Z"/>
    <path fill="none" stroke-width="7" d="M232 24 L240 88"/>
    <circle cx="236" cy="22" r="10" fill="#8A2BFF"/>`,
  // Bandana across the forehead with the knot tails flying back
  echo: `
    <path fill="#FF3B3B" d="M138 104 L326 82 L330 112 L140 136 Z"/>
    <path fill="#FF3B3B" d="M150 110 L84 84 L96 118 Z"/>
    <path fill="#FF3B3B" d="M150 124 L78 150 L112 156 Z"/>
    <circle cx="200" cy="114" r="5" fill="#FFFFFF" stroke="none"/><circle cx="246" cy="108" r="5" fill="#FFFFFF" stroke="none"/><circle cx="292" cy="102" r="5" fill="#FFFFFF" stroke="none"/>`,
};

const PALETTES: Record<keyof typeof GEAR, Palette> = {
  bolt: { head: '#FFB020', cap: '#FF4A1C', blade1: '#FF4A1C', blade2: '#FFE600', blade3: '#FF4A1C', detail: '#FF8A1F' },
  byte: { head: '#46E3FF', cap: '#1E3DDB', blade1: '#1E3DDB', blade2: '#8FD43A', blade3: '#1E3DDB', detail: '#1FB5D9' },
  pixel: { head: '#FF6FD0', cap: '#8A2BFF', blade1: '#8A2BFF', blade2: '#FFE600', blade3: '#8A2BFF', detail: '#E04BB4' },
  echo: { head: '#FFFFFF', cap: '#FF3B3B', blade1: '#FF3B3B', blade2: '#0A0B1E', blade3: '#FF3B3B', detail: '#DCE0FF' },
};

export type SquadId = keyof typeof GEAR;

export function squadHawk(id: SquadId, label: string) {
  return svg(head(PALETTES[id]) + GEAR[id], label, '0 -60 400 420');
}
