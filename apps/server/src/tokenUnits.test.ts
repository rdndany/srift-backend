import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { fromUnits, SqliteTokenRepo, toUnits, UNITS_PER_TOKEN } from './tokenRepo';

/** The ledger as it was before it was kept in units: whole tokens in `amount`, and no `ledger_meta`. */
function legacyLedger(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE token_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT, wallet TEXT NOT NULL, account_id TEXT, kind TEXT NOT NULL, ref TEXT NOT NULL,
      amount INTEGER NOT NULL, status TEXT NOT NULL, signature TEXT, last_valid INTEGER, note TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE wallet_perks (wallet TEXT NOT NULL, perk TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (wallet, perk));
  `);
  const add = db.prepare('INSERT INTO token_ledger (wallet, account_id, kind, ref, amount, status, note, created_at, updated_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)');
  add.run('alice', 'reward', 'ach:a', 40, 'ok', null, 1000, 1000);
  add.run('alice', 'reward', 'ach:b', 120, 'ok', null, 2000, 2000);
  add.run('alice', 'spend', 'hero-slot:0', -100, 'ok', 'Hero slot', 3000, 3000);
  add.run('alice', 'withdraw', 'w1', -20, 'pending', null, 4000, 4000);
  add.run('alice', 'withdraw', 'w2', -50, 'failed', null, 5000, 5000);
  add.run('bob', 'reward', 'ach:a', 5, 'ok', null, 1000, 1000);
  add.run('house', 'fee', 'fee1', 3, 'ok', 'fee', 6000, 6000);
  return db;
}

describe('the ledger in units', () => {
  it('converts a ledger of whole tokens once, exactly, and keeps every balance', () => {
    const db = legacyLedger();
    const repo = new SqliteTokenRepo(db);
    expect(repo.balance('alice')).toBe(40 + 120 - 100 - 20);
    expect(repo.balance('bob')).toBe(5);
    expect(repo.balance('house')).toBe(3);
    expect(repo.total('reward')).toBe(165);
    expect(repo.total('spend')).toBe(100);
    expect(repo.sumSince('reward', 0, 'alice')).toBe(160);
    expect(repo.held().tokens).toBe(40 + 5);
    expect(repo.history('alice', 10).map((e) => e.amount)).toEqual([-50, -20, -100, 120, 40]);
    expect(repo.pendingFor('alice')?.amount).toBe(-20);
    // The rows are integers of units now.
    const raw = db.prepare("SELECT amount FROM token_ledger WHERE wallet = 'alice' AND ref = 'ach:a'").get() as unknown as { amount: number };
    expect(raw.amount).toBe(40 * UNITS_PER_TOKEN);
  });

  it('never converts twice: opening the same database again changes nothing', () => {
    const db = legacyLedger();
    new SqliteTokenRepo(db);
    const again = new SqliteTokenRepo(db);
    const third = new SqliteTokenRepo(db);
    expect(again.balance('alice')).toBe(40);
    expect(third.balance('alice')).toBe(40);
    expect(third.total('reward')).toBe(165);
  });

  it('starts a new database in units, and refuses a ledger in another scale', () => {
    const db = new DatabaseSync(':memory:');
    const repo = new SqliteTokenRepo(db);
    expect(repo.balance('nobody')).toBe(0);
    expect((db.prepare("SELECT value FROM ledger_meta WHERE key = 'units'").get() as unknown as { value: string }).value).toBe(String(UNITS_PER_TOKEN));
    db.prepare("UPDATE ledger_meta SET value = '1000' WHERE key = 'units'").run();
    expect(() => new SqliteTokenRepo(db)).toThrow(/units of 1\/1000/);
  });

  it('keeps fractions of a token exactly, down to 0.000001, however many are added', () => {
    const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
    for (let i = 0; i < 1000; i++) expect(repo.insertReward({ wallet: 'w', accountId: null, ref: `drop:${i}`, amount: 0.00001, now: i })).toBe(true);
    // (1000 x 0.00001 in floating point is not 0.01: the ledger must not add floating point numbers.)
    expect(repo.balance('w')).toBe(0.01);
    expect(repo.insertReward({ wallet: 'w', accountId: null, ref: 'tiny', amount: 0.000001, now: 5000 })).toBe(true);
    expect(repo.balance('w')).toBe(0.010001);
    expect(repo.sumSince('reward', 0, 'w')).toBeCloseTo(0.010001, 9);
  });

  it('checks a price against the exact balance', () => {
    const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
    repo.insertReward({ wallet: 'w', accountId: null, ref: 'r', amount: 10.2, now: 1 });
    expect(repo.purchase({ wallet: 'w', accountId: null, perk: 'p', label: 'x', price: 10.200001, max: 5, now: 2 })).toBe('broke');
    expect(repo.purchase({ wallet: 'w', accountId: null, perk: 'p', label: 'x', price: 10.2, max: 5, now: 3 })).toBe('ok');
    expect(repo.balance('w')).toBe(0);
    expect(repo.perkCount('w', 'p')).toBe(1);
    // Whole prices work as they always did.
    repo.insertReward({ wallet: 'w', accountId: null, ref: 'r2', amount: 25, now: 4 });
    expect(repo.purchase({ wallet: 'w', accountId: null, perk: 'q', label: 'y', price: 25, max: 1, now: 5 })).toBe('ok');
    expect(repo.purchase({ wallet: 'w', accountId: null, perk: 'q', label: 'y', price: 25, max: 1, now: 6 })).toBe('maxed');
    expect(repo.balance('w')).toBe(0);
  });

  it('writes trades and fees that add up to nothing, in fractions too', () => {
    const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
    repo.insertReward({ wallet: 'buyer', accountId: null, ref: 'r', amount: 1, now: 1 });
    expect(repo.insertTrade({ wallet: 'buyer', ref: 't1', kind: 'trade', amount: -0.333333, note: 'Bought', now: 2 })).toBe(true);
    expect(repo.insertTrade({ wallet: 'seller', ref: 't1', kind: 'trade', amount: 0.316666, note: 'Sold: x', now: 2 })).toBe(true);
    expect(repo.insertTrade({ wallet: 'house', ref: 't1', kind: 'fee', amount: 0.016667, note: 'fee', now: 2 })).toBe(true);
    expect(repo.balance('buyer') + repo.balance('seller') + repo.balance('house')).toBeCloseTo(1, 9);
    expect(repo.insertTrade({ wallet: 'buyer', ref: 't1', kind: 'trade', amount: -0.333333, note: 'Bought', now: 3 })).toBe(false);
  });

  it('refuses an amount that is not a finite number, and one too big to be exact', () => {
    const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
    for (const bad of [NaN, Infinity, -Infinity, 1e300]) {
      expect(() => repo.insertReward({ wallet: 'w', accountId: null, ref: `b${String(bad)}`, amount: bad, now: 1 })).toThrow();
    }
    expect(() => toUnits('5' as unknown as number)).toThrow();
    expect(repo.balance('w')).toBe(0);
  });

  it('converts between tokens and units both ways', () => {
    expect(toUnits(1)).toBe(UNITS_PER_TOKEN);
    expect(toUnits(0.00001)).toBe(10);
    expect(fromUnits(10)).toBe(0.00001);
    expect(fromUnits(toUnits(123456.654321))).toBe(123456.654321);
    expect(toUnits(2_000_000_000)).toBe(2e15);
  });

  it('groups the economy report in tokens', () => {
    const repo = new SqliteTokenRepo(new DatabaseSync(':memory:'));
    repo.insertReward({ wallet: 'a', accountId: null, ref: 'clear:2026-12-01:0', amount: 20, now: 86_400_000 * 3 });
    repo.insertReward({ wallet: 'b', accountId: null, ref: 'clear:2026-12-01:1', amount: 0.5, now: 86_400_000 * 3 + 5 });
    const rows = repo.daily(0);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'reward', sub: 'clear', n: 2, sum: 20.5, wallets: 2 });
  });
});
