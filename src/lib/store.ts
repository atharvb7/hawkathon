// The safety store: every registration is saved here (Upstash Redis) BEFORE it goes to Excel.
// A team is told "registered" as soon as its row is safely stored. Rows are then copied to the
// Excel sheet one at a time, in order, retrying until Power Automate accepts each one, so a slow,
// busy or failing Power Automate can never lose a team or show them an error.
//
// Uses Upstash's REST API through plain fetch (no extra packages). Works with the env vars the
// Vercel Marketplace "Upstash for Redis" integration creates (KV_REST_API_URL / KV_REST_API_TOKEN)
// or Upstash's own names (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN).

import type { Row } from './registration.js';
import { COLUMNS, teamKey } from './registration.js';

type Env = Record<string, string | undefined>;
type Cmd = (string | number)[];

const P = 'hk3:';
const K = {
  team: (id: string) => `${P}team:${id}`,
  leader: (email: string) => `${P}leader:${email}`,
  teamName: (key: string) => `${P}teamname:${key}`,
  nameCursor: `${P}teamname:cursor`,
  all: `${P}all`,             // every team ID, in registration order
  pending: `${P}pending`,     // team IDs not yet in Excel, oldest first
  delivered: `${P}delivered`, // team IDs already in Excel
  lock: `${P}lock:deliver`,   // only one copier at a time, so Excel gets one write at a time
  rate: (ip: string, bucket: number) => `${P}rl:${ip}:${bucket}`,
};

/**
 * Starts another copy run (GET /api/deliver) when one ran out of time with rows still waiting.
 * Uses the production domain Vercel provides and the cron secret, so only this site can trigger it.
 */
export async function continueCopying(env: Env, f: typeof fetch): Promise<void> {
  const host = env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host || !env.CRON_SECRET) return;
  try {
    await f(`https://${host}/api/deliver`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` }, signal: AbortSignal.timeout(3000) });
  } catch { /* it keeps running on its own; the caller only needs to start it */ }
}

/** Power Automate's own explanation when it refuses a request (error code and message), shortened. */
async function readFlowError(res: Response): Promise<string> {
  try {
    const text = (await res.text()).slice(0, 2000);
    try {
      const body = JSON.parse(text) as { error?: { code?: string; message?: string }; code?: string; message?: string };
      const e = body.error ?? body;
      const msg = [e.code, e.message].filter(Boolean).join(': ');
      if (msg) return msg.slice(0, 400);
    } catch { /* not JSON */ }
    return text.replace(/\s+/g, ' ').trim().slice(0, 400);
  } catch {
    return '';
  }
}

export class Store {
  private url: string;
  private token: string;
  private fetch_: typeof fetch;
  constructor(url: string, token: string, fetch_: typeof fetch) {
    this.url = url;
    this.token = token;
    this.fetch_ = fetch_;
  }

  static from(env: Env, f: typeof fetch): Store | null {
    const url = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL;
    const token = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
    return url && token ? new Store(url.replace(/\/$/, ''), token, f) : null;
  }

  private async call(path: string, body: unknown): Promise<unknown> {
    const res = await this.fetch_(`${this.url}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`store HTTP ${res.status}`);
    return res.json();
  }
  /** One command. */
  async cmd(c: Cmd): Promise<unknown> {
    const out = (await this.call('', c)) as { result?: unknown; error?: string };
    if (out.error) throw new Error('store: ' + out.error);
    return out.result;
  }
  /** Several commands in one round trip; atomic when `atomic` is set. */
  async many(cmds: Cmd[], atomic = false): Promise<unknown[]> {
    const out = (await this.call(atomic ? '/multi-exec' : '/pipeline', cmds)) as { result?: unknown; error?: string }[];
    for (const r of out) if (r.error) throw new Error('store: ' + r.error);
    return out.map((r) => r.result);
  }

  /** Counts requests from one network in a 10-minute window, shared by all server instances. */
  async hit(ip: string, now: number): Promise<number> {
    const bucket = Math.floor(now / 600_000);
    const [n] = await this.many([['INCR', K.rate(ip, bucket)], ['EXPIRE', K.rate(ip, bucket), 900]]);
    return Number(n);
  }

  /** Reserves the team leader's email. False if that leader already registered a team. */
  async claimLeader(email: string, teamId: string): Promise<boolean> {
    return (await this.cmd(['SET', K.leader(email), teamId, 'NX'])) === 'OK';
  }
  async releaseLeader(email: string): Promise<void> {
    await this.cmd(['DEL', K.leader(email)]);
  }

  /** A reserved email alone is insufficient because a registration may still be saving. */
  async findTeamForLeader(email: string): Promise<Row | null> {
    const teamId = await this.cmd(['GET', K.leader(email)]);
    if (typeof teamId !== 'string') return null;
    const row = await this.cmd(['GET', K.team(teamId)]);
    return typeof row === 'string' ? JSON.parse(row) as Row : null;
  }

  /** Reserves a team name (see teamKey). False if another team already has it. Atomic, so two
   *  teams submitting the same name at the same instant can't both get it. */
  async claimTeamName(key: string, teamId: string): Promise<boolean> {
    return (await this.cmd(['SET', K.teamName(key), teamId, 'NX'])) === 'OK';
  }

  async teamNameTaken(key: string): Promise<boolean> {
    await this.backfillTeamNames();
    return typeof await this.cmd(['GET', K.teamName(key)]) === 'string';
  }
  /** Gives a name back, but only if it is still held by this team (never another team's). */
  async releaseTeamName(key: string, teamId: string): Promise<void> {
    if ((await this.cmd(['GET', K.teamName(key)])) === teamId) await this.cmd(['DEL', K.teamName(key)]);
  }

  /**
   * Reserves the names of teams that registered before name checking existed. Safe to run any
   * number of times; it remembers how far it got, so each team is read only once.
   */
  async backfillTeamNames(): Promise<number> {
    const cursor = Number((await this.cmd(['GET', K.nameCursor])) ?? 0);
    const total = Number(await this.cmd(['LLEN', K.all]));
    let added = 0;
    for (let i = cursor; i < total; i += 100) {
      const ids = ((await this.cmd(['LRANGE', K.all, i, Math.min(i + 99, total - 1)])) as string[]) ?? [];
      if (!ids.length) break;
      const rows = (await this.cmd(['MGET', ...ids.map(K.team)])) as (string | null)[];
      const cmds: Cmd[] = [];
      rows.forEach((raw, n) => {
        if (!raw) return;
        const key = teamKey(String((JSON.parse(raw) as Row).teamName ?? ''));
        if (key) cmds.push(['SET', K.teamName(key), ids[n], 'NX']);
      });
      if (cmds.length) for (const r of await this.many(cmds)) if (r === 'OK') added++;
    }
    await this.cmd(['SET', K.nameCursor, total]);
    return added;
  }

  /** Saves the row and queues it for Excel, all or nothing. */
  async save(teamId: string, row: Row): Promise<void> {
    await this.many([
      ['SET', K.team(teamId), JSON.stringify(row)],
      ['RPUSH', K.all, teamId],
      ['RPUSH', K.pending, teamId],
    ], true);
  }

  /**
   * Copies waiting rows to Excel (through the Power Automate flow), oldest first, one at a time.
   * Stops at the first failure and leaves that row waiting for the next try. Only one copier runs
   * at a time across all servers (a lock), so Excel never gets two writes at once.
   */
  async deliver(flowUrl: string, budgetMs: number, f: typeof fetch = this.fetch_): Promise<{ delivered: number; waiting: number; busy?: boolean; error?: string; detail?: string }> {
    const lockId = crypto.randomUUID();
    const got = await this.cmd(['SET', K.lock, lockId, 'NX', 'PX', budgetMs + 30_000]);
    if (got !== 'OK') return { delivered: 0, waiting: Number(await this.cmd(['LLEN', K.pending])), busy: true };
    const start = Date.now();
    let delivered = 0;
    let error: string | undefined;
    let detail: string | undefined;
    try {
      while (Date.now() - start < budgetMs) {
        const id = (await this.cmd(['LINDEX', K.pending, 0])) as string | null;
        if (!id) break;
        const raw = (await this.cmd(['GET', K.team(id)])) as string | null;
        if (!raw) { await this.cmd(['LREM', K.pending, 1, id]); continue; }
        let ok = false;
        try {
          const res = await f(flowUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: raw,
            signal: AbortSignal.timeout(Math.min(45_000, Math.max(5_000, budgetMs - (Date.now() - start)))),
          });
          ok = res.ok;
          if (!ok) { error = `flow answered ${res.status}`; detail = await readFlowError(res); }
        } catch (e) {
          error = `flow unreachable (${(e as Error).name})`;
        }
        if (!ok) break; // keep it at the front; the next run retries it
        await this.many([['SADD', K.delivered, id], ['LREM', K.pending, 1, id]]);
        delivered++;
      }
    } finally {
      if ((await this.cmd(['GET', K.lock])) === lockId) await this.cmd(['DEL', K.lock]);
    }
    return { delivered, waiting: Number(await this.cmd(['LLEN', K.pending])), error, detail };
  }

  async counts(): Promise<{ total: number; waiting: number }> {
    const [total, waiting] = await this.many([['LLEN', K.all], ['LLEN', K.pending]]);
    return { total: Number(total), waiting: Number(waiting) };
  }

  async registrationIds(): Promise<string[]> {
    return (await this.cmd(['LRANGE', K.all, 0, -1]) as string[] | null) ?? [];
  }

  /** Every registration, in order, as a CSV Excel opens directly (UTF-8 with BOM). */
  async exportCsv(): Promise<string> {
    const ids = await this.registrationIds();
    const delivered = new Set(((await this.cmd(['SMEMBERS', K.delivered])) as string[]) ?? []);
    const rows: (Row | null)[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const vals = (await this.cmd(['MGET', ...chunk.map(K.team)])) as (string | null)[];
      for (const v of vals) rows.push(v ? (JSON.parse(v) as Row) : null);
    }
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`; // values are already formula-safe
    const header = [...COLUMNS, 'inExcel'].map(esc).join(',');
    const lines = rows.map((r, i) => r ? [...COLUMNS.map((c) => esc(r[c] ?? '')), esc(delivered.has(ids[i]) ? 'yes' : 'waiting')].join(',') : '');
    return '﻿' + [header, ...lines.filter(Boolean)].join('\r\n') + '\r\n';
  }
}
