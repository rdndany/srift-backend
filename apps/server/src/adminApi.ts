import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadavg, totalmem, freemem, cpus } from 'node:os';
import { statSync } from 'node:fs';
import { CLASSES, GAME_VERSION, PROTOCOL_VERSION, sheetOfSave, type WebChatLine } from '@solrift/shared';
import { AuthError, SESSION_COOKIE, json, readBody, readCookie, type AuthService } from './auth';
import type { Account, Repo } from './db';
import type { GameRoom } from './room';
import type { RoomStore } from './roomStore';
import { formatDuration, type ServerLog } from './serverLog';
import type { ServerPower } from './serverPower';
import type { TokenService } from './token';

/**
 * The admin dashboard's server side (`/admin/*`, the website's /admin page).
 *
 * Who may use it is decided here, on every request, from the wallet that signed in (its signature was checked when the session began)
 * against the wallets the server's owner wrote in `ADMIN_WALLETS`: nothing the browser says counts. Anyone else gets a 403 (and the try is
 * logged), a guest or a signed-out visitor a 401. Reading is a GET; doing anything is a POST that needs a known Origin and JSON, as for /auth.
 * Every act is kept in an audit log (`admin:audit` in the room's store) and written to the server's log.
 */

/** The audit log is kept this long (entries). */
const AUDIT_KEEP = 300;
export const AUDIT_KEY = 'admin:audit';
/** Samples of the room kept for the charts: one a minute, a day's worth. */
const SAMPLE_MS = 60_000;
const SAMPLE_KEEP = 1440;

export interface AuditEntry {
  at: number;
  /** Who: the wallet that did it, shortened. */
  by: string;
  action: string;
  detail: string;
}

interface Sample {
  at: number;
  players: number;
  bots: number;
  tickMs: number;
  memoryMb: number;
}

export interface AdminDeps {
  room: GameRoom;
  /** Shutdown, start and restart. */
  power: ServerPower;
  repo: Repo;
  store: RoomStore;
  token: TokenService;
  /** The wallets that may use the dashboard. */
  wallets: readonly string[];
  /** Open game connections (the server's own count). */
  connections: () => number;
  /** The database file, for its size (absent: in memory). */
  databasePath?: string;
  trustProxy: boolean;
  now?: () => number;
  /** Joins, disconnects and slow ticks. */
  log: ServerLog;
}

const short = (wallet: string): string => (wallet.length > 12 ? `${wallet.slice(0, 4)}...${wallet.slice(-4)}` : wallet);

export function parseAudit(v: unknown): AuditEntry[] {
  if (!Array.isArray(v)) return [];
  const out: AuditEntry[] = [];
  for (const e of v) {
    if (e && typeof e === 'object' && typeof (e as AuditEntry).action === 'string') {
      const x = e as AuditEntry;
      out.push({ at: Number(x.at) || 0, by: String(x.by ?? ''), action: x.action, detail: String(x.detail ?? '') });
    }
  }
  return out;
}

export function createAdminRouter(auth: AuthService, deps: AdminDeps) {
  const { room, repo, store, token, power } = deps;
  const now = deps.now ?? Date.now;
  const startedAt = now();
  const samples: Sample[] = [];
  const hits = new Map<string, { count: number; reset: number }>();
  let overrunsAt = 0;
  // The first sample is for the charts only. The socket server is not up yet, so a log line here would say 0 connections.
  let logReady = false;

  const sample = (): void => {
    const w = room.adminWorld();
    const st = room.stats();
    const memoryMb = Math.round(process.memoryUsage().rss / 1e6);
    samples.push({ at: now(), players: w.players, bots: w.bots, tickMs: Math.round(st.tickMsAvg * 100) / 100, memoryMb });
    if (samples.length > SAMPLE_KEEP) samples.shift();
    const fresh = Math.max(0, st.overruns - overrunsAt);
    overrunsAt = st.overruns;
    if (!logReady) {
      logReady = true;
      return;
    }
    const conn = deps.connections();
    deps.log.note(
      'status',
      'info',
      `${w.players} in the world (${w.bots} bots), ${conn} connection${conn === 1 ? '' : 's'}, tick ${Math.round(st.tickMsAvg)} ms average, ${fresh} slow this minute, worst ${formatDuration(st.tickMsMax)}, ${memoryMb} MB`,
    );
  };
  sample();
  const timer = setInterval(sample, SAMPLE_MS);
  timer.unref();

  const limited = (key: string): boolean => {
    const t = now();
    const h = hits.get(key);
    if (!h || h.reset <= t) {
      if (hits.size > 500) hits.clear();
      hits.set(key, { count: 1, reset: t + 60_000 });
      return false;
    }
    return ++h.count > 300;
  };

  const audit = (admin: Account, action: string, detail: string): void => {
    const list = parseAudit(store.getJson(AUDIT_KEY));
    list.push({ at: now(), by: short(admin.wallet), action, detail: detail.slice(0, 200) });
    store.setJson(AUDIT_KEY, list.slice(-AUDIT_KEEP));
  };

  const admin = (req: IncomingMessage): Account => {
    const account = auth.resolve(readCookie(req.headers.cookie, SESSION_COOKIE));
    if (!account) throw new AuthError(401, 'sign in first');
    if (!deps.wallets.includes(account.wallet)) {
      console.warn(`[solrift] ADMIN dashboard refused ${short(account.wallet)} (${account.displayName})`);
      throw new AuthError(403, 'this wallet is not an admin');
    }
    if (limited(account.wallet)) throw new AuthError(429, 'too many requests');
    return account;
  };

  /** The word of an account the dashboard shows: its level comes from the saved hero (or the one in the room). */
  const rowOf = (a: Account) => {
    const save = room.characterSave(a.id);
    const level = save ? sheetOfSave(save, a.class).level : 0;
    const bans = room.adminBans();
    const banned = bans.find((b) => b.key === a.wallet || b.key === a.id);
    return {
      id: a.id,
      name: a.displayName,
      wallet: a.wallet,
      class: a.class ? CLASSES[a.class].name : null,
      level,
      hasCharacter: a.look !== null,
      createdAt: a.createdAt,
      lastLoginAt: a.lastLoginAt,
      inGame: room.hasAccount(a.id),
      banned: banned ? { reason: banned.reason, by: banned.by, at: banned.at } : null,
      admin: deps.wallets.includes(a.wallet),
    };
  };

  const overview = () => {
    const mem = process.memoryUsage();
    let dbBytes: number | null = null;
    if (deps.databasePath && deps.databasePath !== ':memory:') {
      try {
        dbBytes = statSync(deps.databasePath).size;
      } catch {
        dbBytes = null;
      }
    }
    return {
      server: {
        version: GAME_VERSION,
        protocol: PROTOCOL_VERSION,
        node: process.version,
        startedAt,
        uptimeSec: Math.round((now() - startedAt) / 1000),
        connections: deps.connections(),
        memoryMb: Math.round(mem.rss / 1e6),
        heapMb: Math.round(mem.heapUsed / 1e6),
        systemMemoryMb: Math.round(totalmem() / 1e6),
        systemFreeMb: Math.round(freemem() / 1e6),
        load: loadavg().map((n) => Math.round(n * 100) / 100),
        cpus: cpus().length,
        dbMb: dbBytes === null ? null : Math.round((dbBytes / 1e6) * 10) / 10,
      },
      room: room.stats(),
      world: room.adminWorld(),
      accounts: repo.accountStats(now()),
      token: { live: token.live, canWithdraw: token.canWithdraw, economy: token.economy(14) },
      bans: room.adminBans().length,
      admins: deps.wallets.length,
      history: samples,
      power: power.status(),
    };
  };

  /** What the dashboard asks to do. Each answer says what happened. */
  const act = (by: Account, raw: unknown): { ok: true; message: string } | { ok: false; error: string } => {
    const body = raw as Record<string, unknown> | null;
    const a = typeof body?.a === 'string' ? body.a : '';
    const id = Number(body?.id);
    const reason = typeof body?.reason === 'string' ? body.reason.slice(0, 80) : '';
    const who = `dashboard ${short(by.wallet)}`;
    const done = (message: string, detail: string): { ok: true; message: string } => {
      audit(by, a, detail);
      return { ok: true, message };
    };
    const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
    const online = Number.isInteger(id) ? room.adminPlayers().find((p) => p.id === id) : undefined;
    switch (a) {
      case 'kick': {
        if (!online) return fail('That player is not in the game any more.');
        const err = room.adminKick(id, reason, who);
        return err ? fail(err) : done(`Kicked ${online.name}.`, `${online.name} ${reason}`);
      }
      case 'mute': {
        if (!online) return fail('That player is not in the game any more.');
        const minutes = Number(body?.minutes);
        const err = room.adminMute(id, Number.isFinite(minutes) ? minutes : 10, who);
        return err ? fail(err) : done(`Muted ${online.name}.`, `${online.name} ${Math.max(1, Math.min(1440, Math.floor(minutes) || 10))} min`);
      }
      case 'unmute': {
        if (!online) return fail('That player is not in the game any more.');
        const err = room.adminUnmute(id, who);
        return err ? fail(err) : done(`${online.name} can chat again.`, online.name);
      }
      case 'ban': {
        // A person in the game (by room id) or a character found by search (by account id): either way the wallet is what is banned.
        let target: { key: string; name: string; wallet: string | null } | null = null;
        if (online) {
          if (online.bot) return fail('That is one of the server bots.');
          const key = online.wallet ?? online.account;
          if (!key) return fail(`${online.name} is a guest and cannot be banned: kick them instead.`);
          target = { key: online.account ?? key, name: online.name, wallet: online.wallet };
        } else if (typeof body?.account === 'string') {
          const acc = repo.getAccount(body.account);
          if (!acc) return fail('No such character.');
          target = { key: acc.id, name: acc.displayName, wallet: acc.wallet };
        }
        if (!target) return fail('Choose who to ban.');
        const err = room.adminBan(target, reason, who);
        return err ? fail(err) : done(`Banned ${target.name}.`, `${target.name} (${target.wallet ?? target.key}) ${reason}`);
      }
      case 'unban': {
        const key = typeof body?.key === 'string' ? body.key : '';
        const ban = room.adminBans().find((b) => b.key === key);
        const err = room.adminUnban(key, who);
        return err ? fail(err) : done(`${ban?.name ?? 'That player'} is no longer banned.`, ban?.name ?? key);
      }
      case 'announce': {
        const text = typeof body?.text === 'string' ? body.text : '';
        const err = room.adminAnnounce(text, who);
        return err ? fail(err) : done('Announced.', text.slice(0, 120));
      }
      case 'shutdown':
      case 'restart': {
        const r = power.begin(a);
        return r.ok ? done(r.message, a) : fail(r.error);
      }
      case 'start': {
        const r = power.start();
        return r.ok ? done(r.message, 'start') : fail(r.error);
      }
      case 'delete-character': {
        const accountId = typeof body?.account === 'string' ? body.account : '';
        const acc = accountId ? repo.getAccount(accountId) : null;
        if (!acc || acc.look === null) return fail('There is no character to delete.');
        const playing = room.adminPlayers().find((p) => p.account === acc.id);
        if (playing) room.kick(playing.id, 'This character was deleted.');
        repo.deleteCharacter(acc.id, now());
        return done(`Deleted ${acc.displayName}.`, `${acc.displayName} (${short(acc.wallet)})`);
      }
      default:
        return fail('That is not something the dashboard can do.');
    }
  };

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (!url.pathname.startsWith('/admin/')) return false;
    const noStore = { 'cache-control': 'no-store' };
    try {
      if (req.method === 'GET') {
        const me = admin(req);
        switch (url.pathname) {
          case '/admin/me':
            json(res, 200, { admin: true, name: me.displayName, wallet: me.wallet, admins: deps.wallets.length }, noStore);
            return true;
          case '/admin/overview':
            json(res, 200, overview(), noStore);
            return true;
          case '/admin/players':
            json(res, 200, { players: room.adminPlayers() }, noStore);
            return true;
          case '/admin/accounts': {
            const found = repo.searchAccounts(url.searchParams.get('q') ?? '', 30);
            json(res, 200, { accounts: found.map(rowOf) }, noStore);
            return true;
          }
          case '/admin/bans':
            json(res, 200, { bans: room.adminBans() }, noStore);
            return true;
          case '/admin/chat': {
            const since = Number(url.searchParams.get('since') ?? 0);
            const lines: WebChatLine[] = room.chatSince(Number.isFinite(since) ? Math.max(0, since) : 0);
            json(res, 200, { lines, head: room.chatHead }, noStore);
            return true;
          }
          case '/admin/audit':
            json(res, 200, { entries: parseAudit(store.getJson(AUDIT_KEY)).reverse() }, noStore);
            return true;
          case '/admin/log': {
            const since = Number(url.searchParams.get('since') ?? 0);
            const st = room.stats();
            const w = room.adminWorld();
            json(
              res,
              200,
              {
                lines: deps.log.after(Number.isFinite(since) ? since : 0),
                head: deps.log.head,
                now: {
                  at: now(),
                  players: w.players,
                  bots: w.bots,
                  connections: deps.connections(),
                  tickMsAvg: Math.round(st.tickMsAvg * 10) / 10,
                  tickMsMax: Math.round(st.tickMsMax),
                  overruns: st.overruns,
                  memoryMb: Math.round(process.memoryUsage().rss / 1e6),
                  freeMb: Math.round(freemem() / 1e6),
                  uptimeSec: Math.round((now() - startedAt) / 1000),
                },
              },
              noStore,
            );
            return true;
          }
          default:
            throw new AuthError(404, 'not found');
        }
      }
      if (req.method !== 'POST') throw new AuthError(405, 'method not allowed');
      const origin = req.headers.origin;
      if (!auth.isAllowedOrigin(origin)) throw new AuthError(403, 'origin not allowed');
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new AuthError(415, 'expected application/json');
      const me = admin(req);
      if (url.pathname === '/admin/act') {
        json(res, 200, act(me, await readBody(req)), noStore);
        return true;
      }
      throw new AuthError(404, 'not found');
    } catch (err) {
      if (err instanceof AuthError) json(res, err.status, { error: err.message });
      else {
        console.error('[admin] unexpected error', err);
        json(res, 500, { error: 'internal error' });
      }
      return true;
    }
  };
}
