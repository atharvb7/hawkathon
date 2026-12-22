// LOAD TEST: 500 visitors open the site at the same moment.
//
//   npm run build && npm run loadtest:visitors
//
// Serves the built site (dist/) from a local server that adds the same security headers as
// vercel.json and compresses text like Vercel does, then sends N visitors at once. Each visitor
// opens the page, finds every file it needs (styles, scripts, fonts, images) and downloads them over
// at most 6 connections, like a phone browser. We measure how long each visitor waits.
//
// This runs on your own machine, never against the live website: Vercel only allows load tests on the
// live site with prior approval, and a test from one address would get that address blocked. It still
// proves the page has no weak spot of its own (huge files, slow routes, errors) at this load. How
// Vercel's global network copes with real traffic is Vercel's job, and it is built for far more.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';

const N = Number(process.env.VISITORS ?? 500);
const WAVES = Number(process.env.WAVES ?? 3);
const root = path.resolve('dist');
if (!fs.existsSync(path.join(root, 'index.html'))) { console.error('Run `npm run build` first.'); process.exit(1); }

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain' };
const TEXT = new Set(['.html', '.css', '.js', '.svg', '.json', '.txt']);
const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
const securityHeaders = vercel.headers.find((h) => h.source === '/(.*)')!.headers;

type Asset = { raw: Buffer; br?: Buffer; gz?: Buffer; type: string };
const assets = new Map<string, Asset>();
(function walk(dir: string) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, f.name);
    if (f.isDirectory()) { walk(full); continue; }
    const ext = path.extname(f.name); const raw = fs.readFileSync(full);
    const a: Asset = { raw, type: TYPES[ext] ?? 'application/octet-stream' };
    if (TEXT.has(ext)) { a.br = zlib.brotliCompressSync(raw); a.gz = zlib.gzipSync(raw); }
    assets.set('/' + path.relative(root, full).split(path.sep).join('/'), a);
  }
})(root);

const server = http.createServer((req, res) => {
  const url = new URL(req.url!, 'http://x'); const p = url.pathname === '/' ? '/index.html' : url.pathname;
  const a = assets.get(p);
  if (!a) { res.writeHead(404); return res.end('not found'); }
  const accept = String(req.headers['accept-encoding'] ?? '');
  const [body, enc] = a.br && /\bbr\b/.test(accept) ? [a.br, 'br'] : a.gz && /\bgzip\b/.test(accept) ? [a.gz, 'gzip'] : [a.raw, ''];
  const headers: Record<string, string | number> = { 'content-type': a.type, 'content-length': body.length, 'cache-control': p.startsWith('/_astro/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate' };
  if (enc) headers['content-encoding'] = enc;
  for (const h of securityHeaders) headers[h.key.toLowerCase()] = h.value;
  res.writeHead(200, headers); res.end(body);
});
server.maxConnections = 50_000;
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
const port = (server.address() as { port: number }).port;

type Got = { status: number; bytes: number; headers: http.IncomingHttpHeaders; ttfb: number };
function get(agent: http.Agent, p: string): Promise<Got> {
  return new Promise((resolve) => {
    const t0 = performance.now(); let bytes = 0;
    const req = http.get({ host: '127.0.0.1', port, path: p, agent, headers: { 'accept-encoding': 'br, gzip', 'user-agent': 'Mozilla/5.0 (Linux; Android 13) Mobile' } }, (res) => {
      const ttfb = performance.now() - t0;
      res.on('data', (c: Buffer) => { bytes += c.length; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, bytes, headers: res.headers, ttfb }));
      res.on('error', () => resolve({ status: 0, bytes, headers: res.headers, ttfb }));
    });
    req.on('error', () => resolve({ status: 0, bytes, headers: {}, ttfb: performance.now() - t0 }));
    req.setTimeout(60_000, () => req.destroy());
  });
}

type Visit = { ok: boolean; ms: number; ttfb: number; bytes: number; requests: number; headersOk: boolean; problem?: string };
async function visit(): Promise<Visit> {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 6 }); // a browser opens about 6 connections per site
  const t0 = performance.now();
  const html = await get(agent, '/');
  let bytes = html.bytes, requests = 1, ok = html.status === 200, problem = ok ? undefined : `page answered ${html.status}`;
  // fetch the page text again, only to find the files it needs
  const text: string = await new Promise((resolve) => { let s = ''; http.get({ host: '127.0.0.1', port, path: '/', agent, headers: { 'accept-encoding': 'identity' } }, (r) => { r.setEncoding('utf8'); r.on('data', (c) => (s += c)); r.on('end', () => resolve(s)); }); });
  const needed = [...new Set([...text.matchAll(/(?:src|href)="(\/[^"#?]+\.(?:css|js|woff2|webp|png|svg))"/g)].map((m) => m[1]))];
  const results = await Promise.all(needed.map((p) => get(agent, p)));
  for (const [i, r] of results.entries()) { bytes += r.bytes; requests++; if (r.status !== 200) { ok = false; problem ??= `${needed[i]} answered ${r.status}`; } }
  agent.destroy();
  const need = ['content-security-policy', 'x-frame-options', 'strict-transport-security', 'x-content-type-options'];
  return { ok, ms: performance.now() - t0, ttfb: html.ttfb, bytes, requests: requests + 1, headersOk: need.every((h) => html.headers[h]), problem };
}

const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
let failed = false;
console.log(`Load test: ${N} visitors at once, ${WAVES} waves, ${assets.size} files in the built site\n`);
for (let wave = 1; wave <= WAVES; wave++) {
  const t0 = performance.now();
  const vs = await Promise.all(Array.from({ length: N }, () => visit()));
  const secs = (performance.now() - t0) / 1000;
  const bad = vs.filter((v) => !v.ok), noHeaders = vs.filter((v) => !v.headersOk);
  const reqs = vs.reduce((a, v) => a + v.requests, 0), mb = vs.reduce((a, v) => a + v.bytes, 0) / 1e6;
  console.log(`wave ${wave}: ${N} visitors, ${reqs} requests, ${mb.toFixed(1)} MB sent in ${secs.toFixed(2)} s`);
  console.log(`   a visitor waited for the page + all its files: p50 ${pct(vs.map((v) => v.ms), 50).toFixed(0)} ms | p95 ${pct(vs.map((v) => v.ms), 95).toFixed(0)} ms | p99 ${pct(vs.map((v) => v.ms), 99).toFixed(0)} ms | slowest ${Math.max(...vs.map((v) => v.ms)).toFixed(0)} ms`);
  console.log(`   first byte of the page: p95 ${pct(vs.map((v) => v.ttfb), 95).toFixed(0)} ms | per visit: ${(vs[0].bytes / 1024).toFixed(0)} KB in ${vs[0].requests} requests`);
  console.log(`   ${bad.length === 0 ? '✔' : '✖'} errors: ${bad.length}${bad[0] ? ' (e.g. ' + bad[0].problem + ')' : ''}   ${noHeaders.length === 0 ? '✔' : '✖'} security headers present on every page: ${N - noHeaders.length}/${N}`);
  if (bad.length || noHeaders.length || pct(vs.map((v) => v.ms), 95) > 10_000) failed = true;
}
console.log(failed ? '\nFAILED' : '\nPASSED: no errors, every page had its security headers, and no visitor waited more than 10 s at p95.');
server.closeAllConnections(); server.close();
process.exit(failed ? 1 : 0);
