import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base58Encode, lookCode, type NetServerMessage } from '@solrift/shared';
import { createGameServer, type GameServer } from './server';

const ORIGIN = 'http://localhost:3000';
const look = lookCode({ skin: 1, hair: 1, style: 1, eyes: 1, shirt: 1, pants: 1 });

function newWallet() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const raw = (publicKey as KeyObject).export({ format: 'der', type: 'spki' }).subarray(-32);
  return { address: base58Encode(new Uint8Array(raw)), sign: (m: string) => sign(null, Buffer.from(m, 'utf8'), privateKey).toString('base64') };
}

const until = async (what: string, ok: () => boolean, ms = 4000): Promise<void> => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('the admin dashboard API', () => {
  let server: GameServer;
  let port: number;
  const boss = newWallet();
  const base = () => `http://127.0.0.1:${port}`;

  beforeAll(async () => {
    server = createGameServer({ seed: 1, origins: [ORIGIN], rateLimitPerMinute: 1000, room: { kind: 'adventure', naturalSpawning: false, admins: { wallets: [boss.address] } } });
    port = await server.listen(0);
  });
  afterAll(() => server.close());

  const post = (url: string, body: unknown, cookie?: string, origin: string | null = ORIGIN) =>
    fetch(base() + url, { method: 'POST', headers: { ...(origin ? { origin } : {}), 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  const get = (url: string, cookie?: string) => fetch(base() + url, { headers: cookie ? { cookie } : {} });

  async function signIn(w: ReturnType<typeof newWallet>, name: string) {
    const ch = await (await post('/auth/challenge', { address: w.address })).json();
    const res = await post('/auth/verify', { message: ch.message, signature: w.sign(ch.message) });
    const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
    expect((await post('/auth/character', { displayName: name, class: 'warrior', look }, cookie)).status).toBe(200);
    return cookie;
  }

  async function enter(name: string, cookie: string) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { cookie, origin: ORIGIN } });
    const messages: NetServerMessage[] = [];
    ws.on('message', (d) => messages.push(JSON.parse(d.toString())));
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ t: 'join', name }));
    await until('joined or refused', () => messages.some((m) => m.t === 'joined' || m.t === 'kicked'));
    return { ws, messages, joined: messages.find((m) => m.t === 'joined') as (NetServerMessage & { id: number }) | undefined };
  }

  let bossCookie = '';
  it('lets in only the wallets on the list', async () => {
    expect((await get('/admin/overview')).status).toBe(401); // nobody signed in
    const guest = newWallet();
    const guestCookie = await signIn(guest, 'Nobody');
    for (const path of ['/admin/me', '/admin/overview', '/admin/players', '/admin/accounts', '/admin/bans', '/admin/chat', '/admin/audit', '/admin/log']) {
      expect((await get(path, guestCookie)).status, path).toBe(403);
    }
    expect((await post('/admin/act', { a: 'announce', text: 'hi' }, guestCookie)).status).toBe(403);
    bossCookie = await signIn(boss, 'TheBoss');
    const me = await (await get('/admin/me', bossCookie)).json();
    expect(me).toMatchObject({ admin: true, name: 'TheBoss', wallet: boss.address });
    expect((await (await get('/auth/me', bossCookie)).json()).account.admin).toBe(true);
    expect((await (await get('/auth/me', guestCookie)).json()).account.admin).toBe(false);
  });

  it('shows the server, the room, the accounts and the token economy', async () => {
    const o = await (await get('/admin/overview', bossCookie)).json();
    expect(o.server.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(o.server.memoryMb).toBeGreaterThan(0);
    expect(o.server.version).toBeTruthy();
    expect(o.room.ticks).toBeGreaterThanOrEqual(0);
    expect(o.world).toMatchObject({ kind: 'adventure', capacity: 120 });
    expect(o.accounts.characters).toBeGreaterThanOrEqual(2);
    expect(o.accounts.wallets).toBeGreaterThanOrEqual(2);
    expect(o.token.economy.days.length).toBe(14);
    expect(Array.isArray(o.history)).toBe(true);
    expect(o.power).toEqual({ state: 'up', action: null, seconds: 0 });
  });

  it('refuses a POST that does not come from a known page', async () => {
    expect((await post('/admin/act', { a: 'announce', text: 'x' }, bossCookie, null)).status).toBe(403);
    expect((await post('/admin/act', { a: 'announce', text: 'x' }, bossCookie, 'http://evil.example')).status).toBe(403);
  });

  it('kicks, mutes and bans a player, who is then kept out; and unbans', async () => {
    const w = newWallet();
    const cookie = await signIn(w, 'Rowdy');
    const inGame = await enter('Rowdy', cookie);
    const id = inGame.joined!.id;
    const players = (await (await get('/admin/players', bossCookie)).json()).players as { id: number; name: string; wallet: string | null; admin: boolean }[];
    const row = players.find((p) => p.name === 'Rowdy')!;
    expect(row).toMatchObject({ id, wallet: w.address, admin: false });

    // mute
    const muted = await (await post('/admin/act', { a: 'mute', id, minutes: 5 }, bossCookie)).json();
    expect(muted).toMatchObject({ ok: true });
    expect(((await (await get('/admin/players', bossCookie)).json()).players as { id: number; mutedSeconds: number }[]).find((p) => p.id === id)!.mutedSeconds).toBeGreaterThan(200);
    const unmuted = await (await post('/admin/act', { a: 'unmute', id }, bossCookie)).json();
    expect(unmuted.ok).toBe(true);

    // announce reaches them
    inGame.messages.length = 0;
    expect((await (await post('/admin/act', { a: 'announce', text: 'Restart soon' }, bossCookie)).json()).ok).toBe(true);
    await until('the announcement', () => inGame.messages.some((m) => m.t === 'notice' && m.text === '[Admin] Restart soon'));

    // ban: out at once, and cannot come back
    const banned = await (await post('/admin/act', { a: 'ban', id, reason: 'spam' }, bossCookie)).json();
    expect(banned).toMatchObject({ ok: true });
    await until('being put out', () => inGame.messages.some((m) => m.t === 'kicked'));
    const bans = (await (await get('/admin/bans', bossCookie)).json()).bans as { key: string; name: string; reason: string }[];
    expect(bans.find((b) => b.key === w.address)).toMatchObject({ name: 'Rowdy', reason: 'spam' });
    const again = await enter('Rowdy', cookie);
    expect(again.joined).toBeUndefined();
    expect(again.messages.find((m) => m.t === 'kicked')).toMatchObject({ reason: 'banned: spam' });

    // the character can be found by search, and shows as banned
    const found = (await (await get('/admin/accounts?q=Rowdy', bossCookie)).json()).accounts as { name: string; banned: { reason: string } | null }[];
    expect(found.find((a) => a.name === 'Rowdy')?.banned?.reason).toBe('spam');

    // unban
    expect((await (await post('/admin/act', { a: 'unban', key: w.address }, bossCookie)).json()).ok).toBe(true);
    const back = await enter('Rowdy', cookie);
    expect(back.joined).toBeDefined();
    back.ws.close();
  });

  it('bans a character that is not in the game, found by search', async () => {
    const w = newWallet();
    await signIn(w, 'Sleeper');
    const found = (await (await get('/admin/accounts?q=Sleeper', bossCookie)).json()).accounts as { id: string; name: string }[];
    const acc = found.find((a) => a.name === 'Sleeper')!;
    expect((await (await post('/admin/act', { a: 'ban', account: acc.id, reason: 'later' }, bossCookie)).json()).ok).toBe(true);
    const bans = (await (await get('/admin/bans', bossCookie)).json()).bans as { key: string }[];
    expect(bans.some((b) => b.key === w.address)).toBe(true);
    await post('/admin/act', { a: 'unban', key: w.address }, bossCookie);
  });

  it('cannot ban, kick or mute an admin, itself included', async () => {
    const inGame = await enter('TheBoss', bossCookie);
    const id = inGame.joined!.id;
    for (const a of [{ a: 'kick', id }, { a: 'mute', id, minutes: 5 }, { a: 'ban', id, reason: 'oops' }]) {
      const r = await (await post('/admin/act', a, bossCookie)).json();
      expect(r.ok, JSON.stringify(a)).toBe(false);
    }
    const me = (await (await get('/admin/accounts?q=TheBoss', bossCookie)).json()).accounts as { id: string; name: string; admin: boolean }[];
    const own = me.find((a) => a.name === 'TheBoss')!;
    expect(own.admin).toBe(true);
    expect((await (await post('/admin/act', { a: 'ban', account: own.id }, bossCookie)).json()).ok).toBe(false);
    expect(((await (await get('/admin/bans', bossCookie)).json()).bans as { key: string }[]).some((b) => b.key === boss.address)).toBe(false);
    inGame.ws.close();
  });

  it('keeps an audit log of what was done, newest first', async () => {
    const { entries } = (await (await get('/admin/audit', bossCookie)).json()) as { entries: { action: string; by: string; detail: string }[] };
    const actions = entries.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['mute', 'unmute', 'announce', 'ban', 'unban']));
    expect(entries[0].by).toMatch(/\.\.\./);
    expect(entries.filter((e) => e.action === 'ban').some((e) => e.detail.includes('Rowdy'))).toBe(true);
    expect(entries[0].action).toBe('unban'); // (the last thing done)
  });

  it('records a join and a disconnect, with the reason, in the live log', async () => {
    const w = newWallet();
    const cookie = await signIn(w, 'Leaver');
    const { ws } = await enter('Leaver', cookie);
    ws.close(1000, 'gone');
    let text = '';
    const end = Date.now() + 2000;
    while (Date.now() < end) {
      const body = (await (await get('/admin/log?since=0', bossCookie)).json()) as { lines: { kind: string; text: string }[]; now: { memoryMb: number } };
      expect(body.now.memoryMb).toBeGreaterThan(0);
      const line = body.lines.find((l) => l.kind === 'leave' && l.text.includes('Leaver') && l.text.includes('gone'));
      if (line) {
        text = line.text;
        break;
      }
      await new Promise((r) => setTimeout(r, 30));
    }
    expect(text).toMatch(/Leaver disconnected/);
    expect((await get('/admin/log', bossCookie)).status).toBe(200);
  });

  it('rejects what it does not know', async () => {
    expect((await (await post('/admin/act', { a: 'format-disk' }, bossCookie)).json()).ok).toBe(false);
    expect((await post('/admin/nothing', {}, bossCookie)).status).toBe(404);
  });

  it('warns everyone, counts down, and start cancels a shutdown or a restart', async () => {
    const w = newWallet();
    const cookie = await signIn(w, 'Watcher');
    const { ws, messages } = await enter('Watcher', cookie);
    const notice = (text: string) => messages.some((m) => m.t === 'notice' && m.text === text);
    try {
      const started = await (await post('/admin/act', { a: 'shutdown' }, bossCookie)).json();
      expect(started).toMatchObject({ ok: true, message: 'The server will shut down in 30 seconds.' });
      await until('shutdown notice', () => notice('[Admin] The server will shut down in 30 seconds.'));
      expect((await (await post('/admin/act', { a: 'restart' }, bossCookie)).json()).ok).toBe(false);
      const cancelled = await (await post('/admin/act', { a: 'start' }, bossCookie)).json();
      expect(cancelled).toMatchObject({ ok: true, message: 'The countdown was cancelled. The server stays open.' });
      await until('cancel notice', () => notice('[Admin] The countdown was cancelled. The server stays open.'));
      expect((await (await post('/admin/act', { a: 'start' }, bossCookie)).json()).error).toBe('The server is already running.');

      const restart = await (await post('/admin/act', { a: 'restart' }, bossCookie)).json();
      expect(restart).toMatchObject({ ok: true, message: 'The server will restart in 30 seconds.' });
      await until('restart notice', () => notice('[Admin] The server will restart in 30 seconds.'));
      expect((await (await post('/admin/act', { a: 'start' }, bossCookie)).json()).message).toMatch(/stays open/);

      const overview = await (await get('/admin/overview', bossCookie)).json();
      expect(overview.power).toEqual({ state: 'up', action: null, seconds: 0 });
      const { entries } = (await (await get('/admin/audit', bossCookie)).json()) as { entries: { action: string }[] };
      expect(entries.filter((e) => e.action === 'shutdown')).toHaveLength(1);
      expect(entries.filter((e) => e.action === 'restart')).toHaveLength(1);
    } finally {
      await post('/admin/act', { a: 'start' }, bossCookie);
      ws.close();
    }
  });

  it('deletes a character, and puts them out when they are in the game', async () => {
    const w = newWallet();
    const cookie = await signIn(w, 'Doomed');
    const { ws, messages } = await enter('Doomed', cookie);
    const found = (await (await get('/admin/accounts?q=Doomed', bossCookie)).json()).accounts as { id: string; name: string; hasCharacter: boolean }[];
    const acc = found.find((a) => a.name === 'Doomed');
    expect(acc?.hasCharacter).toBe(true);
    const deleted = await (await post('/admin/act', { a: 'delete-character', account: acc!.id }, bossCookie)).json();
    expect(deleted).toMatchObject({ ok: true, message: 'Deleted Doomed.' });
    await until('kicked after delete', () => messages.some((m) => m.t === 'kicked' && 'reason' in m && m.reason === 'This character was deleted.'));
    const after = (await (await get('/admin/accounts?q=Doomed', bossCookie)).json()).accounts as { name: string; hasCharacter: boolean }[];
    expect(after.some((a) => a.name === 'Doomed' && a.hasCharacter)).toBe(false);
    expect((await (await post('/admin/act', { a: 'delete-character', account: acc!.id }, bossCookie)).json()).ok).toBe(false);
    ws.close();
  });

  it('reloads the world in place and keeps answering', async () => {
    const w = newWallet();
    const cookie = await signIn(w, 'Reloader');
    const { ws, messages } = await enter('Reloader', cookie);
    server.reload();
    await until('kicked for restart', () => messages.some((m) => m.t === 'kicked' && 'reason' in m && m.reason === 'The server is restarting.'));
    expect((await get('/admin/overview', bossCookie)).status).toBe(200);
    const again = await enter('Reloader', cookie);
    expect(again.joined).toBeTruthy();
    again.ws.close();
    ws.close();
  });
});
