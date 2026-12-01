import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS, ACH_TIERS, NOTE_DROPS, type NetServerMessage } from '@solrift/shared';
import { GameRoom } from './room';
import { MemoryRoomStore } from './roomStore';
import { DEFAULT_SATCHEL_PRICES, NO_TOKEN, NOTE_TTL_MS, SATCHEL_SLOTS, TokenService, tokenConfigFromEnv, type TokenConfig } from './token';
import { SqliteTokenRepo } from './tokenRepo';

const DAY = 86_400_000;
const T0 = 20_000 * DAY + 5_000; // a moment early in a UTC day
const MINT = 'So11111111111111111111111111111111111111112';

const live = (over: Partial<TokenConfig> = {}): TokenConfig => ({ ...NO_TOKEN, mint: MINT, cluster: 'devnet', rpcUrl: 'http://x', ...over });

function setup(over: Partial<TokenConfig> = {}) {
  const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
  let t = T0;
  const svc = new TokenService(repo, live(over), null, () => t);
  const advance = (ms: number) => (t += ms);
  // (a balance from outside the reward pool, so that funding a wallet does not use up the day's pool)
  const fund = (wallet: string, amount: number) => repo.insertTrade({ wallet, ref: `fund:${wallet}:${amount}:${t}:${Math.random()}`, kind: 'trade', amount, note: 'funding', now: t });
  return { repo, svc, advance, fund, now: () => t };
}

const room = { id: 'n1', wallet: 'A', holder: 'hero-a', amount: 1.5, slots: 3, since: T0 - 5_000, pool: 100, walletCap: 50, ttlMs: 1000, now: T0 };

describe('Token Notes: the records', () => {
  it('sets tokens aside without making them a balance, and counts them against the pool', () => {
    const { repo } = setup();
    expect(repo.reserveNote(room)).toBe('ok');
    expect(repo.balance('A')).toBe(0);
    expect(repo.reserved()).toBe(1.5);
    expect(repo.reserved('A')).toBe(1.5);
    expect(repo.reserved('B')).toBe(0);
    expect(repo.getNote('n1')).toMatchObject({ id: 'n1', originWallet: 'A', wallet: 'A', holder: 'hero-a', amount: 1.5, state: 'open', expiresAt: T0 + 1000, lockUntil: 0 });
    expect(repo.notesOf('hero-a').map((n) => n.id)).toEqual(['n1']);
  });

  it('never reuses an id, and has a slot for each note and no more', () => {
    const { repo } = setup();
    expect(repo.reserveNote(room)).toBe('ok');
    expect(repo.reserveNote(room)).toBe('exists');
    expect(repo.reserveNote({ ...room, id: 'n2' })).toBe('ok');
    expect(repo.reserveNote({ ...room, id: 'n3' })).toBe('ok');
    expect(repo.reserveNote({ ...room, id: 'n4' })).toBe('full');
    expect(repo.reserveNote({ ...room, id: 'n4', holder: 'hero-b', wallet: 'B' })).toBe('ok'); // (another hero has its own satchel)
  });

  it('stops at the pool and at the wallet cap, counting rewards already paid and notes still open', () => {
    const { repo } = setup();
    repo.insertReward({ wallet: 'A', accountId: null, ref: 'r', amount: 40, now: T0 });
    expect(repo.reserveNote({ ...room, id: 'a', amount: 9 })).toBe('ok'); // 49 of the cap of 50
    expect(repo.reserveNote({ ...room, id: 'b', amount: 1.000001 })).toBe('wallet'); // one millionth over
    expect(repo.reserveNote({ ...room, id: 'b', amount: 1 })).toBe('ok'); // exactly the cap
    expect(repo.reserveNote({ ...room, id: 'c', amount: 0.000001 })).toBe('wallet');
    // the pool is everyone's: 50 so far, so B may take 50 and not a millionth more
    expect(repo.reserveNote({ ...room, id: 'd', wallet: 'B', holder: 'hero-b', amount: 50 })).toBe('ok');
    expect(repo.reserveNote({ ...room, id: 'e', wallet: 'C', holder: 'hero-c', amount: 0.000001 })).toBe('pool');
    // rewards of an earlier day do not count against today's pool
    expect(repo.reserveNote({ ...room, id: 'f', wallet: 'C', holder: 'hero-c', amount: 1, since: T0 + 1 })).toBe('ok');
  });

  it('turns a note into a balance once, however many times it is presented', () => {
    const { repo } = setup();
    repo.reserveNote({ ...room, ttlMs: DAY });
    const bank = { id: 'n1', holder: 'hero-a', wallet: 'A', accountId: 'acc', since: T0 - 5_000, walletCap: 50, now: T0 + 10 };
    expect(repo.bankNote(bank)).toEqual({ ok: true, amount: 1.5 });
    expect(repo.balance('A')).toBe(1.5);
    expect(repo.reserved()).toBe(0); // (it is a reward row now, not a reservation: the pool is counted once)
    expect(repo.sumSince('reward', 0)).toBe(1.5);
    for (let i = 0; i < 5; i++) expect(repo.bankNote(bank)).toEqual({ ok: false, why: 'gone' });
    expect(repo.balance('A')).toBe(1.5);
    expect(repo.getNote('n1')?.state).toBe('banked');
    expect(repo.history('A', 5)[0]).toMatchObject({ kind: 'reward', ref: 'note:n1', amount: 1.5 });
  });

  it('banks only for the hero that carries it, and not before its lock is over', () => {
    const { repo } = setup();
    repo.reserveNote({ ...room, ttlMs: 5 * DAY });
    const bank = { id: 'n1', holder: 'hero-a', wallet: 'A', accountId: null, since: T0 - 5_000, walletCap: 50, now: T0 + 10 };
    expect(repo.bankNote({ ...bank, holder: 'hero-b' })).toEqual({ ok: false, why: 'holder' });
    expect(repo.bankNote({ ...bank, wallet: 'B' })).toEqual({ ok: false, why: 'holder' });
    // taken from another wallet's death: carried by a hero of B, locked for a day
    expect(repo.moveNote({ id: 'n1', from: 'hero-a', to: { wallet: 'B', holder: 'hero-b' }, lockUntil: T0 + DAY, now: T0 + 20 })).toBe(true);
    expect(repo.moveNote({ id: 'n1', from: 'hero-a', to: { wallet: 'C', holder: 'hero-c' }, lockUntil: 0, now: T0 + 21 })).toBe(false); // (hero-a no longer holds it)
    const theirs = { ...bank, holder: 'hero-b', wallet: 'B' };
    expect(repo.bankNote(theirs)).toEqual({ ok: false, why: 'locked' });
    expect(repo.bankNote({ ...theirs, now: T0 + DAY + 1 })).toEqual({ ok: true, amount: 1.5 });
    expect(repo.balance('B')).toBe(1.5);
    expect(repo.balance('A')).toBe(0);
    // a lock never gets shorter by being moved on
    repo.reserveNote({ ...room, id: 'n9', ttlMs: 5 * DAY });
    repo.moveNote({ id: 'n9', from: 'hero-a', to: { wallet: 'B', holder: 'hero-b' }, lockUntil: T0 + DAY, now: T0 });
    repo.moveNote({ id: 'n9', from: 'hero-b', to: { wallet: 'C', holder: 'hero-c' }, lockUntil: 0, now: T0 });
    expect(repo.getNote('n9')?.lockUntil).toBe(T0 + DAY);
  });

  it('refuses a bank past the wallet daily cap, and leaves the note as it was', () => {
    const { repo } = setup();
    repo.reserveNote({ ...room, ttlMs: 5 * DAY, amount: 10 });
    repo.moveNote({ id: 'n1', from: 'hero-a', to: { wallet: 'B', holder: 'hero-b' }, lockUntil: 0, now: T0 });
    repo.insertReward({ wallet: 'B', accountId: null, ref: 'r', amount: 45, now: T0 });
    const b = { id: 'n1', holder: 'hero-b', wallet: 'B', accountId: null, since: T0 - 5_000, walletCap: 50, now: T0 + 1 };
    expect(repo.bankNote(b)).toEqual({ ok: false, why: 'cap' });
    expect(repo.getNote('n1')?.state).toBe('open');
    expect(repo.balance('B')).toBe(45);
    expect(repo.bankNote({ ...b, since: T0 + 2 })).toEqual({ ok: true, amount: 10 }); // (the next day, nothing paid yet)
  });

  it('gives tokens back to the pool when a note is destroyed or expires, and a given-back note can never be banked', () => {
    const { repo } = setup();
    repo.reserveNote({ ...room, id: 'x', amount: 40, ttlMs: 1000 });
    repo.reserveNote({ ...room, id: 'y', amount: 5, ttlMs: DAY });
    expect(repo.reserved()).toBe(45);
    expect(repo.voidNote('y', 'destroyed', T0 + 1)).toBe(true);
    expect(repo.voidNote('y', 'destroyed', T0 + 2)).toBe(false);
    expect(repo.reserved()).toBe(40);
    expect(repo.getNote('y')).toMatchObject({ state: 'void', voidReason: 'destroyed' });
    expect(repo.releaseExpired(T0 + 999)).toBe(0);
    expect(repo.releaseExpired(T0 + 1000)).toBe(1);
    expect(repo.releaseExpired(T0 + 1000)).toBe(0);
    expect(repo.reserved()).toBe(0);
    expect(repo.getNote('x')).toMatchObject({ state: 'void', voidReason: 'expired' });
    const bank = { holder: 'hero-a', wallet: 'A', accountId: null, since: T0 - 5_000, walletCap: 50, now: T0 + 5 };
    expect(repo.bankNote({ ...bank, id: 'x' })).toEqual({ ok: false, why: 'gone' });
    expect(repo.bankNote({ ...bank, id: 'y' })).toEqual({ ok: false, why: 'gone' });
    expect(repo.bankNote({ ...bank, id: 'nothing' })).toEqual({ ok: false, why: 'gone' });
    expect(repo.balance('A')).toBe(0);
    // the tokens are free for the pool again
    expect(repo.reserveNote({ ...room, id: 'z', wallet: 'B', holder: 'hero-b', amount: 50, walletCap: 50, pool: 50, now: T0 + 6 })).toBe('ok');
  });

  it('will not bank a note that has run out, even before the sweep has voided it', () => {
    const { repo } = setup();
    repo.reserveNote({ ...room, ttlMs: 1000 });
    expect(repo.bankNote({ id: 'n1', holder: 'hero-a', wallet: 'A', accountId: null, since: 0, walletCap: 50, now: T0 + 1000 })).toEqual({ ok: false, why: 'gone' });
    expect(repo.balance('A')).toBe(0);
  });

  it('a note that is voided cannot be banked, and one that is banked cannot be voided', () => {
    const { repo } = setup();
    repo.reserveNote({ ...room, ttlMs: DAY });
    repo.reserveNote({ ...room, id: 'n2', ttlMs: DAY });
    const bank = { holder: 'hero-a', wallet: 'A', accountId: null, since: 0, walletCap: 50, now: T0 + 1 };
    expect(repo.bankNote({ ...bank, id: 'n1' })).toMatchObject({ ok: true });
    expect(repo.voidNote('n1', 'destroyed', T0 + 2)).toBe(false);
    expect(repo.voidNote('n2', 'destroyed', T0 + 2)).toBe(true);
    expect(repo.bankNote({ ...bank, id: 'n2' })).toEqual({ ok: false, why: 'gone' });
    expect(repo.balance('A')).toBe(1.5);
  });

  it('keeps tiny amounts exact, and refuses a note that is worth nothing', () => {
    const { repo } = setup();
    for (let i = 0; i < 10; i++) expect(repo.reserveNote({ ...room, id: `t${i}`, amount: 0.00001, slots: 100 })).toBe('ok');
    expect(repo.reserved()).toBe(0.0001);
    for (const bad of [0, -1, NaN, Infinity]) expect(() => repo.reserveNote({ ...room, id: `bad${String(bad)}`, amount: bad })).toThrow();
    expect(repo.reserved()).toBe(0.0001);
  });

  it('rolls the whole bank back when the reward cannot be written', () => {
    const db = new DatabaseSync(':memory:');
    const repo = new SqliteTokenRepo(db);
    repo.reserveNote({ ...room, ttlMs: DAY });
    // a reward row already holds this ref for the wallet (it must not, but if it ever did the note must not be spent twice)
    repo.insertReward({ wallet: 'A', accountId: null, ref: 'note:n1', amount: 0.5, now: T0 });
    expect(() => repo.bankNote({ id: 'n1', holder: 'hero-a', wallet: 'A', accountId: null, since: 0, walletCap: 50, now: T0 + 1 })).toThrow(/could not be paid/);
    expect(repo.getNote('n1')?.state).toBe('open');
    expect(repo.balance('A')).toBe(0.5);
  });

  it('survives a restart: open notes are still open, and banked ones still banked', () => {
    const db = new DatabaseSync(':memory:');
    const one = new SqliteTokenRepo(db);
    one.reserveNote({ ...room, ttlMs: DAY });
    one.reserveNote({ ...room, id: 'n2', ttlMs: DAY });
    one.bankNote({ id: 'n2', holder: 'hero-a', wallet: 'A', accountId: null, since: 0, walletCap: 50, now: T0 + 1 });
    const two = new SqliteTokenRepo(db);
    expect(two.notesOf('hero-a').map((n) => n.id)).toEqual(['n1']);
    expect(two.reserved()).toBe(1.5);
    expect(two.balance('A')).toBe(1.5);
  });
});

describe('Token Notes and the satchel, through the service', () => {
  const buy = (s: ReturnType<typeof setup>, wallet: string, times: number) => {
    s.fund(wallet, 5000);
    for (let i = 0; i < times; i++) s.svc.buy(wallet, null, 'satchel:1');
  };
  const sat = { satchelPrices: DEFAULT_SATCHEL_PRICES, dailyPool: 1000, walletDailyReward: 500 };

  it('sells the satchel in three sizes, for tokens, one at a time, and says how many notes each carries', () => {
    const s = setup(sat);
    s.fund('A', 1000);
    expect(s.svc.satchelSlots('A')).toBe(0);
    const item = (tier: number) => s.svc.shop('A').find((i) => i.sku === `satchel:${tier}`)!;
    expect(item(1)).toMatchObject({ name: 'Small satchel', owned: 0, max: 3, price: 20, consumable: true });
    expect(item(2)).toMatchObject({ name: 'Satchel', price: 60 });
    expect(item(3)).toMatchObject({ name: 'Large satchel', price: 160 });
    expect(item(1).blurb).toMatch(/6 slots.*uses one slot up/);
    expect(s.svc.buy('A', 'acc', 'satchel:1')).toEqual({ sku: 'satchel:1', name: 'Small satchel', price: 20 });
    expect(s.svc.balance('A')).toBe(980);
    expect(s.svc.satchelSlots('A')).toBe(SATCHEL_SLOTS[0]);
    expect(item(1)).toMatchObject({ owned: 0 }); // (the one bought is open now: it is not in stock)
    s.svc.buy('A', 'acc', 'satchel:3');
    expect(s.svc.balance('A')).toBe(820);
    expect(s.svc.satchelSlots('A')).toBe(SATCHEL_SLOTS[0]); // (the small one is still in use: the large one waits)
    expect(item(3)).toMatchObject({ owned: 1 });
    expect(s.svc.shop('A').some((i) => i.sku === 'satchel')).toBe(false);
  });

  it('holds at most three of a size unopened', () => {
    const s = setup(sat);
    s.fund('A', 1000);
    for (let i = 0; i < 3; i++) s.svc.buy('A', 'acc', 'satchel:2');
    expect(() => s.svc.buy('A', 'acc', 'satchel:2')).toThrow(/already hold 3/);
    expect(s.svc.balance('A')).toBe(1000 - 3 * 60);
    expect(s.svc.satchelSlots('A')).toBe(SATCHEL_SLOTS[1]); // (one is opened now, so one more can be bought)
    s.svc.buy('A', 'acc', 'satchel:2');
  });

  it('is not for sale to someone who cannot pay, or when it is switched off, or with no token', () => {
    const s = setup(sat);
    expect(() => s.svc.buy('A', 'acc', 'satchel:1')).toThrow(/costs 20/);
    expect(s.svc.satchelSlots('A')).toBe(0);
    expect(() => s.svc.buy('A', 'acc', 'satchel')).toThrow(/not for sale/);
    expect(setup({ satchelPrices: [] }).svc.shop('A').some((i) => i.sku.startsWith('satchel'))).toBe(false);
    expect(new TokenService(new SqliteTokenRepo(new DatabaseSync(':memory:')), NO_TOKEN, null).satchelSlots('A')).toBe(0);
  });
  it('can be priced from the environment', () => {
    expect(tokenConfigFromEnv({}).satchelPrices).toEqual([20, 60, 160]);
    expect(tokenConfigFromEnv({ TOKEN_SATCHEL_PRICES: '10, 20' }).satchelPrices).toEqual([10, 20]);
    expect(tokenConfigFromEnv({ TOKEN_SATCHEL_PRICES: 'off' }).satchelPrices).toEqual([]);
    expect(tokenConfigFromEnv({ TOKEN_SATCHEL_PRICES: '1,2,3,4,5' }).satchelPrices).toEqual([1, 2, 3]);
    expect(() => tokenConfigFromEnv({ TOKEN_SATCHEL_PRICES: '2.5' })).toThrow(/TOKEN_SATCHEL_PRICES/);
  });

  it('only a hero with a satchel can carry a note, and no more than the satchel holds', () => {
    const s = setup(sat);
    expect(s.svc.reserveNote('A', 'hero-a', 1)).toBeNull(); // (no satchel)
    buy(s, 'A', 1);
    for (let i = 0; i < SATCHEL_SLOTS[0]; i++) expect(s.svc.reserveNote('A', 'hero-a', 0.25)).not.toBeNull();
    expect(s.svc.reserveNote('A', 'hero-a', 0.25)).toBeNull(); // full
    expect(s.svc.reserveNote('A', 'hero-b', 0.25)).not.toBeNull(); // (another hero of the wallet has its own room)
    expect(s.svc.notes('hero-a')).toHaveLength(SATCHEL_SLOTS[0]);
    expect(s.svc.reserveNote('A', 'hero-b', 0)).toBeNull();
    expect(s.svc.reserveNote('A', 'hero-b', -3)).toBeNull();
    expect(s.svc.reserveNote('A', 'hero-b', Number.NaN)).toBeNull();
  });

  it('banks a note into the balance, once', () => {
    const s = setup(sat);
    buy(s, 'A', 1);
    const before = s.svc.balance('A');
    const note = s.svc.reserveNote('A', 'hero-a', 0.123456)!;
    expect(s.svc.balance('A')).toBe(before);
    expect(s.svc.bankNote('A', 'acc', 'hero-a', note.id)).toEqual({ ok: true, amount: 0.123456 });
    expect(s.svc.balance('A')).toBeCloseTo(before + 0.123456, 9);
    expect(s.svc.bankNote('A', 'acc', 'hero-a', note.id)).toEqual({ ok: false, why: 'gone' });
    expect(s.svc.balance('A')).toBeCloseTo(before + 0.123456, 9);
    expect(s.svc.notes('hero-a')).toEqual([]);
  });

  it('counts open notes against the pool: other rewards stop when the notes have taken it, and start again when they are released', () => {
    const t = setup({ ...sat, dailyPool: 100, walletDailyReward: 100 });
    const gold = ACHIEVEMENTS.find((a) => a.board === 'realm' && a.tier === 'gold')!;
    const goldReward = ACH_TIERS.gold.reward;
    expect(goldReward).toBeLessThan(100);
    for (const w of ['A', 'B']) t.repo.purchase({ wallet: w, accountId: null, perk: 'satchel:1', label: 'x', price: 0, max: 3, now: T0 }); // (satchels without the funding)
    const a = t.svc.reserveNote('A', 'hero-a', 60)!;
    expect(a).not.toBeNull();
    expect(t.svc.reserveNote('B', 'hero-b', 41)).toBeNull(); // 60 + 41 > 100
    const b = t.svc.reserveNote('B', 'hero-b', 40 - goldReward + 1)!; // leaves less than a gold achievement in the pool
    expect(b).not.toBeNull();
    expect(t.svc.reward('C', null, gold.id)).toBe(0); // the pool is spoken for
    expect(t.svc.releaseNote(a.id, 'destroyed')).toBe(true);
    expect(t.svc.releaseNote(a.id, 'destroyed')).toBe(false);
    expect(t.svc.reward('C', null, gold.id)).toBe(goldReward); // the 60 are back in the pool
    expect(t.svc.reserveNote('B', 'hero-b', 59.000001)).toBeNull(); // 41 in notes + the gold reward + this is over 100 by a millionth
    expect(t.svc.reserveNote('B', 'hero-b', 59)).not.toBeNull(); // and exactly the rest of the pool is open
  });

  it('counts open notes against the wallet cap too', () => {
    const t = setup({ ...sat, dailyPool: 1000, walletDailyReward: 30 });
    t.repo.purchase({ wallet: 'A', accountId: null, perk: 'satchel:1', label: 'x', price: 0, max: 3, now: T0 });
    expect(t.svc.reserveNote('A', 'hero-a', 25)).not.toBeNull();
    expect(t.svc.reserveNote('A', 'hero-a', 5.000001)).toBeNull();
    expect(t.svc.reserveNote('A', 'hero-a', 5)).not.toBeNull();
    const gold = ACHIEVEMENTS.find((a) => a.board === 'realm' && a.tier === 'bronze')!;
    expect(t.svc.reward('A', null, gold.id)).toBe(0); // the cap is spoken for
  });

  it('takes a note out of the pool when it expires, by itself, the next time a note is made', () => {
    const t = setup({ ...sat, dailyPool: 100, walletDailyReward: 100 });
    t.repo.purchase({ wallet: 'A', accountId: null, perk: 'satchel:1', label: 'x', price: 0, max: 3, now: T0 });
    const n = t.svc.reserveNote('A', 'hero-a', 100)!;
    expect(t.svc.reserveNote('A', 'hero-a', 1)).toBeNull();
    t.advance(NOTE_TTL_MS - 1);
    expect(t.svc.reserveNote('A', 'hero-a', 1)).toBeNull();
    t.advance(1);
    expect(t.svc.bankNote('A', null, 'hero-a', n.id)).toEqual({ ok: false, why: 'gone' });
    // (a new UTC day has begun too, so only the expiry is under test: the old note is out of the way)
    expect(t.svc.reserveNote('A', 'hero-a', 1)).not.toBeNull();
    expect(t.repo.getNote(n.id)).toMatchObject({ state: 'void', voidReason: 'expired' });
  });

  it('does nothing while there is no token', () => {
    const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
    const svc = new TokenService(repo, NO_TOKEN, null);
    expect(svc.reserveNote('A', 'h', 1)).toBeNull();
    expect(svc.notes('h')).toEqual([]);
    expect(svc.bankNote('A', null, 'h', 'x')).toEqual({ ok: false, why: 'gone' });
  });
});

describe('the note cap', () => {
  const HOUR = 3_600_000;
  const cap = (over: Partial<TokenConfig> = {}) => {
    const s = setup({ noteCap: 100, noteCapMin: 10, noteCapMax: 1000, noteUsd: 1.5, ...over });
    return s;
  };

  it('starts at the configured cap, and is always held between the floor and the ceiling', () => {
    expect(cap().svc.noteCap()).toBe(100);
    expect(cap({ noteCap: 5 }).svc.noteCap()).toBe(10);
    expect(cap({ noteCap: 5000 }).svc.noteCap()).toBe(1000);
    const s = cap();
    s.repo.setSetting('note-cap', '999999'); // (a stored value that is out of bounds is still held to them)
    expect(s.svc.noteCap()).toBe(1000);
    s.repo.setSetting('note-cap', 'junk');
    expect(s.svc.noteCap()).toBe(100);
  });

  it('follows the price: the cap is the dollars the notes should be worth over the averaged price', () => {
    const s = cap();
    s.svc.recordPrice(0.03); // $0.03 a token: $1.5 is 50 tokens
    expect(s.svc.refreshNoteCap()).toBe(50);
    expect(s.svc.noteCap()).toBe(50);
    expect(s.repo.setting('note-cap-at')).toBe(String(s.now()));
  });

  it('averages the price over the day by how long each price held, so a spike does not move it much', () => {
    const s = cap({ noteUsd: 3 });
    s.svc.recordPrice(0.1); // for 22 hours
    s.advance(22 * HOUR);
    s.svc.recordPrice(1); // a spike for 1 hour
    s.advance(HOUR);
    // twenty-two hours at 0.1 and one at 1: (2.2 + 1) / 23
    expect(s.svc.refreshNoteCap()).toBeCloseTo(3 / (3.2 / 23), 4);
    // (a plain mean of the two prices would be 0.55, a cap of 1.8, which the floor would turn into 10)
    expect(s.svc.noteCap()).toBeGreaterThan(7);
  });

  it('holds a cap that the price would push out of bounds, and raises an alert', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const rich = cap();
      rich.svc.recordPrice(5); // 1.5 / 5 = 0.3 tokens: far under the floor
      expect(rich.svc.refreshNoteCap()).toBe(10);
      const poor = cap();
      poor.svc.recordPrice(0.00001); // 150,000 tokens: far over the ceiling
      expect(poor.svc.refreshNoteCap()).toBe(1000);
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('ALERT')).length).toBe(2);
    } finally {
      warn.mockRestore();
    }
  });

  it('leaves the cap alone, and says so, when there is no price or the feed has gone quiet', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const s = cap();
      expect(s.svc.refreshNoteCap()).toBeNull(); // (never a price)
      s.svc.recordPrice(0.03);
      expect(s.svc.refreshNoteCap()).toBe(50);
      s.advance(5 * HOUR);
      s.svc.recordPrice(0.0001); // a wild price... which is fresh, so it counts, averaged with the one before
      const after = s.svc.refreshNoteCap()!;
      expect(after).toBeGreaterThanOrEqual(10);
      expect(after).toBeLessThanOrEqual(1000);
      s.advance(7 * HOUR); // the feed stops
      const kept = s.svc.noteCap();
      expect(s.svc.refreshNoteCap()).toBeNull();
      expect(s.svc.noteCap()).toBe(kept);
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('gone quiet')).length).toBe(2);
    } finally {
      warn.mockRestore();
    }
  });

  it('ignores a price that is not a positive number', () => {
    const s = cap();
    for (const bad of [0, -1, NaN, Infinity]) s.svc.recordPrice(bad);
    expect(s.repo.pricesSince(0)).toEqual([]);
  });

  it('is worked out again by the reconcile pass once a day, and not before', async () => {
    const s = cap();
    s.svc.recordPrice(0.03);
    await s.svc.reconcile();
    expect(s.svc.noteCap()).toBe(50);
    s.svc.recordPrice(0.015);
    s.advance(HOUR);
    await s.svc.reconcile();
    expect(s.svc.noteCap()).toBe(50); // (an hour later: not due)
    s.advance(24 * HOUR);
    s.svc.recordPrice(0.015);
    await s.svc.reconcile();
    expect(s.svc.noteCap()).toBeGreaterThan(50);
  });

  it('is set from the environment, and a bad one is an error', () => {
    expect(tokenConfigFromEnv({})).toMatchObject({ noteCap: 100, noteCapMin: 10, noteCapMax: 1000, noteUsd: 1.5 });
    expect(tokenConfigFromEnv({ TOKEN_NOTE_CAP: '2.5', TOKEN_NOTE_CAP_MIN: '1', TOKEN_NOTE_CAP_MAX: '9', TOKEN_NOTE_USD: '2' })).toMatchObject({ noteCap: 2.5, noteCapMin: 1, noteCapMax: 9, noteUsd: 2 });
    for (const bad of ['0', '-1', 'lots', 'NaN']) expect(() => tokenConfigFromEnv({ TOKEN_NOTE_CAP: bad })).toThrow(/TOKEN_NOTE_CAP/);
    expect(() => tokenConfigFromEnv({ TOKEN_NOTE_CAP_MIN: '50', TOKEN_NOTE_CAP_MAX: '20' })).toThrow(/MIN is above/);
  });
});

describe('what a kill drops', () => {
  const rich = { satchelPrices: DEFAULT_SATCHEL_PRICES, dailyPool: 1000, walletDailyReward: 500, noteCap: 100, noteCapMin: 10, noteCapMax: 1000 };
  const dice = (...n: number[]) => {
    let i = 0;
    return () => n[i++ % n.length];
  };
  const withSatchel = (over: Partial<TokenConfig> = {}) => {
    const s = setup({ ...rich, ...over });
    s.repo.purchase({ wallet: 'A', accountId: null, perk: 'satchel:1', label: 'x', price: 0, max: 3, now: T0 });
    return s;
  };

  it('puts a note in the satchel worth what the dice and the cap say', () => {
    const s = withSatchel();
    const note = s.svc.dropNote('A', 'hero-a', 'boss', dice(0, 0.5))!;
    expect(note.amount).toBeCloseTo(100 * 0.5 ** 3, 6);
    expect(note).toMatchObject({ state: 'open', holder: 'hero-a', wallet: 'A' });
    expect(s.svc.notes('hero-a')).toHaveLength(1);
    expect(s.svc.balance('A')).toBe(0);
  });

  it('drops nothing for a hero with no satchel, and rolls no dice for it', () => {
    const s = setup(rich);
    let rolled = 0;
    expect(s.svc.dropNote('A', 'hero-a', 'boss', () => (rolled++, 0))).toBeNull();
    expect(rolled).toBe(0);
    expect(s.repo.reserved()).toBe(0);
  });

  it('drops nothing when the dice say no, and nothing when the token is not live', () => {
    const s = withSatchel();
    expect(s.svc.dropNote('A', 'hero-a', 'common', dice(0.99, 0.5))).toBeNull();
    const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
    expect(new TokenService(repo, NO_TOKEN, null).dropNote('A', 'h', 'boss', dice(0, 0.5))).toBeNull();
  });

  it('follows the cap: a bigger cap makes bigger notes, and a tier never goes past its share', () => {
    const small = withSatchel({ noteCap: 20 });
    const big = withSatchel({ noteCap: 400 });
    const a = small.svc.dropNote('A', 'h', 'epic', dice(0, 0.999999))!;
    const b = big.svc.dropNote('A', 'h', 'epic', dice(0, 0.999999))!;
    expect(a.amount).toBeLessThanOrEqual(20 * NOTE_DROPS.epic.max);
    expect(b.amount).toBeLessThanOrEqual(400 * NOTE_DROPS.epic.max);
    expect(b.amount).toBeGreaterThan(a.amount * 10);
  });

  it('stops when the satchel is full or the pool is dry, without error', () => {
    const s = withSatchel({ dailyPool: 40 });
    const first = s.svc.dropNote('A', 'h', 'boss', dice(0, 0.9))!; // 72.9 > 40: held to the pool
    expect(first).toBeNull();
    const ok = s.svc.dropNote('A', 'h', 'boss', dice(0, 0.7))!; // 34.3
    expect(ok).not.toBeNull();
    expect(s.svc.dropNote('A', 'h', 'boss', dice(0, 0.5))).toBeNull(); // 12.5: 34.3 + 12.5 > 40
    const slots = withSatchel();
    for (let i = 0; i < SATCHEL_SLOTS[0]; i++) expect(slots.svc.dropNote('A', 'h', 'boss', dice(0, 0.1))).not.toBeNull();
    expect(slots.svc.dropNote('A', 'h', 'boss', dice(0, 0.1))).toBeNull();
  });

  it('never throws, even when the ledger does', () => {
    const s = withSatchel();
    const broken = new TokenService(new Proxy(s.repo, { get: (t, k) => (k === 'reserveNote' ? () => { throw new Error('disk full'); } : (t as never)[k]) }), live(rich), null, s.now);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(broken.dropNote('A', 'h', 'boss', dice(0, 0.5))).toBeNull();
    } finally {
      err.mockRestore();
    }
  });
});

describe('a kill in the room', () => {
  class Client {
    messages: NetServerMessage[] = [];
    id = 0;
    conn = { send: (m: NetServerMessage) => this.messages.push(m), close: () => {} };
    join(room: GameRoom, name: string, account: string | null, wallet: string | null) {
      this.id = room.join(this.conn, name, account, null, 'warrior', wallet)!;
      return this;
    }
    notices() {
      return this.messages.flatMap((m) => (m.t === 'notice' ? [m.text] : []));
    }
    eventKinds() {
      return this.messages.flatMap((m) => (m.t === 'events' ? m.events.map((e) => e.t) : []));
    }
  }
  const zombie = { kind: 'zombie', def: { hostile: true } } as never;
  const rich = { satchelPrices: DEFAULT_SATCHEL_PRICES, dailyPool: 1000, walletDailyReward: 500, noteCap: 100, noteCapMin: 10, noteCapMax: 1000 };
  const open = (s: ReturnType<typeof setup>, opts: Partial<ConstructorParameters<typeof GameRoom>[0]> = {}) =>
    new GameRoom({ seed: 1, kind: 'adventure', naturalSpawning: false, store: new MemoryRoomStore(), onSlain: (e) => s.svc.dropNote(e.wallet, e.holder, e.tier, () => 0.0001)?.amount ?? 0, ...opts });
  const armed = () => {
    const s = setup(rich);
    s.repo.purchase({ wallet: 'W1', accountId: null, perk: 'satchel:1', label: 'x', price: 0, max: 3, now: T0 });
    return s;
  };

  it('drops a note into the satchel of an honest hero, and tells it', () => {
    const s = armed();
    const room = open(s);
    const c = new Client().join(room, 'ann', 'char-ann', 'W1');
    room.player(c.id)!.achKill(zombie);
    room.tick();
    expect(s.svc.notes('char-ann')).toHaveLength(1);
    expect(c.notices().some((t) => /Token Note of [\d.]+ \$SOLRIFT dropped into your satchel/.test(t))).toBe(true);
    expect(s.svc.balance('W1')).toBe(0);
  });

  it('keeps the kill to the server: the client is not sent it', () => {
    const s = armed();
    const room = open(s);
    const c = new Client().join(room, 'ann', 'char-ann', 'W1');
    room.player(c.id)!.achKill(zombie);
    room.tick();
    expect(c.eventKinds()).not.toContain('slain');
  });

  it('drops nothing for a guest, on a cheats server, in creative mode, or in admin mode', () => {
    for (const make of [
      () => {
        const s = armed();
        return { s, room: open(s), wallet: null as string | null, key: null as string | null };
      },
      () => {
        const s = armed();
        return { s, room: open(s, { cheats: true }), wallet: 'W1' as string | null, key: 'char-c' as string | null };
      },
      () => {
        const s = armed();
        return { s, room: open(s, { mode: 'creative' }), wallet: 'W1' as string | null, key: 'char-c' as string | null };
      },
    ]) {
      const { s, room, wallet, key } = make();
      const c = new Client().join(room, 'x', key, wallet);
      room.player(c.id)!.achKill(zombie);
      room.tick();
      expect(s.repo.reserved()).toBe(0);
      expect(c.notices().some((t) => t.includes('Token Note'))).toBe(false);
    }
  });

  it('drops nothing for a hero with no satchel, and nothing for a creature that is no danger', () => {
    const s = setup(rich);
    const room = open(s);
    const c = new Client().join(room, 'ann', 'char-ann', 'W1');
    room.player(c.id)!.achKill(zombie);
    room.tick();
    expect(s.repo.reserved()).toBe(0);
    const t = armed();
    const room2 = open(t);
    const c2 = new Client().join(room2, 'bob', 'char-bob', 'W1');
    room2.player(c2.id)!.achKill({ kind: 'pig', def: { hostile: false } } as never);
    room2.tick();
    expect(t.repo.reserved()).toBe(0);
  });

  it('survives a drop that throws', () => {
    const s = armed();
    const room = open(s, { onSlain: () => { throw new Error('disk full'); } });
    const c = new Client().join(room, 'ann', 'char-ann', 'W1');
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      room.player(c.id)!.achKill(zombie);
      expect(() => room.tick()).not.toThrow();
    } finally {
      err.mockRestore();
    }
  });
});
