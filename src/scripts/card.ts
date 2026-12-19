// After registering, the team gets a registration card sized for Instagram stories (1080 x 1920),
// in the site's "Soar" style: cool paper, UAI blue, HawkAI, flight paths, and their details.
import type { Entry } from './register';

const C = {
  bg: '#F4F6FB', paper: '#FFFFFF', ink: '#0B1233', ink2: '#3A4270', muted: '#5B6488',
  blue: '#1E3DDB', blue3: '#0C1A6B', lime: '#86C232', limeInk: '#4C7A12', line: 'rgba(11,18,51,.12)',
};
const SANS = 'Archivo, system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

export const TRACK_SHORT: Record<string, string> = {
  'Physical AI': 'Physical AI',
  'Proactive software for untapped businesses': 'Proactive software',
  'Not sure yet': 'Choosing soon',
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Sets a heavy, wide Archivo font and shrinks it until the text fits maxW. */
function fit(ctx: CanvasRenderingContext2D, text: string, size: number, maxW: number, weight = 900) {
  let s = size;
  const set = () => { ctx.font = `${weight} ${s}px ${SANS}`; (ctx as any).fontStretch = 'ultra-expanded'; };
  set();
  while (ctx.measureText(text).width > maxW && s > 36) { s -= 4; set(); }
  return s;
}

export async function drawCard(canvas: HTMLCanvasElement, e: Entry) {
  const W = 1080, H = 1920, P = 80;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  await document.fonts.ready;

  // Paper and flight paths
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(30,61,219,.22)';
  ctx.setLineDash([4, 18]);
  ctx.beginPath(); ctx.moveTo(-40, 1240); ctx.bezierCurveTo(300, 1180, 520, 880, 760, 820); ctx.bezierCurveTo(940, 770, 1040, 560, 1140, 380); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(134,194,50,.55)';
  ctx.beginPath(); ctx.moveTo(-40, 1340); ctx.bezierCurveTo(360, 1300, 600, 1000, 820, 940); ctx.bezierCurveTo(980, 900, 1060, 720, 1140, 560); ctx.stroke();

  // Header
  ctx.fillStyle = C.lime; ctx.beginPath(); ctx.arc(P + 12, P + 26, 12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.ink; ctx.font = `900 44px ${SANS}`; (ctx as any).fontStretch = 'ultra-expanded';
  ctx.fillText('Hawkathon', P + 40, P + 42);
  ctx.fillStyle = C.muted; ctx.font = `500 26px ${MONO}`; (ctx as any).fontStretch = 'normal';
  const ed = 'UAI · 3.0';
  ctx.fillText(ed, W - P - ctx.measureText(ed).width, P + 38);

  // HawkAI photo card
  const pw = 500, ph = Math.round(pw * 394 / 207), px = (W - pw) / 2, py = 190;
  ctx.save();
  ctx.shadowColor = 'rgba(30,61,219,.22)'; ctx.shadowBlur = 80; ctx.shadowOffsetY = 30;
  roundRect(ctx, px, py, pw, ph, 44); ctx.fillStyle = C.paper; ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 44); ctx.clip();
  try { const img = await loadImage('/hawkai.webp').catch(() => loadImage('/hawkai.png')); ctx.drawImage(img, px, py, pw, ph); } catch {}
  ctx.restore();

  // Track chip over the photo
  const track = TRACK_SHORT[e.track] ?? e.track;
  ctx.font = `800 34px ${SANS}`; (ctx as any).fontStretch = 'normal';
  const cw = Math.max(ctx.measureText(track).width, 150) + 56;
  const cx = px - 60, cy = py + 160;
  ctx.save();
  ctx.shadowColor = 'rgba(11,18,51,.16)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12;
  roundRect(ctx, cx, cy, cw, 112, 26); ctx.fillStyle = C.paper; ctx.fill();
  ctx.restore();
  ctx.fillStyle = C.muted; ctx.font = `500 22px ${MONO}`; ctx.fillText('TRACK', cx + 28, cy + 42);
  ctx.fillStyle = e.track.startsWith('Proactive') ? C.limeInk : C.blue; ctx.font = `800 34px ${SANS}`;
  ctx.fillText(track, cx + 28, cy + 86);

  // Name and details on a white panel
  const by = py + ph + 70;
  roundRect(ctx, P - 20, by, W - 2 * (P - 20), H - by - P + 20, 44);
  ctx.fillStyle = C.paper; ctx.fill();
  ctx.fillStyle = C.blue; ctx.font = `500 26px ${MONO}`; ctx.fillText('TEAM REGISTERED', P + 30, by + 74);
  const team = e.teamName.trim();
  const size = fit(ctx, team, 96, W - 2 * P - 60);
  ctx.fillStyle = C.ink;
  ctx.fillText(team, P + 30, by + 74 + size + 6);

  const rows: [string, string][] = [
    ['LEADER', e.leaderName],
    ['MEMBERS', `${e.teamSize} people`],
    ['FROM', e.university],
    ['ROUND 1', e.round1 === 'Online' ? 'Online' : 'On campus at UAI'],
  ];
  let y = by + 74 + size + 90;
  (ctx as any).fontStretch = 'normal';
  for (const [k, v] of rows) {
    ctx.fillStyle = C.muted; ctx.font = `500 24px ${MONO}`; ctx.fillText(k, P + 30, y);
    ctx.fillStyle = C.ink2; ctx.font = `700 36px ${SANS}`; ctx.fillText(v, P + 250, y + 2, W - 2 * P - 280);
    y += 60;
  }

  // Footer: slogan and ID
  ctx.fillStyle = C.blue; ctx.font = `800 34px ${SANS}`;
  ctx.fillText('Soar high. Soar far.', P + 30, H - P - 52);
  ctx.fillStyle = C.muted; ctx.font = `500 24px ${MONO}`;
  ctx.fillText(e.teamId, W - P - 30 - ctx.measureText(e.teamId).width, H - P - 54);
}
