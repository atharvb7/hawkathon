// After registering, every player gets a player card sized for Instagram stories (1080 x 1920):
// HawkAI on a character-select frame, the player's name slammed across, and their squad details.
import type { Entry } from './register';

const C = {
  blue: '#1E3DDB', volt: '#FFE600', lime: '#8FD43A', ink: '#0A0B1E', white: '#FFFFFF', mist: '#DCE0FF',
};

export const TRACK_SHORT: Record<string, string> = {
  'Physical AI': 'Physical AI',
  'Proactive software for untapped businesses': 'Proactive software',
  'Not sure yet': 'Picking soon',
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

/** Condensed, leaning, outlined text, like the page's .slam.outlined style. Returns the size used. */
function slam(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxW: number, fill = C.white) {
  let s = size;
  ctx.font = `${s}px Anton`;
  while (ctx.measureText(text).width > maxW && s > 40) { s -= 4; ctx.font = `${s}px Anton`; }
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.18, 1, 0, 0);
  ctx.lineJoin = 'round';
  ctx.fillStyle = C.ink;
  ctx.fillText(text, s * 0.06, s * 0.06);
  ctx.lineWidth = s * 0.12;
  ctx.strokeStyle = C.ink;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
  return s;
}

function tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, bg = C.volt) {
  ctx.font = '700 30px "Chakra Petch"';
  const w = ctx.measureText(text).width + 40, h = 50;
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.18, 1, 0, 0);
  ctx.fillStyle = bg; ctx.strokeStyle = C.ink; ctx.lineWidth = 5;
  ctx.fillRect(0, 0, w, h); ctx.strokeRect(0, 0, w, h);
  ctx.restore();
  ctx.fillStyle = C.ink;
  ctx.fillText(text, x + 16, y + 36);
}

export async function drawCard(canvas: HTMLCanvasElement, e: Entry) {
  const W = 1080, H = 1920;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  await document.fonts.ready;

  // Sky with rays bursting from behind HawkAI, and the zone ring
  ctx.fillStyle = C.blue; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, 760);
  ctx.fillStyle = 'rgba(255,255,255,.08)';
  for (let a = 0; a < 360; a += 14) {
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.arc(0, 0, 2000, (a * Math.PI) / 180, ((a + 5) * Math.PI) / 180);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.setLineDash([24, 18]); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,.6)';
  ctx.beginPath(); ctx.arc(W / 2, 760, 470, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  // Header
  slam(ctx, 'HAWKATHON', 80, 190, 150, W - 160);
  tag(ctx, 'SEASON 01', 80, 230);

  // HawkAI on the character-select frame
  const fw = 440, fh = 700, fx = (W - fw) / 2 + 30, fy = 330;
  ctx.save();
  ctx.translate(fx, fy);
  ctx.transform(1, 0, -0.1, 1, 0, 0);
  ctx.fillStyle = C.ink; ctx.fillRect(26, 26, fw, fh);
  ctx.fillStyle = C.volt; ctx.fillRect(18, 18, fw, fh);
  const g = ctx.createLinearGradient(0, 0, 0, fh);
  g.addColorStop(0, '#FCFDFD'); g.addColorStop(1, '#F2F6FC');
  ctx.fillStyle = g; ctx.fillRect(0, 0, fw, fh);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, fw, fh); ctx.clip();
  try {
    const img = await loadImage('/hawkai.png');
    const ih = fh * 1.04, iw = ih * (img.width / img.height);
    ctx.transform(1, 0, 0.1, 1, 0, 0);
    ctx.drawImage(img, (fw - iw) / 2 - 30, fh - ih + 6, iw, ih);
  } catch {}
  ctx.restore();
  ctx.lineWidth = 8; ctx.strokeStyle = C.ink; ctx.strokeRect(0, 0, fw, fh);
  ctx.restore();

  // Player block
  const by = fy + fh + 90;
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, by, W, H - by);
  tag(ctx, 'PLAYER READY', 80, by + 50, C.lime);
  const size = slam(ctx, e.fullName.toUpperCase(), 80, by + 230, 150, W - 160, C.volt);

  const rows: [string, string][] = [
    ['FROM', e.university],
    ['LOADOUT', TRACK_SHORT[e.track] ?? e.track],
    ['DROP', e.round1 === 'Online' ? 'Online drop, mid January' : 'Campus drop, mid January'],
    ['SQUAD', e.teamName || 'Solo'],
  ];
  let y = by + 230 + Math.max(40, size * 0.25) + 50;
  for (const [k, v] of rows) {
    ctx.fillStyle = C.lime;
    ctx.font = '700 30px "Chakra Petch"';
    ctx.fillText(k, 80, y);
    ctx.fillStyle = C.white;
    ctx.font = '700 40px "Chakra Petch"';
    ctx.fillText(v, 290, y, W - 370);
    y += 66;
  }

  ctx.fillStyle = C.mist;
  ctx.font = '700 30px "Chakra Petch"';
  ctx.fillText(e.registrationId, 80, H - 80);
  const r = 'FINAL CIRCLE: KARJAT';
  ctx.fillText(r, W - 80 - ctx.measureText(r).width, H - 80);
}
