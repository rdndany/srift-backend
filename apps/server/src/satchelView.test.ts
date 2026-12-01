import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ADVENTURE_SEED, NPCS, STASHKEEPER, makeGenerator, mulberry32, parseNetClientMessage, type AdventureWorldGenerator, type Command, type NetServerMessage, type SatchelView } from '@solrift/shared';
import { GameRoom } from './room';
import { MemoryRoomStore } from './roomStore';
import { DEFAULT_SATCHEL_PRICES, NO_TOKEN, TokenService } from './token';
import { SqliteTokenRepo } from './tokenRepo';

const generator = makeGenerator(ADVENTURE_SEED, 'adventure') as AdventureWorldGenerator;
const MINT = 'So11111111111111111111111111111111111111112';
const T0 = 20_000 * 86_400_000 + 5_000;

class Client {
  messages: NetServerMessage[] = [];
  id = 0;
  conn = { send: (m: NetServerMessage) => this.messages.push(m), close: () => {} };
  constructor(readonly room: GameRoom) {}
  join(name: string, account: string, wallet: string): this {
    const id = this.room.join(this.conn, name, account, null, 'warrior', wallet);
    if (id === null) throw new Error('join refused');
    this.id = id;
    return this;
  }
  views(): SatchelView[] {
    return this.messages.flatMap((m) => (m.t === 'satchel' ? [m.view] : []));
  }
  last(): SatchelView | undefined {
    return this.views().at(-1);
  }
}

const ticks = (room: GameRoom, n: number): void => {
  for (let i = 0; i < n; i++) room.tick();
};

function setup(satchel = true, deaths = false) {
  const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
  const svc = new TokenService(repo, { ...NO_TOKEN, mint: MINT, cluster: 'devnet', rpcUrl: 'http://x', satchelPrices: DEFAULT_SATCHEL_PRICES, dailyPool: 100_000, walletDailyReward: 500 }, null, () => T0);
  if (satchel) repo.purchase({ wallet: 'W1', accountId: null, perk: 'satchel:1', label: 'x', price: 0, max: 3, now: T0 });
  const room = new GameRoom({
    seed: 1,
    kind: 'adventure',
    naturalSpawning: false,
    rand: mulberry32(3),
    store: new MemoryRoomStore(),
    deathNotes: deaths ? { drop: (e) => svc.dropOnDeath(e.wallet, e.holder, () => 0.999), pick: (e) => svc.pickUpNote(e), destroy: (id) => void svc.destroyNote(id) } : undefined,
    bank: { count: (h) => svc.notes(h).length, view: (w, h) => svc.satchelView(w, h), bank: (e) => svc.bankAll(e.wallet, e.account, e.holder) },
  });
  return { svc, room };
}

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
  room.receive(c.id, msg!);
  ticks(room, 1);
}

describe('the satchel view a player is sent', () => {
  it('shows the slots and the notes, at once when a note is added and not again while nothing changes', () => {
    const { svc, room } = setup();
    const c = new Client(room).join('ann', 'char-ann', 'W1');
    ticks(room, 25);
    expect(c.last()).toMatchObject({ slots: 6, size: 6, notes: [], cast: null, ground: [] });
    expect(svc.reserveNote('W1', 'char-ann', 1.25)).not.toBeNull();
    ticks(room, 25);
    const v = c.last()!;
    expect(v.notes).toHaveLength(1);
    expect(v.notes[0]).toMatchObject({ amount: 1.25, lockLeft: 0 });
    expect(v.notes[0].expireLeft).toBeGreaterThan(0);
    const n = c.views().length;
    ticks(room, 100);
    expect(c.views().length).toBe(n);
  });

  it('says nothing to a hero with no satchel and nothing near it, and nothing to a guest', () => {
    const { room } = setup(false);
    const c = new Client(room).join('bob', 'char-bob', 'W2');
    ticks(room, 60);
    expect(c.views()).toHaveLength(0);
  });

  it('shows the banking cast at once and takes it away when it is done', () => {
    const { svc, room } = setup();
    const c = new Client(room).join('ann', 'char-ann', 'W1');
    svc.reserveNote('W1', 'char-ann', 2);
    visit(room, c);
    send(room, c, { t: 'bank', a: 'start' });
    expect(c.last()!.cast).toEqual({ total: 4000, left: 4000 });
    ticks(room, 4 * 20 + 25);
    expect(c.last()).toMatchObject({ cast: null, notes: [] });
  });

  it('shows the notes lying near a hero: the owner as its own, a stranger as one it must wait for', () => {
    const { svc, room } = setup(true, true);
    const ann = new Client(room).join('ann', 'char-ann', 'W1');
    const eve = new Client(room).join('eve', 'char-eve', 'W9');
    for (const a of [1, 2, 3, 4]) expect(svc.reserveNote('W1', 'char-ann', a)).not.toBeNull();
    ticks(room, 25);
    expect(ann.last()!.notes).toHaveLength(4);
    room.player(ann.id)!.hurtByMob(9999, 0, 0, 'zombie');
    ticks(room, 3);
    // (rand 0.999 on a stack of four: two fall)
    const mine = ann.last()!;
    expect(mine.ground.length).toBeGreaterThanOrEqual(1);
    expect(mine.notes.length + mine.ground.length).toBe(4);
    expect(mine.ground.every((x) => x.mine && x.ownerLeft > 0 && x.ownerLeft <= 10 && x.left > x.ownerLeft && x.left <= 30)).toBe(true);
    const b = room.player(ann.id)!.body;
    room.player(eve.id)!.teleport(b.x + 6, b.y, b.z, 0, 0);
    ticks(room, 25);
    const theirs = eve.last()!;
    expect(theirs.ground.map((x) => x.id).sort()).toEqual(mine.ground.map((x) => x.id).sort());
    expect(theirs.ground.every((x) => !x.mine && x.ownerLeft > 0)).toBe(true);
    // after the owner's window the stranger sees it as free to take
    ticks(room, 11 * 20);
    expect(eve.last()!.ground.every((x) => x.ownerLeft === 0)).toBe(true);
  });

  it('says how long banking is shut after a fight, and banking needs no Stashkeeper', () => {
    const { svc, room } = setup();
    const c = new Client(room).join('ann', 'char-ann', 'W1');
    svc.reserveNote('W1', 'char-ann', 2);
    ticks(room, 25);
    expect(c.last()!.bankIn).toBe(0);
    room.player(c.id)!.hurtByMob(1, 0, 0, 'zombie');
    ticks(room, 25);
    expect(c.last()!.bankIn).toBeGreaterThan(0);
    expect(c.last()!.bankIn).toBeLessThanOrEqual(10);
    ticks(room, 10 * 20);
    expect(c.last()!.bankIn).toBe(0);
    send(room, c, { t: 'bank', a: 'start' });
    ticks(room, 4 * 20 + 25);
    expect(svc.balance('W1')).toBe(2);
  });
});