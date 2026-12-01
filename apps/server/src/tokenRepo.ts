import type { DatabaseSync } from 'node:sqlite';

/**
 * The $SOLRIFT ledger. Every row is one movement of a wallet's in-game balance, in whole tokens:
 *   - a `reward` is credited (positive) once per (wallet, ref), where `ref` is the achievement won, so no deed pays twice;
 *   - a `withdraw` is a debit (negative) that starts `pending`, becomes `done` when the transfer is confirmed on chain, or
 *     `failed` when it is known not to have happened (a failed row no longer counts, so the balance is back, atomically);
 *   - a `spend` is a debit (negative) for something bought in the game. It is final at once (`ok`). The tokens are not burned:
 *     they were already in the treasury, backing the balance, and they stay there to fund later rewards;
 *   - a `trade` is a movement between players at the Auction House: a bid or buyout (negative), a refund of an outbid bid or the
 *     proceeds of a sale (positive); a `fee` is the house's cut of a sale, credited to the ledger account `house`. The rows of
 *     one sale add up to nothing, and the house's account is what the treasury keeps.
 * A wallet's balance is the sum of its rows that are not `failed`. Nothing here talks to the chain.
 *
 * Amounts leave and enter this module as tokens, and may be fractional down to a millionth (0.00001 is fine). They are kept as integers of
 * `UNITS_PER_TOKEN` per token, so that every sum is exact: a balance is never the result of adding floating point numbers.
 */
export const UNITS_PER_TOKEN = 1_000_000;

/** Tokens to ledger units (an integer). Throws on anything that is not a finite amount that fits: a bad amount must never reach the ledger. */
export function toUnits(tokens: number): number {
  if (typeof tokens !== 'number' || !Number.isFinite(tokens)) throw new Error('token amount must be a finite number');
  const u = Math.round(tokens * UNITS_PER_TOKEN);
  if (!Number.isSafeInteger(u)) throw new Error('token amount is out of range');
  return u;
}

/** Ledger units to tokens. */
export const fromUnits = (units: number): number => units / UNITS_PER_TOKEN;
export type LedgerKind = 'reward' | 'withdraw' | 'spend' | 'trade' | 'fee';

/** The perk a hero slot is stored as (`wallet_perks`): how many extra character slots a wallet has bought. */
export const PERK_HERO_SLOT = 'hero-slot';
/** Outfits are items (they go to the stash): the perk row only counts how many of a set a wallet has bought, which numbers its spend rows (`outfit-item:<id>:<n>`). */
export const PERK_OUTFIT_PREFIX = 'outfit-item:';
export const PERK_STASH_TAB = 'stash-tab';
/** A key to the Hollow Deep: bought one at a time, used up when a party goes in. */
export const PERK_HOLLOW_KEY = 'hollow-key';

/**
 * A satchel is a consumable of three sizes: the wallet holds `satchel:<tier>` of each (bought one at a time), and the tier says how many Token
 * Notes a hero of the wallet can carry (see `SATCHEL_SLOTS` in token.ts). One is opened when the wallet has none in use (the biggest it holds
 * first) and has that many slots in all: each Token Note banked uses one up for good (see `wearSatchel`), and when none is left it is used up and the
 * wallet must buy another. Bound to the wallet,
 * never dropped, never traded. (`satchel` alone is the old kind that was bought once and kept: it turns into one satchel of its tier.)
 */
export const PERK_SATCHEL = 'satchel';
export const satchelPerk = (tier: number): string => `${PERK_SATCHEL}:${tier}`;

export type PurchaseResult = 'ok' | 'broke' | 'maxed';

/**
 * A Token Note is a claim on tokens that have been set aside from the day's pool but are not a balance yet. It is born `open` in a hero's
 * satchel (`holder` is the hero, `wallet` the wallet that hero belongs to), and ends once: `banked` (the tokens became a reward row of the
 * banking wallet) or `void` (the tokens went back to the pool: it expired, was destroyed, or was lost). The state only ever moves out of
 * `open`, in one statement that changes a row only if it is still open, so a note cannot be redeemed twice however it was copied.
 */
export type NoteState = 'open' | 'banked' | 'void';

export interface TokenNote {
  id: string;
  /** The wallet whose daily pool share and cap the note was reserved against (it stays there even when the note is picked up by another). */
  originWallet: string;
  /** The wallet of the hero that carries it now. */
  wallet: string;
  /** The hero that carries it now (an opaque key to this module). */
  holder: string;
  /** Tokens. */
  amount: number;
  state: NoteState;
  reservedAt: number;
  /** After this the note is worth nothing and goes back to the pool (see `releaseExpired`). */
  expiresAt: number;
  /** The note cannot be banked before this (a note taken from another wallet's death waits a day). 0: no wait. */
  lockUntil: number;
  /** Why a void note was voided. */
  voidReason: string | null;
}

export type ReserveResult = 'ok' | 'pool' | 'wallet' | 'full' | 'exists';
export type BankResult = { ok: true; amount: number } | { ok: false; why: 'gone' | 'holder' | 'locked' | 'cap' };
export type LedgerStatus = 'ok' | 'pending' | 'done' | 'failed';

export interface LedgerEntry {
  id: number;
  wallet: string;
  accountId: string | null;
  kind: LedgerKind;
  /** What the row is for: the achievement id of a reward, a random id for a withdrawal, `<perk>:<n>` for the n-th purchase of a perk. */
  ref: string;
  /** Tokens (to a millionth): positive for a reward, negative for a withdrawal or a purchase. */
  amount: number;
  status: LedgerStatus;
  /** The Solana transaction signature of a withdrawal (written before it is sent). */
  signature: string | null;
  /** The last block height at which the withdrawal transaction can still land (after it, it never will). */
  lastValid: number | null;
  note: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface TokenRepo {
  /** Credit a reward. False when this wallet was already paid for `ref`. */
  insertReward(e: { wallet: string; accountId: string | null; ref: string; amount: number; now: number }): boolean;
  /** Debit a pending withdrawal; returns its row id. The caller has already checked the balance (nothing awaits in between). */
  insertWithdraw(e: { wallet: string; accountId: string | null; ref: string; amount: number; now: number }): number;
  /**
   * Buy one more of a perk, all or nothing, in one transaction: the balance is checked, the debit written (`spend`, ref
   * `<perk>:<n>`, with `label` as its note) and the perk's count raised. `'broke'`: the balance is under `price`; `'maxed'`: the
   * wallet already has `max`. The unique (wallet, ref) of a spend is what stops two purchases both becoming the n-th one.
   * A `consumable` perk is used up again (see `takePerk`), so its count goes down and cannot number the purchases: `n` is then how many
   * times the wallet has bought it, from the ledger, and `max` is how many it may hold at once.
   */
  purchase(e: { wallet: string; accountId: string | null; perk: string; label: string; price: number; max: number; consumable?: boolean; now: number }): PurchaseResult;
  /** How many of a perk the wallet has bought (for a consumable: how many it holds now). */
  perkCount(wallet: string, perk: string): number;
  /**
   * Use up one of a consumable perk the wallet holds, in one statement (two uses at once can never take the same one). Returns how many
   * are left, or -1 when it had none.
   */
  takePerk(wallet: string, perk: string): number;
  /**
   * The satchel the wallet is using: the one already open, or else the biggest tier it holds (`sizes`: the slots of each tier, tier 1 first), taken out of
   * its stock and opened with all its slots, in one transaction. Null: it has none.
   */
  openSatchel(wallet: string, sizes: readonly number[]): { tier: number; left: number } | null;
  /** `used` notes were banked: that many slots of the wallet's open satchel are used up. Returns the slots left, and whether it is used up (and gone). Null: none was open. */
  wearSatchel(wallet: string, used: number): { left: number; broke: boolean } | null;
  /** How many satchels of each tier (tier 1 first) the wallet holds that are not open yet. */
  spareSatchels(wallet: string, tiers: number): number[];
  /**
   * Write one Auction House movement (see `LedgerKind`). Each `ref` is written once per wallet: a move sent again (a retry, a restart)
   * returns false and changes nothing. The balance is not checked here: the house checked it when the bid was made.
   */
  insertTrade(e: { wallet: string; ref: string; kind: 'trade' | 'fee'; amount: number; note: string; now: number }): boolean;
  /** Run `fn` as one transaction (and whatever else is written to the same database inside it): all of it is kept or none. */
  atomic<T>(fn: () => T): T;

  // ---- Token Notes (see `TokenNote`) ----
  /**
   * Set `amount` tokens aside in a new open note held by `holder`, all or nothing: the hero must have a free slot (`slots` is how many open
   * notes it may hold), and the pool (`pool`: what is rewarded since `since` plus the tokens in open notes plus this one) and the wallet's cap
   * (`walletCap`, the same sum for the wallet) must have room. `'exists'`: that id is taken (an id is used once, ever).
   */
  reserveNote(e: { id: string; wallet: string; holder: string; amount: number; slots: number; since: number; pool: number; walletCap: number; ttlMs: number; now: number }): ReserveResult;
  /**
   * Turn an open note into a reward row of `wallet` (ref `note:<id>`), in one transaction. The note must be held by `holder`, past its lock
   * and not expired, and the wallet's cap (`walletCap`, rewards since `since` plus the note) must have room: otherwise nothing changes and
   * the note stays as it was. The pool is not checked, it was set aside when the note was reserved.
   */
  bankNote(e: { id: string; holder: string; wallet: string; accountId: string | null; since: number; walletCap: number; now: number }): BankResult;
  /** End an open note and give its tokens back to the pool. False when it was not open (already banked, voided, or never there). */
  voidNote(id: string, reason: string, now: number): boolean;
  /** Move an open note to another hero, from the `from` hero (False when it is not open or `from` does not hold it). It cannot be banked before `lockUntil`. */
  moveNote(e: { id: string; from: string; to: { wallet: string; holder: string }; lockUntil: number; now: number; /** What it is for the log (default `move`); `looted` marks a note taken from another wallet's death (counted by `lootedSince`). */ kind?: string; looted?: boolean }): boolean;
  /** Tokens in notes this wallet has taken from other wallets' deaths since `since` (a note that was given back to the pool is not counted). */
  lootedSince(wallet: string, since: number): number;
  /** Void the open notes lying on the ground (held by `ground:...`) that have lain since before `before`: a note nobody picked up, or one the server lost sight of in a restart. Returns how many. */
  releaseGround(before: number, now: number): number;
  /** What happened to a note, oldest first: reserved, moved (drop, pickup...), banked, voided. */
  noteLog(id: string): { at: number; event: string; holder: string | null; wallet: string | null; detail: string | null }[];
  /** Void every open note past its expiry; returns how many. */
  releaseExpired(now: number): number;
  /** The open notes a hero holds, oldest first. */
  notesOf(holder: string): TokenNote[];
  getNote(id: string): TokenNote | null;
  /** Tokens in open notes (against one wallet's share when given): set aside from the pool, not yet a balance. */
  reserved(wallet?: string): number;

  // ---- the note cap: a number the server keeps, and the prices it is worked out from ----
  /** A small setting the server keeps (null: never set). */
  setting(key: string): string | null;
  setSetting(key: string, value: string): void;
  /** Record what a token was worth in dollars at `at`. */
  addPrice(at: number, usd: number): void;
  /** The prices recorded since `since`, oldest first. */
  pricesSince(since: number): { at: number; usd: number }[];

  updateWithdraw(id: number, patch: { status?: LedgerStatus; signature?: string; lastValid?: number; note?: string }, now: number): void;
  get(id: number): LedgerEntry | null;
  /** The wallet's balance in tokens. */
  balance(wallet: string): number;
  /** Tokens rewarded (`reward`) or asked to be withdrawn and not failed (`withdraw`) since `since`, for a wallet or for everyone. */
  sumSince(kind: LedgerKind, since: number, wallet?: string): number;
  /** Tokens, ever. */
  total(kind: LedgerKind): number;
  /** How many rewards the wallet has been paid whose `ref` starts with `prefix` (the repeatable ones: "clear:2026-11-21:0", "clear:2026-11-21:1" ...). */
  countRewards(wallet: string, prefix: string): number;
  pendingFor(wallet: string): LedgerEntry | null;
  /** Every withdrawal still waiting for the chain. */
  listPending(): LedgerEntry[];
  /** The wallet's latest movements, newest first. */
  history(wallet: string, limit: number): LedgerEntry[];
  /**
   * The ledger since `since`, grouped by UTC day (`day` = ms / 86,400,000), kind and a `sub` that tells what it was (a reward: `achievement`,
   * `clear` or `bounty`; a spend: what was bought; a trade: `sale` for a seller's proceeds, else `other`): how many rows, the tokens moved (absolute) and
   * how many different wallets. For the economy page: nothing in it names a wallet.
   */
  daily(since: number): EconomyRow[];
  /** What the players hold: every balance but the house's own (what the treasury owes them), and how many wallets hold any. */
  held(): { tokens: number; wallets: number };
  /** How many different wallets earned a reward since `since`. */
  earners(since: number): number;
  /** How many different wallets earned a reward on each UTC day since `since` (`day` = ms / 86,400,000). */
  earnersByDay(since: number): Map<number, number>;
}

export interface EconomyRow {
  day: number;
  kind: LedgerKind;
  sub: string;
  n: number;
  sum: number;
  wallets: number;
}

interface Row {
  id: number;
  wallet: string;
  account_id: string | null;
  kind: string;
  ref: string;
  amount: number;
  status: string;
  signature: string | null;
  last_valid: number | null;
  note: string | null;
  created_at: number;
  updated_at: number;
}

interface NoteRow {
  id: string;
  origin_wallet: string;
  wallet: string;
  holder: string;
  amount: number;
  state: string;
  reserved_at: number;
  expires_at: number;
  lock_until: number;
  void_reason: string | null;
}

const toNote = (r: NoteRow): TokenNote => ({
  id: r.id,
  originWallet: r.origin_wallet,
  wallet: r.wallet,
  holder: r.holder,
  amount: fromUnits(r.amount),
  state: r.state as NoteState,
  reservedAt: r.reserved_at,
  expiresAt: r.expires_at,
  lockUntil: r.lock_until,
  voidReason: r.void_reason,
});

const toEntry = (r: Row): LedgerEntry => ({
  id: r.id,
  wallet: r.wallet,
  accountId: r.account_id,
  kind: r.kind as LedgerKind,
  ref: r.ref,
  amount: fromUnits(r.amount),
  status: r.status as LedgerStatus,
  signature: r.signature,
  lastValid: r.last_valid,
  note: r.note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export class SqliteTokenRepo implements TokenRepo {
  constructor(private readonly db: DatabaseSync) {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS token_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        wallet TEXT NOT NULL,
        account_id TEXT,
        kind TEXT NOT NULL,
        ref TEXT NOT NULL,
        amount INTEGER NOT NULL,
        status TEXT NOT NULL,
        signature TEXT,
        last_valid INTEGER,
        note TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS token_reward_once ON token_ledger(wallet, ref) WHERE kind = 'reward';
      CREATE UNIQUE INDEX IF NOT EXISTS token_spend_once ON token_ledger(wallet, ref) WHERE kind = 'spend';
      CREATE UNIQUE INDEX IF NOT EXISTS token_trade_once ON token_ledger(wallet, ref) WHERE kind IN ('trade', 'fee');
      CREATE TABLE IF NOT EXISTS wallet_perks (
        wallet TEXT NOT NULL,
        perk TEXT NOT NULL,
        count INTEGER NOT NULL,
        PRIMARY KEY (wallet, perk)
      );
      CREATE INDEX IF NOT EXISTS token_ledger_wallet ON token_ledger(wallet, id);
      CREATE INDEX IF NOT EXISTS token_ledger_pending ON token_ledger(status) WHERE status = 'pending';
      CREATE TABLE IF NOT EXISTS ledger_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS satchel_wear (wallet TEXT PRIMARY KEY, tier INTEGER NOT NULL, slots_left INTEGER NOT NULL CHECK (slots_left >= 0));
      CREATE TABLE IF NOT EXISTS token_notes (
        id TEXT PRIMARY KEY,
        origin_wallet TEXT NOT NULL,
        wallet TEXT NOT NULL,
        holder TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount > 0),
        state TEXT NOT NULL,
        reserved_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        lock_until INTEGER NOT NULL DEFAULT 0,
        void_reason TEXT,
        updated_at INTEGER NOT NULL,
        looted_at INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS token_note_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        note_id TEXT NOT NULL,
        event TEXT NOT NULL,
        holder TEXT,
        wallet TEXT,
        detail TEXT
      );
      CREATE INDEX IF NOT EXISTS token_note_log_note ON token_note_log(note_id);
      CREATE TABLE IF NOT EXISTS token_prices (at INTEGER NOT NULL, usd REAL NOT NULL);
      CREATE INDEX IF NOT EXISTS token_prices_at ON token_prices(at);
      CREATE INDEX IF NOT EXISTS token_notes_holder ON token_notes(holder) WHERE state = 'open';
      CREATE INDEX IF NOT EXISTS token_notes_open ON token_notes(origin_wallet) WHERE state = 'open';
    `);
    // (a database made before notes could be looted has no such column)
    const cols = this.db.prepare('PRAGMA table_info(token_notes)').all() as unknown as { name: string }[];
    if (!cols.some((c) => c.name === 'looted_at')) this.db.exec('ALTER TABLE token_notes ADD COLUMN looted_at INTEGER NOT NULL DEFAULT 0');
    // (a satchel opened while it still lasted a number of trips keeps its number, now as slots; it is cut down to its size when it is read)
    const wear = this.db.prepare('PRAGMA table_info(satchel_wear)').all() as unknown as { name: string }[];
    if (wear.some((c) => c.name === 'trips')) this.db.exec('ALTER TABLE satchel_wear RENAME COLUMN trips TO slots_left');
    this.migrateUnits();
    this.migrateSatchels();
  }

  /** A satchel used to be bought once and kept (its tier was the perk's count): each such wallet gets one satchel of that tier, to use up, in its place. */
  private migrateSatchels(): void {
    this.atomic(() => {
      const old = this.db.prepare('SELECT wallet, count FROM wallet_perks WHERE perk = ? AND count > 0').all(PERK_SATCHEL) as unknown as { wallet: string; count: number }[];
      for (const o of old) {
        this.db.prepare('INSERT INTO wallet_perks (wallet, perk, count) VALUES (?, ?, 1) ON CONFLICT(wallet, perk) DO UPDATE SET count = count + 1').run(o.wallet, satchelPerk(Math.min(3, o.count)));
      }
      this.db.prepare('DELETE FROM wallet_perks WHERE perk = ?').run(PERK_SATCHEL);
    });
  }

  /**
   * The ledger used to hold whole tokens. It holds `UNITS_PER_TOKEN` units per token now, so a row can be a fraction of a token. A ledger
   * that has not been converted (no `units` entry in `ledger_meta`) is converted once, every row at the same time as the entry is written,
   * in one transaction: it is whole or not done, and it can never be done twice. A ledger in another scale than this build reads is refused.
   */
  private migrateUnits(): void {
    const mark = this.db.prepare("SELECT value FROM ledger_meta WHERE key = 'units'").get() as unknown as { value: string } | undefined;
    if (mark) {
      if (Number(mark.value) !== UNITS_PER_TOKEN) throw new Error(`the token ledger is in units of 1/${mark.value} token, this build reads 1/${UNITS_PER_TOKEN}`);
      return;
    }
    this.atomic(() => {
      this.db.prepare('UPDATE token_ledger SET amount = amount * ?').run(UNITS_PER_TOKEN);
      this.db.prepare("INSERT INTO ledger_meta (key, value) VALUES ('units', ?)").run(String(UNITS_PER_TOKEN));
    });
  }

  insertReward(e: { wallet: string; accountId: string | null; ref: string; amount: number; now: number }): boolean {
    const r = this.db
      .prepare("INSERT OR IGNORE INTO token_ledger (wallet, account_id, kind, ref, amount, status, created_at, updated_at) VALUES (?, ?, 'reward', ?, ?, 'ok', ?, ?)")
      .run(e.wallet, e.accountId, e.ref, toUnits(e.amount), e.now, e.now);
    return Number(r.changes) > 0;
  }

  insertWithdraw(e: { wallet: string; accountId: string | null; ref: string; amount: number; now: number }): number {
    const r = this.db
      .prepare("INSERT INTO token_ledger (wallet, account_id, kind, ref, amount, status, created_at, updated_at) VALUES (?, ?, 'withdraw', ?, ?, 'pending', ?, ?)")
      .run(e.wallet, e.accountId, e.ref, -Math.abs(toUnits(e.amount)), e.now, e.now);
    return Number(r.lastInsertRowid);
  }

  purchase(e: { wallet: string; accountId: string | null; perk: string; label: string; price: number; max: number; consumable?: boolean; now: number }): PurchaseResult {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const have = this.perkCount(e.wallet, e.perk);
      const bought = e.consumable ? this.boughtCount(e.wallet, e.perk) : have;
      if (have >= e.max) {
        this.db.exec('ROLLBACK');
        return 'maxed';
      }
      const price = Math.abs(toUnits(e.price));
      if (this.balanceUnits(e.wallet) < price) {
        this.db.exec('ROLLBACK');
        return 'broke';
      }
      this.db
        .prepare("INSERT INTO token_ledger (wallet, account_id, kind, ref, amount, status, note, created_at, updated_at) VALUES (?, ?, 'spend', ?, ?, 'ok', ?, ?, ?)")
        .run(e.wallet, e.accountId, `${e.perk}:${bought}`, -price, e.label, e.now, e.now);
      this.db.prepare('INSERT INTO wallet_perks (wallet, perk, count) VALUES (?, ?, 1) ON CONFLICT(wallet, perk) DO UPDATE SET count = count + 1').run(e.wallet, e.perk);
      this.db.exec('COMMIT');
      return 'ok';
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // (already rolled back)
      }
      throw err;
    }
  }

  /** How many times the wallet has bought a perk, ever (its spend rows). */
  private boughtCount(wallet: string, perk: string): number {
    const prefix = `${perk}:`;
    const r = this.db.prepare("SELECT COUNT(*) AS n FROM token_ledger WHERE wallet = ? AND kind = 'spend' AND substr(ref, 1, ?) = ?").get(wallet, prefix.length, prefix) as unknown as { n: number };
    return Number(r.n);
  }

  takePerk(wallet: string, perk: string): number {
    const r = this.db.prepare('UPDATE wallet_perks SET count = count - 1 WHERE wallet = ? AND perk = ? AND count > 0').run(wallet, perk);
    return Number(r.changes) > 0 ? this.perkCount(wallet, perk) : -1;
  }

  openSatchel(wallet: string, sizes: readonly number[]): { tier: number; left: number } | null {
    const tiers = sizes.length;
    const read = (): { tier: number; left: number } | null => {
      const r = this.db.prepare('SELECT tier, slots_left FROM satchel_wear WHERE wallet = ?').get(wallet) as unknown as { tier: number; slots_left: number } | undefined;
      if (!r) return null;
      const size = sizes[Number(r.tier) - 1] ?? 0;
      if (Number(r.slots_left) > size) this.db.prepare('UPDATE satchel_wear SET slots_left = ? WHERE wallet = ?').run(size, wallet); // (an old row counted trips, not slots)
      return { tier: Number(r.tier), left: Math.min(Number(r.slots_left), size) };
    };
    const open = read();
    if (open) return open;
    // (nothing open, and nothing held: the common case costs one more read, no write)
    let any = false;
    for (let t = 1; t <= tiers; t++) if (this.perkCount(wallet, satchelPerk(t)) > 0) any = true;
    if (!any) return null;
    return this.atomic(() => {
      const again = read();
      if (again) return again;
      for (let t = tiers; t >= 1; t--) {
        if (!(sizes[t - 1] > 0)) continue;
        const took = this.db.prepare('UPDATE wallet_perks SET count = count - 1 WHERE wallet = ? AND perk = ? AND count > 0').run(wallet, satchelPerk(t));
        if (Number(took.changes) > 0) {
          this.db.prepare('INSERT INTO satchel_wear (wallet, tier, slots_left) VALUES (?, ?, ?)').run(wallet, t, sizes[t - 1]);
          return { tier: t, left: sizes[t - 1] };
        }
      }
      return null;
    });
  }

  wearSatchel(wallet: string, used: number): { left: number; broke: boolean } | null {
    if (!(used > 0)) return null;
    return this.atomic(() => {
      const r = this.db.prepare('UPDATE satchel_wear SET slots_left = MAX(0, slots_left - ?) WHERE wallet = ? AND slots_left > 0').run(Math.floor(used), wallet);
      if (Number(r.changes) === 0) return null;
      const row = this.db.prepare('SELECT slots_left FROM satchel_wear WHERE wallet = ?').get(wallet) as unknown as { slots_left: number };
      const left = Number(row.slots_left);
      if (left <= 0) this.db.prepare('DELETE FROM satchel_wear WHERE wallet = ?').run(wallet);
      return { left, broke: left <= 0 };
    });
  }

  spareSatchels(wallet: string, tiers: number): number[] {
    return Array.from({ length: tiers }, (_, i) => this.perkCount(wallet, satchelPerk(i + 1)));
  }

  insertTrade(e: { wallet: string; ref: string; kind: 'trade' | 'fee'; amount: number; note: string; now: number }): boolean {
    const r = this.db
      .prepare("INSERT OR IGNORE INTO token_ledger (wallet, account_id, kind, ref, amount, status, note, created_at, updated_at) VALUES (?, NULL, ?, ?, ?, 'ok', ?, ?, ?)")
      .run(e.wallet, e.kind, e.ref, toUnits(e.amount), e.note, e.now, e.now);
    return Number(r.changes) > 0;
  }

  atomic<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // (already rolled back)
      }
      throw err;
    }
  }

  // ---- Token Notes ----

  /** Exact units rewarded (or whatever `kind`) since `since`. */
  private unitsSince(kind: LedgerKind, since: number, wallet?: string): number {
    const sql = `SELECT COALESCE(SUM(ABS(amount)), 0) AS n FROM token_ledger WHERE kind = ? AND status != 'failed' AND created_at >= ?${wallet ? ' AND wallet = ?' : ''}`;
    const args: (string | number)[] = wallet ? [kind, since, wallet] : [kind, since];
    return Number((this.db.prepare(sql).get(...args) as unknown as { n: number }).n);
  }

  /** Exact units in open notes, for one origin wallet or everyone. */
  private reservedUnits(wallet?: string): number {
    const r = (wallet
      ? this.db.prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM token_notes WHERE state = 'open' AND origin_wallet = ?").get(wallet)
      : this.db.prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM token_notes WHERE state = 'open'").get()) as unknown as { n: number };
    return Number(r.n);
  }

  reserved(wallet?: string): number {
    return fromUnits(this.reservedUnits(wallet));
  }

  reserveNote(e: { id: string; wallet: string; holder: string; amount: number; slots: number; since: number; pool: number; walletCap: number; ttlMs: number; now: number }): ReserveResult {
    const amount = toUnits(e.amount);
    if (amount <= 0) throw new Error('a note must be worth something');
    return this.atomic(() => {
      if (this.db.prepare('SELECT 1 FROM token_notes WHERE id = ?').get(e.id)) return 'exists';
      const held = this.db.prepare("SELECT COUNT(*) AS n FROM token_notes WHERE holder = ? AND state = 'open'").get(e.holder) as unknown as { n: number };
      if (Number(held.n) >= e.slots) return 'full';
      if (this.unitsSince('reward', e.since) + this.reservedUnits() + amount > toUnits(e.pool)) return 'pool';
      if (this.unitsSince('reward', e.since, e.wallet) + this.reservedUnits(e.wallet) + amount > toUnits(e.walletCap)) return 'wallet';
      this.db
        .prepare("INSERT INTO token_notes (id, origin_wallet, wallet, holder, amount, state, reserved_at, expires_at, lock_until, updated_at) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, 0, ?)")
        .run(e.id, e.wallet, e.wallet, e.holder, amount, e.now, e.now + e.ttlMs, e.now);
      this.logNote(e.now, e.id, 'reserve', e.holder, e.wallet, String(e.amount));
      return 'ok';
    });
  }

  /** One line of a note's history (written in the same transaction as the change it records). */
  private logNote(at: number, id: string, event: string, holder: string | null, wallet: string | null, detail: string | null): void {
    this.db.prepare('INSERT INTO token_note_log (at, note_id, event, holder, wallet, detail) VALUES (?, ?, ?, ?, ?, ?)').run(at, id, event, holder, wallet, detail);
  }

  noteLog(id: string): { at: number; event: string; holder: string | null; wallet: string | null; detail: string | null }[] {
    return (this.db.prepare('SELECT at, event, holder, wallet, detail FROM token_note_log WHERE note_id = ? ORDER BY id').all(id) as unknown as { at: number; event: string; holder: string | null; wallet: string | null; detail: string | null }[]).map((r) => ({ ...r, at: Number(r.at) }));
  }

  bankNote(e: { id: string; holder: string; wallet: string; accountId: string | null; since: number; walletCap: number; now: number }): BankResult {
    return this.atomic((): BankResult => {
      const n = this.db.prepare('SELECT * FROM token_notes WHERE id = ?').get(e.id) as unknown as NoteRow | undefined;
      if (!n || n.state !== 'open' || n.expires_at <= e.now) return { ok: false, why: 'gone' };
      // (a note on the ground is held by ground:<id>: nobody can bank it from there, whatever name they give)
      if (n.holder !== e.holder || n.wallet !== e.wallet || e.holder.startsWith('ground:')) return { ok: false, why: 'holder' };
      if (n.lock_until > e.now) return { ok: false, why: 'locked' };
      if (this.unitsSince('reward', e.since, e.wallet) + n.amount > toUnits(e.walletCap)) return { ok: false, why: 'cap' };
      const r = this.db.prepare("UPDATE token_notes SET state = 'banked', updated_at = ? WHERE id = ? AND state = 'open'").run(e.now, e.id);
      if (Number(r.changes) !== 1) return { ok: false, why: 'gone' };
      const paid = this.db
        .prepare("INSERT OR IGNORE INTO token_ledger (wallet, account_id, kind, ref, amount, status, created_at, updated_at) VALUES (?, ?, 'reward', ?, ?, 'ok', ?, ?)")
        .run(e.wallet, e.accountId, `note:${e.id}`, n.amount, e.now, e.now);
      // (cannot be 0 for a note that was open; if it ever is, undo the lot rather than lose the tokens)
      if (Number(paid.changes) !== 1) throw new Error('a note could not be paid');
      this.logNote(e.now, e.id, 'bank', e.holder, e.wallet, String(fromUnits(n.amount)));
      return { ok: true, amount: fromUnits(n.amount) };
    });
  }

  voidNote(id: string, reason: string, now: number): boolean {
    return this.atomic(() => {
      const r = this.db.prepare("UPDATE token_notes SET state = 'void', void_reason = ?, updated_at = ? WHERE id = ? AND state = 'open'").run(reason, now, id);
      if (Number(r.changes) !== 1) return false;
      this.logNote(now, id, 'void', null, null, reason);
      return true;
    });
  }

  moveNote(e: { id: string; from: string; to: { wallet: string; holder: string }; lockUntil: number; now: number; kind?: string; looted?: boolean }): boolean {
    return this.atomic(() => {
      const r = this.db
        .prepare("UPDATE token_notes SET wallet = ?, holder = ?, lock_until = MAX(lock_until, ?), looted_at = CASE WHEN ? = 1 THEN ? ELSE looted_at END, updated_at = ? WHERE id = ? AND state = 'open' AND holder = ?")
        .run(e.to.wallet, e.to.holder, e.lockUntil, e.looted ? 1 : 0, e.now, e.now, e.id, e.from);
      if (Number(r.changes) !== 1) return false;
      this.logNote(e.now, e.id, e.kind ?? 'move', e.to.holder, e.to.wallet, `from ${e.from}`);
      return true;
    });
  }

  lootedSince(wallet: string, since: number): number {
    const r = this.db.prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM token_notes WHERE wallet = ? AND origin_wallet != wallet AND looted_at >= ? AND looted_at > 0 AND state != 'void'").get(wallet, since) as unknown as { n: number };
    return fromUnits(Number(r.n));
  }

  /** Void every open note matching `where` (a SQL condition with one `?` for a time), logging each. */
  private voidWhere(where: string, at: number, reason: string, now: number): number {
    return this.atomic(() => {
      const ids = (this.db.prepare(`SELECT id FROM token_notes WHERE state = 'open' AND ${where}`).all(at) as unknown as { id: string }[]).map((r) => r.id);
      for (const id of ids) {
        this.db.prepare("UPDATE token_notes SET state = 'void', void_reason = ?, updated_at = ? WHERE id = ? AND state = 'open'").run(reason, now, id);
        this.logNote(now, id, 'void', null, null, reason);
      }
      return ids.length;
    });
  }

  releaseExpired(now: number): number {
    return this.voidWhere('expires_at <= ?', now, 'expired', now);
  }

  releaseGround(before: number, now: number): number {
    return this.voidWhere("substr(holder, 1, 7) = 'ground:' AND updated_at < ?", before, 'lost', now);
  }

  notesOf(holder: string): TokenNote[] {
    return (this.db.prepare("SELECT * FROM token_notes WHERE holder = ? AND state = 'open' ORDER BY reserved_at, rowid").all(holder) as unknown as NoteRow[]).map(toNote);
  }

  getNote(id: string): TokenNote | null {
    const r = this.db.prepare('SELECT * FROM token_notes WHERE id = ?').get(id) as unknown as NoteRow | undefined;
    return r ? toNote(r) : null;
  }

  setting(key: string): string | null {
    const r = this.db.prepare('SELECT value FROM ledger_meta WHERE key = ?').get(`setting:${key}`) as unknown as { value: string } | undefined;
    return r?.value ?? null;
  }

  setSetting(key: string, value: string): void {
    this.db.prepare('INSERT INTO ledger_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(`setting:${key}`, value);
  }

  addPrice(at: number, usd: number): void {
    if (!Number.isFinite(usd) || usd <= 0) throw new Error('a price must be a positive number');
    this.db.prepare('INSERT INTO token_prices (at, usd) VALUES (?, ?)').run(at, usd);
  }

  pricesSince(since: number): { at: number; usd: number }[] {
    return (this.db.prepare('SELECT at, usd FROM token_prices WHERE at >= ? ORDER BY at').all(since) as unknown as { at: number; usd: number }[]).map((r) => ({ at: Number(r.at), usd: Number(r.usd) }));
  }

  perkCount(wallet: string, perk: string): number {
    const r = this.db.prepare('SELECT count FROM wallet_perks WHERE wallet = ? AND perk = ?').get(wallet, perk) as unknown as { count: number } | undefined;
    return r?.count ?? 0;
  }

  updateWithdraw(id: number, patch: { status?: LedgerStatus; signature?: string; lastValid?: number; note?: string }, now: number): void {
    this.db
      .prepare('UPDATE token_ledger SET status = COALESCE(?, status), signature = COALESCE(?, signature), last_valid = COALESCE(?, last_valid), note = COALESCE(?, note), updated_at = ? WHERE id = ? AND kind = ?')
      .run(patch.status ?? null, patch.signature ?? null, patch.lastValid ?? null, patch.note ?? null, now, id, 'withdraw');
  }

  get(id: number): LedgerEntry | null {
    const r = this.db.prepare('SELECT * FROM token_ledger WHERE id = ?').get(id) as unknown as Row | undefined;
    return r ? toEntry(r) : null;
  }

  balance(wallet: string): number {
    return fromUnits(this.balanceUnits(wallet));
  }

  /** The balance as an exact integer of units (what every check against a price is made on). */
  private balanceUnits(wallet: string): number {
    const r = this.db.prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM token_ledger WHERE wallet = ? AND status != 'failed'").get(wallet) as unknown as { n: number };
    return Number(r.n);
  }

  sumSince(kind: LedgerKind, since: number, wallet?: string): number {
    const sql = `SELECT CAST(COALESCE(SUM(ABS(amount)), 0) AS REAL) AS n FROM token_ledger WHERE kind = ? AND status != 'failed' AND created_at >= ?${wallet ? ' AND wallet = ?' : ''}`;
    const args: (string | number)[] = wallet ? [kind, since, wallet] : [kind, since];
    return fromUnits((this.db.prepare(sql).get(...args) as unknown as { n: number }).n);
  }

  total(kind: LedgerKind): number {
    const r = this.db.prepare("SELECT CAST(COALESCE(SUM(ABS(amount)), 0) AS REAL) AS n FROM token_ledger WHERE kind = ? AND status != 'failed'").get(kind) as unknown as { n: number };
    return fromUnits(r.n);
  }

  countRewards(wallet: string, prefix: string): number {
    // (substr, not LIKE: a prefix is plain text and must not be read as a pattern)
    const r = this.db.prepare("SELECT COUNT(*) AS n FROM token_ledger WHERE wallet = ? AND kind = 'reward' AND status != 'failed' AND substr(ref, 1, ?) = ?").get(wallet, prefix.length, prefix) as unknown as { n: number };
    return r.n;
  }

  pendingFor(wallet: string): LedgerEntry | null {
    const r = this.db.prepare("SELECT * FROM token_ledger WHERE wallet = ? AND kind = 'withdraw' AND status = 'pending' ORDER BY id LIMIT 1").get(wallet) as unknown as Row | undefined;
    return r ? toEntry(r) : null;
  }

  listPending(): LedgerEntry[] {
    return (this.db.prepare("SELECT * FROM token_ledger WHERE kind = 'withdraw' AND status = 'pending' ORDER BY id").all() as unknown as Row[]).map(toEntry);
  }

  history(wallet: string, limit: number): LedgerEntry[] {
    return (this.db.prepare('SELECT * FROM token_ledger WHERE wallet = ? ORDER BY id DESC LIMIT ?').all(wallet, limit) as unknown as Row[]).map(toEntry);
  }

  daily(since: number): EconomyRow[] {
    const rows = this.db
      .prepare(
        `SELECT created_at / 86400000 AS day, kind,
           CASE kind
             WHEN 'reward' THEN CASE WHEN substr(ref, 1, 6) = 'clear:' THEN 'clear' WHEN substr(ref, 1, 7) = 'bounty:' THEN 'bounty' ELSE 'achievement' END
             WHEN 'spend' THEN COALESCE(note, 'Purchase')
             WHEN 'trade' THEN CASE WHEN substr(note, 1, 6) = 'Sold: ' THEN 'sale' ELSE 'other' END
             ELSE '' END AS sub,
           COUNT(*) AS n, CAST(SUM(ABS(amount)) AS REAL) AS sum, COUNT(DISTINCT wallet) AS wallets
         FROM token_ledger WHERE status != 'failed' AND created_at >= ?
         GROUP BY day, kind, sub ORDER BY day, kind, sub`,
      )
      .all(since) as unknown as EconomyRow[];
    return rows.map((r) => ({ day: Number(r.day), kind: r.kind, sub: r.sub, n: Number(r.n), sum: fromUnits(Number(r.sum)), wallets: Number(r.wallets) }));
  }

  held(): { tokens: number; wallets: number } {
    const r = this.db
      .prepare("SELECT CAST(COALESCE(SUM(b), 0) AS REAL) AS tokens, COUNT(*) AS wallets FROM (SELECT SUM(amount) AS b FROM token_ledger WHERE status != 'failed' AND wallet != 'house' GROUP BY wallet HAVING b > 0)")
      .get() as unknown as { tokens: number; wallets: number };
    return { tokens: fromUnits(Number(r.tokens)), wallets: Number(r.wallets) };
  }

  earnersByDay(since: number): Map<number, number> {
    const rows = this.db
      .prepare("SELECT created_at / 86400000 AS day, COUNT(DISTINCT wallet) AS n FROM token_ledger WHERE kind = 'reward' AND status != 'failed' AND created_at >= ? GROUP BY day")
      .all(since) as unknown as { day: number; n: number }[];
    return new Map(rows.map((r) => [Number(r.day), Number(r.n)]));
  }

  earners(since: number): number {
    const r = this.db.prepare("SELECT COUNT(DISTINCT wallet) AS n FROM token_ledger WHERE kind = 'reward' AND status != 'failed' AND created_at >= ?").get(since) as unknown as { n: number };
    return Number(r.n);
  }
}
