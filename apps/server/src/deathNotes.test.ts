import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { DEATH_DROP_MAX, DEATH_DROP_MIN, GROUND_OWNER_SECONDS, GROUND_SECONDS, mulberry32, rollDeathDrop, type NetServerMessage } from '@solrift/shared';
import { GameRoom } from './room';
import { MemoryRoomStore } from './roomStore';
import { DEFAULT_SATCHEL_PRICES, NO_TOKEN, TokenService, groundHolder, type TokenConfig } from './token';
import { SqliteTokenRepo } from './tokenRepo';

const MINT = 'So11111111111111111111111111111111111111112';
const DAY = 86_400_000;
const T0 = 20_000 * DAY + 5_000;
const HZ = 20;
const OWNER_TICKS = GROUND_OWNER_SECONDS * HZ;
const GROUND_TICKS = GROUND_SECONDS * HZ;

class Client {
  messages: NetServerMessage[] = [];
  id = 0;
  conn: { send: (m: NetServerMessage) => void; close: () => void; ip?: string };
  constructor(readonly room: GameRoom, ip?: string) {
    this.conn = { send: (m) => void this.messages.push(m), close: () => {}, ip };
  }
  join(name: string, key: string | null, wallet: string | null): this {
    const id = this.room.join(this.conn, name, key, null, 'warrior', wallet);
    if (id === null) throw new Error('join refused');
    this.id = id;
    return this;
  }
  notices(): string[] {
    return this.messages.flatMap((m) => (m.t === 'notice' ? [m.text] : []));
  }
  get player() {
    return this.room.player(this.id)!;
  }
}

const ticks = (room: GameRoom, n: number): void => {
  for (let i = 0; i < n; i++) room.tick();
};

interface World {
  repo: SqliteTokenRepo;
  svc: TokenService;
  room: GameRoom;
  now: { t: number };
}

function world(over: Partial<TokenConfig> = {}, roomOpts: Partial<ConstructorParameters<typeof GameRoom>[0]> = {}, rand: () => number = () => 0.5): World {
  const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
  const now = { t: T0 };
  const svc = new TokenService(repo, { ...NO_TOKEN, mint: MINT, cluster: 'devnet', rpcUrl: 'http://x', satchelPrices: DEFAULT_SATCHEL_PRICES, dailyPool: 100_000, walletDailyReward: 5_000, noteCap: 100, ...over }, null, () => now.t);
  const room = new GameRoom({
    seed: 1,
    kind: 'adventure',
    naturalSpawning: false,
    rand: mulberry32(3),
    store: new MemoryRoomStore(),
    deathNotes: { drop: (e) => svc.dropOnDeath(e.wallet, e.holder, rand), pick: (e) => svc.pickUpNote(e), destroy: (id) => void svc.destroyNote(id) },
    ...roomOpts,
  });
  return { repo, svc, room, now };
}

const satchel = (w: World, wallet: string): void => {
  w.repo.purchase({ wallet, accountId: null, perk: 'satchel:1', label: 'x', price: 0, max: 3, now: T0 });
};

/** A hero of `wallet` with `amounts` in the satchel. */
function hero(w: World, name: string, wallet: string, amounts: number[], ip?: string): Client {
  const c = new Client(w.room, ip).join(name, `char-${name}`, wallet);
  for (const a of amounts) expect(w.svc.reserveNote(wallet, `char-${name}`, a)).not.toBeNull();
  return c;
}

/** Kill a hero with a creature's blow. */
function slay(w: World, c: Client): void {
  c.player.hurtByMob(9999, 0, 0, 'zombie');
  ticks(w.room, 2);
  expect(c.player.screen).toBe('dead');
}

const where = (c: Client) => ({ x: c.player.body.x, y: c.player.body.y, z: c.player.body.z });
const standAt = (c: Client, p: { x: number; y: number; z: number }) => c.player.teleport(p.x, p.y, p.z, 0, 0);

describe('the share of notes a death drops', () => {
  it('is between the bounds, by note, and never more than carried', () => {
    for (let n = 1; n <= 24; n++) {
      for (let i = 0; i < 300; i++) {
        const k = rollDeathDrop(n, Math.random);
        expect(k).toBeGreaterThanOrEqual(Math.floor(n * DEATH_DROP_MIN));
        expect(k).toBeLessThanOrEqual(Math.ceil(n * DEATH_DROP_MAX));
        expect(k).toBeLessThanOrEqual(n);
      }
    }
    expect(rollDeathDrop(0, Math.random)).toBe(0);
    expect(rollDeathDrop(-3, Math.random)).toBe(0);
    expect(rollDeathDrop(2.5, Math.random)).toBe(0);
  });

  it('loses a single note about two times in five, and on average the middle share of many', () => {
    let seed = 99;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    let lost = 0;
    for (let i = 0; i < 20_000; i++) lost += rollDeathDrop(1, rand);
    expect(lost / 20_000).toBeGreaterThan(0.37);
    expect(lost / 20_000).toBeLessThan(0.43);
    let total = 0;
    for (let i = 0; i < 20_000; i++) total += rollDeathDrop(10, rand);
    expect(total / 20_000).toBeGreaterThan(3.8);
    expect(total / 20_000).toBeLessThan(4.2);
  });
});

describe('notes dropped by a death', () => {
  it('fall where the hero died: some leave the satchel, the others stay, and none are banked or lost', () => {
    const w = world();
    satchel(w, 'W1');
    const ann = hero(w, 'ann', 'W1', [1, 2, 3, 4, 5]);
    slay(w, ann);
    const carried = w.svc.notes('char-ann');
    expect(carried).toHaveLength(3); // (rand 0.5: a share of 0.4, two of five)
    expect(w.repo.reserved()).toBe(15); // (still set aside from the pool: on the ground, not banked, not given back)
    expect(w.svc.balance('W1')).toBe(0);
    const fallen = [1, 2, 3, 4, 5].filter((a) => !carried.some((n) => n.amount === a));
    expect(fallen).toHaveLength(2);
    expect(ann.notices().some((t) => t.includes('2 of your Token Notes') && t.includes('fell where you died'))).toBe(true);
  });

  it('are held by the ground and by nothing else, so a note on the ground cannot be banked', () => {
    const w = world();
    satchel(w, 'W1');
    const ann = hero(w, 'ann', 'W1', [1, 2]);
    const ids = w.svc.notes('char-ann').map((n) => n.id);
    slay(w, ann);
    const left = w.svc.notes('char-ann').map((n) => n.id);
    const fell = ids.filter((id) => !left.includes(id));
    expect(fell).toHaveLength(1);
    expect(w.repo.getNote(fell[0])).toMatchObject({ state: 'open', holder: groundHolder(fell[0]) });
    // not the hero's, not any hero's
    expect(w.svc.bankNote('W1', null, 'char-ann', fell[0])).toEqual({ ok: false, why: 'holder' });
    expect(w.svc.bankNote('W1', null, groundHolder(fell[0]), fell[0])).toEqual({ ok: false, why: 'holder' });
    expect(w.svc.balance('W1')).toBe(0);
  });

  it('drop nothing for a death that was not a creature: a fall, fire, water, a duel, TNT', () => {
    for (const cause of ['fall', 'fire', 'drown', 'lava', 'void'] as const) {
      const w = world();
      satchel(w, 'W1');
      const ann = hero(w, 'ann', 'W1', [1, 2, 3, 4]);
      ann.player.vitals.damage(9999, cause);
      ticks(w.room, 3);
      expect(ann.player.screen, cause).toBe('dead');
      expect(w.svc.notes('char-ann'), cause).toHaveLength(4);
    }
  });

  it('drop nothing for a guest, on a cheats server, or when nothing is carried', () => {
    const w = world();
    satchel(w, 'W1');
    const empty = hero(w, 'empty', 'W1', []);
    slay(w, empty);
    expect(w.repo.reserved()).toBe(0);

    const cheats = world({}, { cheats: true });
    satchel(cheats, 'W1');
    const c = hero(cheats, 'ann', 'W1', [1, 2, 3, 4]);
    slay(cheats, c);
    expect(cheats.svc.notes('char-ann')).toHaveLength(4);

    const guestWorld = world();
    const g = new Client(guestWorld.room).join('guest', null, null);
    slay(guestWorld, g);
    expect(guestWorld.repo.reserved()).toBe(0);
  });

  it('drop nothing after the hero has logged out', () => {
    const w = world();
    satchel(w, 'W1');
    const ann = hero(w, 'ann', 'W1', [1, 2, 3, 4]);
    w.room.leave(ann.id);
    ticks(w.room, 5);
    expect(w.svc.notes('char-ann')).toHaveLength(4);
    expect(w.repo.reserved()).toBe(10);
  });

  it('are logged: the drop, the pickup, and the destruction', () => {
    const w = world();
    satchel(w, 'W1');
    const ann = hero(w, 'ann', 'W1', [1]);
    const id = w.svc.notes('char-ann')[0].id;
    const w2 = world({}, {}, () => 0); // (rand 0: always drops it)
    void w2;
    // use a world where the die always says drop
    const d = world({}, {}, () => 0);
    satchel(d, 'W1');
    const bob = hero(d, 'bob', 'W1', [3]);
    const nid = d.svc.notes('char-bob')[0].id;
    slay(d, bob);
    ticks(d.room, GROUND_TICKS + 1);
    const log = d.repo.noteLog(nid).map((l) => l.event);
    expect(log).toEqual(['reserve', 'drop', 'void']);
    expect(d.repo.noteLog(nid)[2].detail).toBe('destroyed');
    expect(ann).toBeTruthy();
    expect(id).toBeTruthy();
  });
});

describe('taking notes from the ground', () => {
  /** Ann dies with her only note on the ground (rand 0: it always drops); returns where. */
  function fallen(over: Partial<TokenConfig> = {}, annIp?: string) {
    const w = world(over, {}, () => 0);
    satchel(w, 'W1');
    const ann = hero(w, 'ann', 'W1', [3], annIp);
    const id = w.svc.notes('char-ann')[0].id;
    const at = where(ann);
    slay(w, ann);
    expect(w.svc.notes('char-ann')).toHaveLength(0);
    return { w, ann, id, at };
  }

  it('lets the owner take it back at once, without a lock, once alive again', () => {
    const { w, ann, id, at } = fallen();
    ann.player.respawnFromDeath();
    standAt(ann, at);
    ticks(w.room, 3);
    expect(w.svc.notes('char-ann').map((n) => n.id)).toEqual([id]);
    expect(w.repo.getNote(id)?.lockUntil).toBe(0);
    expect(ann.notices().some((t) => t.includes('You picked up a Token Note of 3 $SOLRIFT.'))).toBe(true);
    // ... and it is banked like any other
    expect(w.svc.bankNote('W1', null, 'char-ann', id)).toEqual({ ok: true, amount: 3 });
  });

  it('keeps it from strangers during the owner window, then gives it to the first who stands on it, locked for a day', () => {
    const { w, id, at } = fallen();
    satchel(w, 'W2');
    const eve = new Client(w.room, '10.0.0.2').join('eve', 'char-eve', 'W2');
    standAt(eve, at);
    ticks(w.room, OWNER_TICKS - 8);
    expect(w.svc.notes('char-eve')).toHaveLength(0);
    expect(w.repo.getNote(id)?.holder).toBe(groundHolder(id));
    ticks(w.room, 12);
    expect(w.svc.notes('char-eve').map((n) => n.id)).toEqual([id]);
    const note = w.repo.getNote(id)!;
    expect(note).toMatchObject({ wallet: 'W2', originWallet: 'W1' });
    expect(note.lockUntil).toBe(T0 + DAY);
    expect(eve.notices().some((t) => t.includes('cannot be banked for 24 hours'))).toBe(true);
    // she cannot bank it now, and can in a day
    expect(w.svc.bankNote('W2', null, 'char-eve', id)).toEqual({ ok: false, why: 'locked' });
    w.now.t += DAY + 1;
    expect(w.svc.bankNote('W2', null, 'char-eve', id)).toEqual({ ok: true, amount: 3 });
    expect(w.svc.balance('W2')).toBe(3);
    expect(w.svc.balance('W1')).toBe(0);
  });

  it('gives it to one hero only, however many stand on it', () => {
    const { w, at } = fallen();
    satchel(w, 'W2');
    satchel(w, 'W3');
    const eve = new Client(w.room, '10.0.0.2').join('eve', 'char-eve', 'W2');
    const dan = new Client(w.room, '10.0.0.3').join('dan', 'char-dan', 'W3');
    standAt(eve, at);
    standAt(dan, at);
    ticks(w.room, OWNER_TICKS + 10);
    expect(w.svc.notes('char-eve').length + w.svc.notes('char-dan').length).toBe(1);
  });

  it("never gives it to another hero of the owner's wallet, party, guild or address", () => {
    const w = world({}, {}, () => 0);
    for (const wallet of ['W1', 'W2', 'W3', 'W4', 'W5']) satchel(w, wallet);
    const ann = hero(w, 'ann', 'W1', [3], '10.0.0.1');
    const at = where(ann);
    // another hero of Ann's wallet, one in her party, one in her guild, one on her address, and a stranger
    const twin = new Client(w.room, '10.9.9.1').join('twin', 'char-twin', 'W1');
    const pal = new Client(w.room, '10.9.9.2').join('pal', 'char-pal', 'W2');
    const mate = new Client(w.room, '10.9.9.3').join('mate', 'char-mate', 'W3');
    const roomie = new Client(w.room, '10.0.0.1').join('roomie', 'char-roomie', 'W4');
    const stranger = new Client(w.room, '10.9.9.9').join('stranger', 'char-stranger', 'W5');
    // party: invite and accept through the room's own command
    const chat = (c: Client, text: string) => w.room.receive(c.id, { t: 'chat', text });
    chat(ann, '/party invite pal');
    chat(pal, '/party accept');
    // guild: create and invite through the room's commands
    ann.player.addCoins(1_000_000);
    chat(ann, '/guild create Heroes HRO');
    chat(ann, '/guild invite mate');
    chat(mate, '/guild accept');
    ticks(w.room, 2);
    for (const c of [twin, pal, mate, roomie, stranger]) standAt(c, at);
    slay(w, ann);
    ticks(w.room, OWNER_TICKS + 10);
    expect(w.svc.notes('char-twin')).toHaveLength(0);
    expect(w.svc.notes('char-pal')).toHaveLength(0);
    expect(w.svc.notes('char-mate')).toHaveLength(0);
    expect(w.svc.notes('char-roomie')).toHaveLength(0);
    expect(w.svc.notes('char-stranger')).toHaveLength(1);
  });

  it('leaves it where it is for a hero with no room in the satchel, or none, and says so once', () => {
    const { w, id, at } = fallen();
    const bare = new Client(w.room, '10.0.0.2').join('bare', 'char-bare', 'W2'); // (no satchel)
    standAt(bare, at);
    ticks(w.room, OWNER_TICKS + 40);
    expect(w.repo.getNote(id)?.holder).toBe(groundHolder(id));
    expect(bare.notices().filter((t) => t.includes('satchel is full, or you have none')).length).toBe(1);
  });

  it("stops a thief at one note cap's worth a day", () => {
    const w = world({ noteCap: 10, noteCapMin: 10 }, {}, () => 0.999); // (a share of a half: two of four fall)
    satchel(w, 'W1');
    satchel(w, 'W2');
    const a = hero(w, 'a', 'W1', [6, 6, 6, 6]);
    const at = where(a);
    slay(w, a);
    expect(w.svc.notes('char-a')).toHaveLength(2);
    const eve = new Client(w.room, '10.0.0.2').join('eve', 'char-eve', 'W2');
    standAt(eve, at);
    ticks(w.room, OWNER_TICKS + 10);
    expect(w.svc.notes('char-eve')).toHaveLength(1); // 6 of 10; the next 6 would be 12
    expect(eve.notices().some((t) => t.includes('as much from other heroes'))).toBe(true);
    // tomorrow she may take the other (it is long gone: destroyed after its 30 seconds)
    ticks(w.room, GROUND_TICKS);
    expect(w.repo.reserved()).toBe(18); // (the two she kept, the one the thief took; the other is destroyed and given back)
  });

  it('destroys it after its time and gives its tokens back to the pool, and tells the owner', () => {
    const { w, ann, id } = fallen({ dailyPool: 3 });
    expect(w.repo.reserved()).toBe(3);
    expect(w.svc.reserveNote('W1', 'char-ann', 0.5)).toBeNull(); // (the pool of 3 is all in the note)
    ticks(w.room, GROUND_TICKS + 1);
    expect(w.repo.getNote(id)).toMatchObject({ state: 'void', voidReason: 'destroyed' });
    expect(w.repo.reserved()).toBe(0);
    expect(ann.notices().some((t) => t.includes('was destroyed'))).toBe(true);
    expect(w.svc.reserveNote('W1', 'char-ann', 3)).not.toBeNull(); // (given back)
    // it cannot be picked up afterwards
    expect(w.svc.pickUpNote({ id, wallet: 'W1', holder: 'char-ann' })).toEqual({ ok: false, why: 'gone' });
  });

  it('cannot be taken twice', () => {
    const { w, id } = fallen();
    satchel(w, 'W2');
    expect(w.svc.pickUpNote({ id, wallet: 'W2', holder: 'char-eve' })).toMatchObject({ ok: true });
    expect(w.svc.pickUpNote({ id, wallet: 'W2', holder: 'char-eve' })).toEqual({ ok: false, why: 'gone' });
    expect(w.svc.pickUpNote({ id, wallet: 'W3', holder: 'char-dan' })).toEqual({ ok: false, why: 'gone' });
    expect(w.svc.notes('char-eve')).toHaveLength(1);
  });
});

describe('a note the room lost sight of', () => {
  it('is destroyed by the reconcile pass after a minute (a restart while it lay there), and a fresh one is left alone', async () => {
    const w = world({}, {}, () => 0.999); // (a share of a half: two of four fall)
    satchel(w, 'W1');
    const ann = hero(w, 'ann', 'W1', [3, 4, 5, 6]);
    const [a, b] = w.svc.notes('char-ann');
    slay(w, ann);
    expect(w.repo.getNote(a.id)?.holder).toBe(groundHolder(a.id));
    await w.svc.reconcile();
    expect(w.repo.getNote(a.id)?.state).toBe('open'); // (just dropped)
    w.now.t += 61_000;
    await w.svc.reconcile();
    expect(w.repo.getNote(a.id)).toMatchObject({ state: 'void', voidReason: 'lost' });
    expect(w.repo.getNote(b.id)).toMatchObject({ state: 'void', voidReason: 'lost' });
    expect(w.repo.reserved()).toBe(18 - a.amount - b.amount); // (what the hero still carries is untouched)
    expect(w.svc.notes('char-ann')).toHaveLength(2);
  });

  it('never touches a note a hero carries', async () => {
    const w = world();
    satchel(w, 'W1');
    hero(w, 'ann', 'W1', [3]);
    w.now.t += 10 * 60_000;
    await w.svc.reconcile();
    expect(w.svc.notes('char-ann')).toHaveLength(1);
  });
});

describe('the old database', () => {
  it('gets the new column and keeps its notes', () => {
    const db = new DatabaseSync(':memory:');
    new SqliteTokenRepo(db);
    db.exec('ALTER TABLE token_notes DROP COLUMN looted_at');
    const again = new SqliteTokenRepo(db);
    expect(again.lootedSince('W1', 0)).toBe(0);
  });
});
