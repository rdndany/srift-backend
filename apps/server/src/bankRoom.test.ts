import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ADVENTURE_SEED, NPCS, STASHKEEPER, makeGenerator, mulberry32, parseNetClientMessage, type AdventureWorldGenerator, type Command, type NetServerMessage } from '@solrift/shared';
import { GameRoom } from './room';
import { MemoryRoomStore } from './roomStore';
import { DEFAULT_SATCHEL_PRICES, NO_TOKEN, TokenService, type TokenConfig } from './token';
import { SqliteTokenRepo } from './tokenRepo';

const generator = makeGenerator(ADVENTURE_SEED, 'adventure') as AdventureWorldGenerator;
const MINT = 'So11111111111111111111111111111111111111112';
const T0 = 20_000 * 86_400_000 + 5_000;
const CAST_TICKS = 4 * 20;

class Client {
  messages: NetServerMessage[] = [];
  id = 0;
  conn = { send: (m: NetServerMessage) => this.messages.push(m), close: () => {} };
  constructor(readonly room: GameRoom) {}
  join(name: string, account: string | null, wallet: string | null): this {
    const id = this.room.join(this.conn, name, account, null, 'warrior', wallet);
    if (id === null) throw new Error('join refused');
    this.id = id;
    return this;
  }
  notices(): string[] {
    return this.messages.flatMap((m) => (m.t === 'notice' ? [m.text] : []));
  }
}

const ticks = (room: GameRoom, n: number): void => {
  for (let i = 0; i < n; i++) room.tick();
};

function setup(over: Partial<TokenConfig> = {}, roomOpts: Partial<ConstructorParameters<typeof GameRoom>[0]> = {}) {
  const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
  const t = T0;
  const svc = new TokenService(repo, { ...NO_TOKEN, mint: MINT, cluster: 'devnet', rpcUrl: 'http://x', satchelPrices: DEFAULT_SATCHEL_PRICES, dailyPool: 100_000, walletDailyReward: 500, ...over }, null, () => t);
  repo.purchase({ wallet: 'W1', accountId: null, perk: 'satchel:1', label: 'x', price: 0, max: 3, now: T0 });
  const room = new GameRoom({
    seed: 1,
    kind: 'adventure',
    naturalSpawning: false,
    rand: mulberry32(3),
    store: new MemoryRoomStore(),
    bank: { count: (holder) => svc.notes(holder).length, bank: (e) => svc.bankAll(e.wallet, e.account, e.holder) },
    ...roomOpts,
  });
  return { repo, svc, room };
}

/** Stand at the Stashkeeper's counter and speak to him. */
function visit(room: GameRoom, c: Client): void {
  const p = room.player(c.id)!;
  const n = NPCS.find((x) => x.id === STASHKEEPER)!;
  p.teleport(n.x, generator.hubY + 1, n.z - 2, 0, 0);
  ticks(room, 6);
  const mob = room.realm.mobs.mobs.find((m) => m.kind === 'npc' && NPCS[m.variant].id === STASHKEEPER)!;
  expect(p.talkNpc(mob)).toBe(true);
  ticks(room, 1);
}

function send(room: GameRoom, c: Client, cmd: Command): void {
  const msg = parseNetClientMessage({ t: 'cmd', c: cmd });
  expect(msg, JSON.stringify(cmd)).not.toBeNull();
  room.receive(c.id, msg!);
  ticks(room, 1);
}

/** A hero with a satchel of notes, at the counter. */
function hero(amounts: number[], over: Partial<TokenConfig> = {}, roomOpts: Partial<ConstructorParameters<typeof GameRoom>[0]> = {}) {
  const s = setup(over, roomOpts);
  const c = new Client(s.room).join('ann', 'char-ann', 'W1');
  for (const a of amounts) expect(s.svc.reserveNote('W1', 'char-ann', a)).not.toBeNull();
  visit(s.room, c);
  return { ...s, c };
}

describe('banking Token Notes at a Stashkeeper', () => {
  it('banks every note after the cast, and not before', () => {
    const { svc, room, c } = hero([1.5, 0.25, 0.000123]);
    send(room, c, { t: 'bank', a: 'start' });
    expect(c.notices().some((t) => /Banking your Token Notes/.test(t))).toBe(true);
    ticks(room, CAST_TICKS - 10);
    expect(svc.balance('W1')).toBe(0);
    expect(svc.notes('char-ann')).toHaveLength(3);
    ticks(room, 20);
    expect(svc.balance('W1')).toBeCloseTo(1.750123, 9);
    expect(svc.notes('char-ann')).toHaveLength(0);
    expect(c.notices().some((t) => t.includes('+1.750123 $SOLRIFT added to your balance (3 Token Notes banked)'))).toBe(true);
  });

  it('tells the player how many slots the satchel has left, and when it is used up', () => {
    const one = hero([1]);
    send(one.room, one.c, { t: 'bank', a: 'start' });
    ticks(one.room, CAST_TICKS + 2);
    expect(one.c.notices().some((t) => /Your satchel has 5 slots left/.test(t))).toBe(true);
    expect(one.svc.satchelSlots('W1')).toBe(5);

    const all = hero([1, 1, 1, 1, 1, 1]);
    send(all.room, all.c, { t: 'bank', a: 'start' });
    ticks(all.room, CAST_TICKS + 2);
    expect(all.c.notices().some((t) => /used up/.test(t))).toBe(true);
    expect(all.svc.satchelSlots('W1')).toBe(0);
    expect(all.svc.balance('W1')).toBe(6);
  });
  it('is stopped by a hit, and nothing is banked even after the time is up', () => {
    const { svc, room, c } = hero([2]);
    send(room, c, { t: 'bank', a: 'start' });
    ticks(room, 30);
    room.player(c.id)!.hurtByMob(1, 0, 0, 'zombie');
    ticks(room, 2);
    expect(c.notices().some((t) => /hit: banking stopped/.test(t))).toBe(true);
    ticks(room, CAST_TICKS);
    expect(svc.balance('W1')).toBe(0);
    expect(svc.notes('char-ann')).toHaveLength(1);
    // and it can be started again, once the fight is over
    ticks(room, 10 * 20);
    send(room, c, { t: 'bank', a: 'start' });
    ticks(room, CAST_TICKS + 2);
    expect(svc.balance('W1')).toBe(2);
  });

  it('is stopped by moving away from where it began', () => {
    const { svc, room, c } = hero([2]);
    send(room, c, { t: 'bank', a: 'start' });
    ticks(room, 20);
    room.player(c.id)!.teleport(0, generator.hubY + 1, 0, 0, 0);
    ticks(room, CAST_TICKS);
    expect(c.notices().some((t) => /You moved: banking stopped/.test(t))).toBe(true);
    expect(svc.balance('W1')).toBe(0);
    expect(svc.notes('char-ann')).toHaveLength(1);
  });

  it('can be cancelled, and then banks nothing', () => {
    const { svc, room, c } = hero([2]);
    send(room, c, { t: 'bank', a: 'start' });
    ticks(room, 10);
    send(room, c, { t: 'bank', a: 'cancel' });
    ticks(room, CAST_TICKS + 5);
    expect(svc.balance('W1')).toBe(0);
    expect(c.notices().some((t) => /You stop banking/.test(t))).toBe(true);
  });

  it('pays once however many times it is asked, in a row or while casting', () => {
    const { svc, room, c } = hero([2, 3]);
    for (let i = 0; i < 5; i++) send(room, c, { t: 'bank', a: 'start' }); // (the cast already under way is not restarted)
    ticks(room, CAST_TICKS + 5);
    expect(svc.balance('W1')).toBe(5);
    send(room, c, { t: 'bank', a: 'start' });
    ticks(room, CAST_TICKS + 5);
    expect(svc.balance('W1')).toBe(5);
    expect(c.notices().filter((t) => t.includes('banked')).length).toBe(1);
    expect(c.notices().some((t) => t.includes('You carry no Token Notes'))).toBe(true);
  });

  it('needs no Stashkeeper and no window: it banks wherever the hero stands', () => {
    const s = setup();
    const c = new Client(s.room).join('ann', 'char-ann', 'W1');
    s.svc.reserveNote('W1', 'char-ann', 2);
    ticks(s.room, 3);
    send(s.room, c, { t: 'bank', a: 'start' });
    ticks(s.room, CAST_TICKS + 5);
    expect(s.svc.balance('W1')).toBe(2);
    expect(c.notices().some((t) => /\+2 \$SOLRIFT added to your balance/.test(t))).toBe(true);
  });

  it('is refused for ten seconds after a blow, and then it is open again', () => {
    const s = setup();
    const c = new Client(s.room).join('ann', 'char-ann', 'W1');
    s.svc.reserveNote('W1', 'char-ann', 2);
    ticks(s.room, 3);
    s.room.player(c.id)!.hurtByMob(1, 0, 0, 'zombie');
    ticks(s.room, 2);
    send(s.room, c, { t: 'bank', a: 'start' });
    ticks(s.room, CAST_TICKS + 5);
    expect(c.notices().some((t) => /You were in a fight: you can bank in \d+ seconds?/.test(t))).toBe(true);
    expect(s.svc.balance('W1')).toBe(0);
    ticks(s.room, 10 * 20);
    send(s.room, c, { t: 'bank', a: 'start' });
    ticks(s.room, CAST_TICKS + 5);
    expect(s.svc.balance('W1')).toBe(2);
  });
  it('is refused to a guest, on a cheats server, and in creative mode', () => {
    const cases: { wallet: string | null; key: string | null; opts: Partial<ConstructorParameters<typeof GameRoom>[0]> }[] = [
      { wallet: null, key: null, opts: {} },
      { wallet: 'W1', key: 'char-ann', opts: { cheats: true } },
      { wallet: 'W1', key: 'char-ann', opts: { mode: 'creative' } },
    ];
    for (const k of cases) {
      const s = setup({}, k.opts);
      const c = new Client(s.room).join('ann', k.key, k.wallet);
      s.svc.reserveNote('W1', 'char-ann', 2);
      visit(s.room, c);
      send(s.room, c, { t: 'bank', a: 'start' });
      ticks(s.room, CAST_TICKS + 5);
      expect(s.svc.balance('W1')).toBe(0);
      expect(s.svc.notes('char-ann')).toHaveLength(1);
      expect(c.notices().some((t) => /honest play/.test(t))).toBe(true);
    }
  });

  it('says so when there is nothing to bank, and when banking is not open', () => {
    const { room, c } = hero([]);
    send(room, c, { t: 'bank', a: 'start' });
    expect(c.notices().some((t) => /carry no Token Notes/.test(t))).toBe(true);
    const closed = hero([2], {}, { bank: undefined });
    send(closed.room, closed.c, { t: 'bank', a: 'start' });
    expect(closed.c.notices().some((t) => /not open/.test(t))).toBe(true);
    expect(closed.svc.balance('W1')).toBe(0);
  });

  it('leaves a note that is locked in the satchel, and banks the others', () => {
    const { svc, repo, room, c } = hero([1, 2]);
    const locked = svc.notes('char-ann')[0];
    repo.moveNote({ id: locked.id, from: 'char-ann', to: { wallet: 'W1', holder: 'char-ann' }, lockUntil: T0 + 86_400_000, now: T0 });
    send(room, c, { t: 'bank', a: 'start' });
    ticks(room, CAST_TICKS + 5);
    expect(svc.balance('W1')).toBe(2);
    expect(svc.notes('char-ann').map((n) => n.id)).toEqual([locked.id]);
    expect(c.notices().some((t) => t.includes('1 still locked'))).toBe(true);
  });

  it('leaves a note over the wallet daily limit in the satchel', () => {
    const { svc, repo, room, c } = hero([4, 5], { walletDailyReward: 10 });
    repo.insertReward({ wallet: 'W1', accountId: null, ref: 'other', amount: 3, now: T0 }); // 3 of the day's 10 paid by other means
    send(room, c, { t: 'bank', a: 'start' });
    ticks(room, CAST_TICKS + 5);
    expect(svc.balance('W1')).toBe(7); // 3 + the first note (4); the second would make 12
    expect(svc.notes('char-ann').map((n) => n.amount)).toEqual([5]);
    expect(c.notices().some((t) => t.includes("1 over today's limit"))).toBe(true);
  });
  it("never banks another hero's notes", () => {
    const s = setup();
    const ann = new Client(s.room).join('ann', 'char-ann', 'W1');
    s.svc.reserveNote('W1', 'char-bob', 3); // a note held by a hero who is not here
    s.svc.reserveNote('W1', 'char-ann', 1);
    visit(s.room, ann);
    send(s.room, ann, { t: 'bank', a: 'start' });
    ticks(s.room, CAST_TICKS + 5);
    expect(s.svc.balance('W1')).toBe(1);
    expect(s.svc.notes('char-bob')).toHaveLength(1);
  });

  it('survives a bank that throws, and leaves the notes', () => {
    const { svc, room, c } = hero([2], {}, { bank: { count: () => 1, bank: () => { throw new Error('disk full'); } } });
    send(room, c, { t: 'bank', a: 'start' });
    const spy = console.error;
    console.error = () => {};
    try {
      expect(() => ticks(room, CAST_TICKS + 5)).not.toThrow();
    } finally {
      console.error = spy;
    }
    expect(svc.notes('char-ann')).toHaveLength(1);
  });
});

describe('the bank command on the wire', () => {
  it('is read from a client, and nothing else is', () => {
    const read = (c: unknown) => { const m = parseNetClientMessage({ t: 'cmd', c }); return m && m.t === 'cmd' ? m.c : null; };
    expect(read({ t: 'bank', a: 'start' })).toEqual({ t: 'bank', a: 'start' });
    expect(read({ t: 'bank', a: 'cancel' })).toEqual({ t: 'bank', a: 'cancel' });
    for (const bad of [{ t: 'bank' }, { t: 'bank', a: 'all' }, { t: 'bank', a: 1 }, { t: 'bank', a: null }]) expect(read(bad)).toBeNull();
  });
});
