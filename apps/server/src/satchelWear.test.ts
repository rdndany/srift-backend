import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SATCHEL_PRICES, NO_TOKEN, SATCHEL_SLOTS, TokenService, type TokenConfig } from './token';
import { SqliteTokenRepo } from './tokenRepo';

const MINT = 'So11111111111111111111111111111111111111112';
const T0 = 20_000 * 86_400_000 + 5_000;

function setup(over: Partial<TokenConfig> = {}) {
  const db = new DatabaseSync(':memory:');
  const repo = new SqliteTokenRepo(db);
  const now = { t: T0 };
  const svc = new TokenService(repo, { ...NO_TOKEN, mint: MINT, cluster: 'devnet', rpcUrl: 'http://x', satchelPrices: DEFAULT_SATCHEL_PRICES, dailyPool: 100_000, walletDailyReward: 5_000, noteCap: 100, ...over }, null, () => now.t);
  const give = (wallet: string, tier: number, n = 1) => {
    for (let i = 0; i < n; i++) repo.purchase({ wallet, accountId: null, perk: `satchel:${tier}`, label: 'x', price: 0, max: 9, consumable: true, now: T0 });
  };
  return { db, repo, svc, give, now };
}

/** Carry one note and bank it: one slot of the satchel is used up. */
function bankOne(s: ReturnType<typeof setup>, wallet = 'A', holder = 'hero-a') {
  expect(s.svc.reserveNote(wallet, holder, 1)).not.toBeNull();
  return s.svc.bankAll(wallet, null, holder);
}

describe('a satchel has slots, and each note banked uses one up for good', () => {
  it('has all its slots when it is opened, loses one for each note banked, and is gone after the last', () => {
    const s = setup();
    s.give('A', 1);
    const n = SATCHEL_SLOTS[0];
    expect(s.svc.satchelView('A', 'hero-a')).toMatchObject({ slots: n, size: n, spare: 0 });
    expect(bankOne(s).wear).toEqual({ left: n - 1, broke: false });
    expect(s.svc.satchelView('A', 'hero-a')).toMatchObject({ slots: n - 1, size: n }); // (6 slots, one used: 5 more)
    for (let i = 2; i < n; i++) expect(bankOne(s).wear).toEqual({ left: n - i, broke: false });
    expect(bankOne(s).wear).toEqual({ left: 0, broke: true });
    expect(s.svc.satchelSlots('A')).toBe(0);
    expect(s.svc.satchelView('A', 'hero-a')).toMatchObject({ slots: 0, size: 0, spare: 0 });
    expect(s.svc.reserveNote('A', 'hero-a', 1)).toBeNull(); // (nothing can be carried until another is bought)
    expect(s.svc.balance('A')).toBe(n);
  });

  it('uses one slot for each note a visit banks', () => {
    const s = setup();
    s.give('A', 2);
    for (const a of [1, 2, 3]) expect(s.svc.reserveNote('A', 'hero-a', a)).not.toBeNull();
    const r = s.svc.bankAll('A', null, 'hero-a');
    expect(r).toMatchObject({ count: 3, amount: 6, wear: { left: SATCHEL_SLOTS[1] - 3, broke: false } });
  });

  it('is not used by a visit that banked nothing, or by notes that are locked or over the limit', () => {
    const s = setup({ walletDailyReward: 1 });
    s.give('A', 1);
    const n = SATCHEL_SLOTS[0];
    expect(s.svc.bankAll('A', null, 'hero-a').wear).toBeNull(); // (no notes)
    expect(s.svc.reserveNote('A', 'hero-a', 1)).not.toBeNull();
    expect(s.svc.reserveNote('A', 'hero-a', 0.5)).toBeNull(); // (the wallet's limit of 1 is in use)
    expect(s.svc.bankAll('A', null, 'hero-a').wear).toEqual({ left: n - 1, broke: false });
    expect(s.svc.reserveNote('A', 'hero-a', 0.5)).toBeNull(); // (banked: today's limit is spent)
    expect(s.svc.satchelView('A', 'hero-a').slots).toBe(n - 1);
  });

  it('holds only as many notes as it has slots left', () => {
    const s = setup();
    s.give('A', 1);
    const n = SATCHEL_SLOTS[0];
    for (let i = 0; i < 3; i++) expect(s.svc.reserveNote('A', 'hero-a', 1)).not.toBeNull();
    s.svc.bankAll('A', null, 'hero-a'); // (3 slots used)
    for (let i = 0; i < n - 3; i++) expect(s.svc.reserveNote('A', 'hero-a', 1)).not.toBeNull();
    expect(s.svc.reserveNote('A', 'hero-a', 1)).toBeNull(); // (3 used, 3 carried: no room for a 4th)
    expect(s.svc.notes('hero-a')).toHaveLength(n - 3);
  });

  it('is not used by banking nothing from a hero who carries nothing', () => {
    const s = setup();
    s.give('A', 1);
    s.svc.bankAll('A', null, 'hero-a');
    expect(s.svc.satchelView('A', 'hero-a').slots).toBe(SATCHEL_SLOTS[0]);
  });

  it('opens the biggest satchel held first, and the next when one is used up', () => {
    const s = setup();
    s.give('A', 1);
    s.give('A', 3);
    s.give('A', 2);
    expect(s.svc.satchelSlots('A')).toBe(SATCHEL_SLOTS[2]);
    expect(s.svc.satchelView('A', 'hero-a').spare).toBe(2);
    for (let i = 0; i < SATCHEL_SLOTS[2]; i++) bankOne(s);
    expect(s.svc.satchelSlots('A')).toBe(SATCHEL_SLOTS[1]);
    expect(s.svc.satchelView('A', 'hero-a').spare).toBe(1);
    for (let i = 0; i < SATCHEL_SLOTS[1]; i++) bankOne(s);
    expect(s.svc.satchelSlots('A')).toBe(SATCHEL_SLOTS[0]);
    for (let i = 0; i < SATCHEL_SLOTS[0]; i++) bankOne(s);
    expect(s.svc.satchelSlots('A')).toBe(0);
  });

  it("is the wallet's: every hero of it shares the one in use and its slots", () => {
    const s = setup();
    s.give('A', 1);
    bankOne(s, 'A', 'hero-a');
    bankOne(s, 'A', 'hero-b');
    expect(s.svc.satchelView('A', 'hero-b').slots).toBe(SATCHEL_SLOTS[0] - 2);
    expect(s.svc.satchelView('B', 'hero-c')).toMatchObject({ slots: 0, size: 0 });
  });

  it('is not used by banking a note by hand twice: the same note is paid once', () => {
    const s = setup();
    s.give('A', 1);
    const note = s.svc.reserveNote('A', 'hero-a', 2)!;
    expect(s.svc.bankNote('A', null, 'hero-a', note.id).ok).toBe(true);
    expect(s.svc.bankNote('A', null, 'hero-a', note.id).ok).toBe(false);
    expect(s.svc.bankAll('A', null, 'hero-a').wear).toBeNull(); // (nothing left to bank)
  });

  it('turns an old, permanent satchel into one to use up', () => {
    const s = setup();
    s.db.prepare("INSERT INTO wallet_perks (wallet, perk, count) VALUES ('OLD', 'satchel', 2), ('NEW', 'satchel', 1)").run();
    const again = new SqliteTokenRepo(s.db); // (opening the database again)
    expect(again.perkCount('OLD', 'satchel')).toBe(0);
    expect(again.perkCount('OLD', 'satchel:2')).toBe(1);
    expect(again.perkCount('NEW', 'satchel:1')).toBe(1);
    expect(again.openSatchel('OLD', SATCHEL_SLOTS)).toEqual({ tier: 2, left: SATCHEL_SLOTS[1] });
    new SqliteTokenRepo(s.db); // (and again: nothing more is given)
    expect(again.perkCount('OLD', 'satchel:2')).toBe(0);
  });

  it('keeps a satchel that was open while it counted trips, now as slots, never more than its size', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE satchel_wear (wallet TEXT PRIMARY KEY, tier INTEGER NOT NULL, trips INTEGER NOT NULL CHECK (trips >= 0))');
    db.prepare("INSERT INTO satchel_wear (wallet, tier, trips) VALUES ('W', 1, 10), ('V', 2, 4)").run();
    const repo = new SqliteTokenRepo(db);
    expect(repo.openSatchel('W', SATCHEL_SLOTS)).toEqual({ tier: 1, left: SATCHEL_SLOTS[0] });
    expect(repo.wearSatchel('W', 1)).toEqual({ left: SATCHEL_SLOTS[0] - 1, broke: false });
    expect(repo.openSatchel('V', SATCHEL_SLOTS)).toEqual({ tier: 2, left: 4 });
  });

  it('is not opened by a service without a token', () => {
    const svc = new TokenService(new SqliteTokenRepo(new DatabaseSync(':memory:')), NO_TOKEN, null);
    expect(svc.satchelView('A', 'h')).toEqual({ slots: 0, size: 0, spare: 0, notes: [] });
  });
});
