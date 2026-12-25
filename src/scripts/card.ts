// Renders the downloadable 1080 × 1920 registration card.
import type { Entry } from './register';

const SANS = 'Archivo, system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const INK = '#111836';
const MUTED = '#50597a';
const LIME = '#c4f16b';
const HAWK_POSES = ['/card-hawks/visor.webp', '/card-hawks/point-up.webp', '/card-hawks/wave.webp'];
const THEMES: Record<string, { ink: string; background: string }> = {
  'Inclusive Bharat': { ink: '#253abc', background: '#e4eaff' },
  'Safe Bharat': { ink: '#345626', background: '#e7f2d9' },
  'Smarter Bharat': { ink: '#8b461b', background: '#f8eadb' },
};

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrappedText(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function cardHawk(teamId: string) {
  let hash = 2166136261;
  for (const character of teamId) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return HAWK_POSES[(hash >>> 0) % HAWK_POSES.length];
}

export async function drawCard(canvas: HTMLCanvasElement, entry: Omit<Entry, 'leaderEmail' | 'round1'> & { round1: string }) {
  const width = 1080, height = 1920, edge = 70;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const [, mascot] = await Promise.all([document.fonts.ready, loadImage(cardHawk(entry.teamId))]);
  const hawk = mascot ?? await loadImage('/hawkai-cutout.webp');

  const box = (x: number, y: number, w: number, h: number, radius: number, color: string) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = color;
    ctx.fill();
  };
  const rule = (x: number, y: number, w: number, color = '#dbe2f1') => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, 2);
  };
  const text = (value: string, x: number, y: number, style: string, color: string, maxWidth?: number) => {
    ctx.font = style;
    ctx.fillStyle = color;
    if (maxWidth) ctx.fillText(value, x, y, maxWidth);
    else ctx.fillText(value, x, y);
  };
  const label = (value: string, x: number, y: number, color = MUTED) =>
    text(value, x, y, `500 25px ${MONO}`, color);

  ctx.fillStyle = '#edf1fb';
  ctx.fillRect(0, 0, width, height);
  const banner = ctx.createLinearGradient(10, 0, 1080, 890);
  banner.addColorStop(0, '#111938');
  banner.addColorStop(.58, '#243987');
  banner.addColorStop(1, '#3854c1');
  ctx.fillStyle = banner;
  ctx.fillRect(0, 0, width, 829);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, 829);
  ctx.clip();
  ctx.lineWidth = 2;
  for (const radius of [295, 365, 430]) {
    ctx.beginPath();
    ctx.ellipse(836, 465, radius, radius * .91, -0.21, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(214,231,255,.24)';
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(558, 751);
  ctx.bezierCurveTo(732, 697, 962, 520, 1090, 393);
  ctx.strokeStyle = 'rgba(196,241,107,.65)';
  ctx.lineWidth = 4;
  ctx.stroke();
  const glow = ctx.createRadialGradient(815, 464, 90, 815, 464, 410);
  glow.addColorStop(0, 'rgba(159,201,255,.28)');
  glow.addColorStop(1, 'rgba(159,201,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(430, 50, 650, 779);
  if (hawk) {
    const scale = Math.min(610 / hawk.naturalHeight, 405 / hawk.naturalWidth);
    const mascotWidth = hawk.naturalWidth * scale;
    const mascotHeight = hawk.naturalHeight * scale;
    ctx.shadowColor = 'rgba(8,14,49,.35)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 16;
    ctx.drawImage(hawk, 835 - mascotWidth / 2, 786 - mascotHeight, mascotWidth, mascotHeight);
  }
  ctx.restore();

  text('Hawkathon', edge, 130, `900 72px ${SANS}`, '#fff', 370);
  box(464, 77, 90, 55, 27, LIME);
  text('2.0', 483, 115, `800 31px ${SANS}`, INK);
  rule(edge, 169, 486, 'rgba(239,243,255,.22)');
  box(edge, 228, 430, 58, 29, 'rgba(239,243,255,.14)');
  ctx.beginPath();
  ctx.arc(edge + 32, 257, 9, 0, Math.PI * 2);
  ctx.fillStyle = LIME;
  ctx.fill();
  label('REGISTRATION CONFIRMED', edge + 55, 266, '#fff');
  text('Reimagine', edge, 449, `850 96px ${SANS}`, '#fff', 533);
  text('Bharat', edge, 570, `900 135px ${SANS}`, LIME, 533);
  rule(edge, 626, 85, '#ffac67');
  rule(edge + 85, 626, 85, '#fff');
  rule(edge + 170, 626, 85, LIME);

  const theme = THEMES[entry.track] ?? THEMES['Inclusive Bharat'];
  box(edge, 858, width - 2 * edge, 140, 30, theme.background);
  box(edge + 23, 881, 6, 94, 3, theme.ink);
  label('SELECTED THEME', edge + 58, 910, theme.ink);
  text(entry.track, edge + 58, 970, `850 59px ${SANS}`, theme.ink, 815);

  box(edge, 1024, width - 2 * edge, 678, 32, '#fff');
  const left = edge + 48;
  const contentWidth = width - 2 * left;
  label('TEAM NAME', left, 1107);
  let nameSize = 85;
  let nameLines: string[] = [];
  while (nameSize >= 55) {
    ctx.font = `900 ${nameSize}px ${SANS}`;
    nameLines = wrappedText(ctx, entry.teamName, contentWidth);
    if (nameLines.length <= 2) break;
    nameSize -= 5;
  }
  if (nameLines.length > 2) nameLines = [entry.teamName];
  nameLines.forEach((line, i) => text(line, left, 1190 + i * 78, `900 ${nameSize}px ${SANS}`, INK, contentWidth));
  rule(left, 1303, contentWidth);
  label('TEAM LEADER', left, 1371);
  text(entry.leaderName, left, 1427, `750 42px ${SANS}`, INK, 520);
  label('TEAM SIZE', left + 612, 1371);
  text(`${entry.teamSize} members`, left + 612, 1427, `750 42px ${SANS}`, INK, 230);
  label('COLLEGE / UNIVERSITY', left, 1505);
  ctx.font = `750 38px ${SANS}`;
  const collegeLines = wrappedText(ctx, entry.university, contentWidth);
  const college = collegeLines.length > 3 ? [...collegeLines.slice(0, 2), collegeLines.slice(2).join(' ')] : collegeLines;
  college.forEach((line, i) => text(line, left, 1556 + i * 49, `750 38px ${SANS}`, INK, contentWidth));

  rule(edge, 1748, width - 2 * edge);
  label('TEAM ID', edge, 1805);
  text(entry.teamId, edge, 1865, `800 48px ${SANS}`, INK, 420);
  label('ROUND 1', 636, 1805);
  text(entry.round1 === 'Online' ? 'Online' : 'On campus at UAI', 636, 1865, `800 44px ${SANS}`, INK, 374);
}
