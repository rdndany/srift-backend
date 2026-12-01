import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomInt, randomUUID } from 'node:crypto';
import { ACHIEVEMENT_BY_ID, I, MOUNTS, POTIONS, POTION_LABEL, describePotion, mountItemId, mountSpeedText, potionName, type MountDef, type PotionDef, type PotionEffect, ACH_TIERS, ACH_TIER_ORDER, BOUNTY_BY_ID, BOUNTY_TIERS, OUTFITS, OUTFIT_TIERS, LOOT_LOCK_HOURS, rollDeathDrop, rollNote, type NoteTier, type SatchelNote, SATCHEL_SLOTS, STASH_MAX_TABS, STASH_TAB_SLOTS, addressToPublicKey, bountiesOn, dayName, dayOf, outfitSetItemId, type AchTier } from '@solrift/shared';
import { AuthError, SESSION_COOKIE, json, readBody, readCookie, type AuthService } from './auth';
import { DEFAULT_RPC, MockChain, SolanaChain, TokenError, loadKeypair, type Cluster, type TokenChain } from './tokenChain';
import { PERK_HERO_SLOT, PERK_HOLLOW_KEY, PERK_OUTFIT_PREFIX, PERK_STASH_TAB, satchelPerk, type BankResult, type LedgerEntry, type TokenNote, type TokenRepo } from './tokenRepo';

/** What an outfit is bought by (`outfit:<id>`, see `OUTFITS`). */
const SKU_OUTFIT = 'outfit:';
const DAY_MS = 24 * 60 * 60 * 1000;
/** A withdrawal that was debited but never got a signature (the server died in between) never reached the chain: it is released after this. */
const UNSENT_AFTER_MS = 2 * 60 * 1000;

/**
 * How the $SOLRIFT token is set up. Everything starts off: with no `mint` the game pays nothing, the page says "Announced at
 * launch" and the wallet panel is hidden. Setting `TOKEN_MINT` (and `SOLANA_CLUSTER`) turns on rewards; adding `TREASURY_KEYPAIR`
 * turns on withdrawals.
 */
export interface TokenConfig {
  /** The mint address, or null while there is no token. */
  mint: string | null;
  cluster: Cluster | null;
  rpcUrl: string | null;
  /** Whole tokens the game may reward in one UTC day, across everyone (the pool: when it is dry, rewards stop until tomorrow). */
  dailyPool: number;
  /** Whole tokens one wallet may be rewarded in one UTC day. */
  walletDailyReward: number;
  /** The smallest withdrawal, in whole tokens. */
  minWithdraw: number;
  /** Whole tokens one wallet may withdraw in one UTC day. */
  walletDailyWithdraw: number;
  /**
   * What a dungeon clear pays a wallet, in order, through one UTC day: the first clear pays `clearRewards[0]`, the next
   * `clearRewards[1]` and so on, and once the list is used up the rest of the day's clears pay nothing. Empty: clears pay nothing.
   */
  clearRewards: readonly number[];
  /**
   * What the extra hero slots cost, in order: the first one a wallet buys (its fourth character) costs `slotPrices[0]`, the next
   * `slotPrices[1]`, and a wallet that has bought them all can buy no more. Empty: no slots are for sale.
   */
  slotPrices: readonly number[];
  /** What the extra stash tabs cost, in order (27 more slots each; empty: none for sale, at most `STASH_MAX_TABS`). */
  stashPrices: readonly number[];
  /**
   * What a daily bounty pays, once per wallet per UTC day: `[easy, medium, hard]`. Empty: bounties pay nothing (they are still shown and
   * counted). Inside the same pool and caps as the other rewards.
   */
  bountyRewards: readonly number[];
  /** What an outfit costs by tier: common, rare, epic (empty: none for sale). */
  outfitPrices: readonly number[];
  /** What a Hollow Key costs, in whole tokens (0: keys are not for sale). A key lets a party into the Hollow Deep without a Hollow Sigil. */
  keyPrice: number;
  /** What a Repair Kit costs, in whole tokens (0 or unset: kits are not for sale). A kit is an item, put in the Stash: using it makes all the worn gear whole. */
  kitPrice?: number;
  /** What the Speed potions cost, in whole tokens: [small, large] (empty or unset: none for sale). Each is an item, put in the bags of the hero that buys it. */
  potionPrices?: PotionPrices;
  /** What the Fenrir mounts cost, in whole tokens, by mount id (unset or missing: not for sale). Each is a horn, put in the bags of the hero that buys it. */
  mountPrices?: MountPrices;
  /** What each size of satchel costs, in whole tokens (empty or unset: none for sale; at most `SATCHEL_SLOTS.length` sizes). A satchel is what carries Token Notes, and it is used up. */
  satchelPrices?: readonly number[];
  /**
   * The cap on what Token Notes can drop (see `noteDrops.ts`), in tokens, until a price is known: the number worth about `noteUsd` dollars.
   * Once prices come in (`TokenService.recordPrice`) the cap follows them, once a day, between `noteCapMin` and `noteCapMax`.
   */
  noteCap?: number;
  noteCapMin?: number;
  noteCapMax?: number;
  /** The dollars the cap is meant to be worth (the design says one to two). */
  noteUsd?: number;
}

/** The most Hollow Keys a wallet may hold at once. */
export const KEY_MAX = 10;
export const DEFAULT_KEY_PRICE = 15;
/** How many Token Notes a hero can carry with each tier of satchel (tier 1 first). A wallet with no satchel carries none. */
export { SATCHEL_SLOTS };
/** What each size of satchel costs (smallest first). Placeholders until the drop economy is tuned. */
export const DEFAULT_SATCHEL_PRICES: readonly number[] = [20, 60, 160];
/** The most satchels of one size a wallet holds unopened at once. */
export const SATCHEL_STOCK_MAX = 3;
/** The shop's names for the sizes. */
const SATCHEL_NAMES: readonly string[] = ['Small satchel', 'Satchel', 'Large satchel'];
/** Placeholders until the token has a price: the note cap in tokens, its floor and ceiling, and the dollars it should be worth. */
export const DEFAULT_NOTE_CAP = 100;
export const DEFAULT_NOTE_CAP_MIN = 10;
export const DEFAULT_NOTE_CAP_MAX = 1000;
export const DEFAULT_NOTE_USD = 1.5;
/** The prices the cap is averaged over, and how old the latest one may be before the cap is left alone and an alert is raised. */
const PRICE_WINDOW_MS = DAY_MS;
const PRICE_STALE_MS = 6 * 60 * 60 * 1000;
/** A note lying on the ground longer than this (a minute: twice the time it may lie) is one the server lost sight of. */
const GROUND_LOST_MS = 60_000;
/** A Token Note that is not banked within this long is worth nothing and its tokens go back to the pool. */
export const NOTE_TTL_MS = 48 * 60 * 60 * 1000;
export const DEFAULT_KIT_PRICE = 25;
export type PotionPrices = Readonly<Partial<Record<PotionEffect, readonly [number, number]>>>;
export const DEFAULT_POTION_PRICES: PotionPrices = { speed: [10, 25], healing: [8, 20], antidote: [6, 15], fire: [12, 30], water: [10, 25], night: [10, 25], stoneskin: [15, 40], leaping: [10, 25], mining: [15, 40], wisdom: [20, 50], regen: [12, 30], jewels: [30, 75] };
/** What a potion costs under a price list: 0 when it is not for sale. */
export const potionPriceOf = (prices: PotionPrices | undefined, p: PotionDef): number => prices?.[p.effect]?.[p.size === 'small' ? 0 : 1] ?? 0;
export type MountPrices = Readonly<Record<string, number>>;
export const DEFAULT_MOUNT_PRICES: MountPrices = { fenrir: 100, fenrir_black: 200, fenrir_blue: 200, fenrir_gold: 400 };
/** The mounts the shop sells: the ones the world does not give. */
const shopMounts = (): readonly MountDef[] => MOUNTS.filter((m) => m.source === 'shop');
/** What a mount is bought by (`mount:fenrir_gold`). */
const SKU_MOUNT = 'mount:';
export const mountSku = (m: MountDef): string => `${SKU_MOUNT}${m.id}`;
/** What a Repair Kit is bought by. */
export const SKU_REPAIR_KIT = 'repair-kit';
/** What a potion is bought by (`potion:speed-small`, `potion:speed-large`: see `POTIONS`). */
const SKU_POTION = 'potion:';
export const potionSku = (p: PotionDef): string => `${SKU_POTION}${p.effect}-${p.size}`;
export const DEFAULT_BOUNTY_REWARDS: readonly number[] = [3, 6, 12];
export const DEFAULT_CLEAR_REWARDS: readonly number[] = [20, 10, 5, 3, 2];
export const DEFAULT_SLOT_PRICES: readonly number[] = [100, 250];
export const DEFAULT_OUTFIT_PRICES: readonly number[] = [30, 60, 120];
export const DEFAULT_STASH_PRICES: readonly number[] = [50, 120];
export const DEFAULT_TOKEN_LIMITS = { dailyPool: 50_000, walletDailyReward: 500, minWithdraw: 20, walletDailyWithdraw: 1_000, clearRewards: DEFAULT_CLEAR_REWARDS, slotPrices: DEFAULT_SLOT_PRICES, stashPrices: DEFAULT_STASH_PRICES, bountyRewards: DEFAULT_BOUNTY_REWARDS, outfitPrices: DEFAULT_OUTFIT_PRICES, keyPrice: DEFAULT_KEY_PRICE, kitPrice: DEFAULT_KIT_PRICE, potionPrices: DEFAULT_POTION_PRICES, mountPrices: DEFAULT_MOUNT_PRICES, satchelPrices: DEFAULT_SATCHEL_PRICES } as const;

export const NO_TOKEN: TokenConfig = { mint: null, cluster: null, rpcUrl: null, ...DEFAULT_TOKEN_LIMITS };

const CLUSTERS: readonly Cluster[] = ['mainnet-beta', 'devnet', 'testnet'];

const whole = (env: NodeJS.ProcessEnv, name: string, fallback: number): number => {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a whole number, got "${raw}"`);
  return n;
};

/** Who holds a note that is lying on the ground: the ground itself, by the note's id (so each is held by exactly one thing). */
export const groundHolder = (id: string): string => `ground:${id}`;

/** A fair random number in [0, 1) from the system's source (a note's drop is money: it is not left to Math.random). */
const secureRandom = (): number => randomInt(0, 2 ** 30) / 2 ** 30;

/** A positive number, fractions allowed ("1.5"). */
const positive = (env: NodeJS.ProcessEnv, name: string, fallback: number): number => {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a number above 0, got "${raw}"`);
  return n;
};

/** "20,10,5" -> [20, 10, 5]; "off" or "none" -> [] (nothing on the list). Anything else is an error. */
const rewardList = (env: NodeJS.ProcessEnv, name: string, fallback: readonly number[]): readonly number[] => {
  const raw = env[name]?.trim();
  if (raw === undefined || raw === '') return fallback;
  if (raw === 'off' || raw === 'none') return [];
  const list = raw.split(',').map((s) => Number(s.trim()));
  if (list.some((n) => !Number.isInteger(n) || n < 1)) throw new Error(`${name} must be whole numbers of at least 1, separated by commas (or "off"), got "${raw}"`);
  if (list.length > 50) throw new Error(`${name} has more than 50 entries`);
  return list;
};

/**
 * What the potions cost: TOKEN_POTION_PRICES is a list of `effect=small/large` (`speed=10/25,healing=8/20`), laid over the default prices;
 * `effect=off` takes one effect off the shelf, and `off` the lot. Anything else is an error.
 */
function potionPricesFromEnv(env: NodeJS.ProcessEnv): PotionPrices {
  const raw = env.TOKEN_POTION_PRICES?.trim();
  if (raw === undefined || raw === '') return DEFAULT_POTION_PRICES;
  if (raw === 'off' || raw === 'none') return {};
  const prices: Partial<Record<PotionEffect, readonly [number, number]>> = { ...DEFAULT_POTION_PRICES };
  for (const part of raw.split(',')) {
    const [name, value] = part.split('=').map((s) => s.trim());
    if (!name || !(name in POTION_LABEL) || value === undefined) throw new Error(`TOKEN_POTION_PRICES entries look like effect=small/large (effects: ${Object.keys(POTION_LABEL).join(', ')}), got "${part.trim()}"`);
    if (value === 'off') {
      delete prices[name as PotionEffect];
      continue;
    }
    const amounts = value.split('/').map((s) => Number(s.trim()));
    if (amounts.length !== 2 || amounts.some((n) => !Number.isInteger(n) || n < 1)) throw new Error(`TOKEN_POTION_PRICES: ${name} needs two whole amounts, small/large (or "off"), got "${value}"`);
    prices[name as PotionEffect] = [amounts[0], amounts[1]];
  }
  return prices;
}

/**
 * What the mounts cost: TOKEN_MOUNT_PRICES is a list of `mount=price` (`fenrir_gold=500,fenrir=80`), laid over the default prices;
 * `mount=off` takes one off the shelf, and `off` the lot. Anything else is an error.
 */
function mountPricesFromEnv(env: NodeJS.ProcessEnv): MountPrices {
  const raw = env.TOKEN_MOUNT_PRICES?.trim();
  if (raw === undefined || raw === '') return DEFAULT_MOUNT_PRICES;
  if (raw === 'off' || raw === 'none') return {};
  const prices: Record<string, number> = { ...DEFAULT_MOUNT_PRICES };
  const names = shopMounts().map((m) => m.id);
  for (const part of raw.split(',')) {
    const [name, value] = part.split('=').map((s) => s.trim());
    if (!name || !names.includes(name as never) || value === undefined) throw new Error(`TOKEN_MOUNT_PRICES entries look like mount=price (mounts: ${names.join(', ')}), got "${part.trim()}"`);
    if (value === 'off') {
      delete prices[name];
      continue;
    }
    const amount = Number(value);
    if (!Number.isInteger(amount) || amount < 1) throw new Error(`TOKEN_MOUNT_PRICES: ${name} needs a whole amount (or "off"), got "${value}"`);
    prices[name] = amount;
  }
  return prices;
}

/** Read the token settings from the environment, failing loudly on anything half-set (money should never run on a guess). */
export function tokenConfigFromEnv(env: NodeJS.ProcessEnv): TokenConfig {
  const limits = {
    dailyPool: whole(env, 'TOKEN_DAILY_POOL', DEFAULT_TOKEN_LIMITS.dailyPool),
    walletDailyReward: whole(env, 'TOKEN_WALLET_DAILY_REWARD', DEFAULT_TOKEN_LIMITS.walletDailyReward),
    minWithdraw: whole(env, 'TOKEN_MIN_WITHDRAW', DEFAULT_TOKEN_LIMITS.minWithdraw),
    walletDailyWithdraw: whole(env, 'TOKEN_WALLET_DAILY_WITHDRAW', DEFAULT_TOKEN_LIMITS.walletDailyWithdraw),
    clearRewards: rewardList(env, 'TOKEN_CLEAR_REWARDS', DEFAULT_CLEAR_REWARDS),
    slotPrices: rewardList(env, 'TOKEN_SLOT_PRICES', DEFAULT_SLOT_PRICES),
    stashPrices: rewardList(env, 'TOKEN_STASH_PRICES', DEFAULT_STASH_PRICES),
    bountyRewards: rewardList(env, 'TOKEN_BOUNTY_REWARDS', DEFAULT_BOUNTY_REWARDS),
    outfitPrices: rewardList(env, 'TOKEN_OUTFIT_PRICES', DEFAULT_OUTFIT_PRICES),
    keyPrice: whole(env, 'TOKEN_KEY_PRICE', DEFAULT_KEY_PRICE),
    kitPrice: whole(env, 'TOKEN_KIT_PRICE', DEFAULT_KIT_PRICE),
    potionPrices: potionPricesFromEnv(env),
    mountPrices: mountPricesFromEnv(env),
    satchelPrices: rewardList(env, 'TOKEN_SATCHEL_PRICES', DEFAULT_SATCHEL_PRICES).slice(0, SATCHEL_SLOTS.length),    noteCap: positive(env, 'TOKEN_NOTE_CAP', DEFAULT_NOTE_CAP),
    noteCapMin: positive(env, 'TOKEN_NOTE_CAP_MIN', DEFAULT_NOTE_CAP_MIN),
    noteCapMax: positive(env, 'TOKEN_NOTE_CAP_MAX', DEFAULT_NOTE_CAP_MAX),
    noteUsd: positive(env, 'TOKEN_NOTE_USD', DEFAULT_NOTE_USD),
  };
  if (limits.outfitPrices.length !== 0 && limits.outfitPrices.length !== OUTFIT_TIERS.length) throw new Error(`TOKEN_OUTFIT_PRICES needs ${OUTFIT_TIERS.length} amounts (common, rare, epic), or "off"`);
  if (limits.bountyRewards.length !== 0 && limits.bountyRewards.length !== BOUNTY_TIERS.length) throw new Error(`TOKEN_BOUNTY_REWARDS needs ${BOUNTY_TIERS.length} amounts (easy, medium, hard), or "off"`);
  if (limits.noteCapMin > limits.noteCapMax) throw new Error('TOKEN_NOTE_CAP_MIN is above TOKEN_NOTE_CAP_MAX');
  const mint = env.TOKEN_MINT?.trim() || null;
  if (!mint) return { mint: null, cluster: null, rpcUrl: null, ...limits };
  const pub = addressToPublicKey(mint);
  if (!pub) throw new Error('TOKEN_MINT is not a valid Solana address');
  const cluster = env.SOLANA_CLUSTER?.trim() as Cluster | undefined;
  if (!cluster || !CLUSTERS.includes(cluster)) throw new Error(`SOLANA_CLUSTER must be one of ${CLUSTERS.join(', ')} when TOKEN_MINT is set (the same address means different things on devnet and mainnet)`);
  return { mint, cluster, rpcUrl: env.SOLANA_RPC_URL?.trim() || DEFAULT_RPC[cluster], ...limits };
}

/** The chain for a config: real Solana (read-only without a treasury key), or the in-memory one for `TOKEN_DEV_MOCK=1`. */
export function tokenChainFromEnv(cfg: TokenConfig, env: NodeJS.ProcessEnv): TokenChain | null {
  if (!cfg.mint) return null;
  if (env.TOKEN_DEV_MOCK === '1') {
    if (env.NODE_ENV === 'production') throw new Error('TOKEN_DEV_MOCK=1 must never run in production');
    console.warn('[solrift] TOKEN_DEV_MOCK=1: token payouts are FAKE (in memory, nothing reaches any chain)');
    return new MockChain();
  }
  const treasury = env.TREASURY_KEYPAIR ? loadKeypair(env.TREASURY_KEYPAIR) : undefined;
  return new SolanaChain({ rpcUrl: cfg.rpcUrl!, mint: cfg.mint, treasury });
}

/** 1234567.5 -> "1,234,567.5" */
export function formatUnits(units: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const intPart = (units / base).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = decimals > 0 ? (units % base).toString().padStart(decimals, '0').replace(/0+$/, '') : '';
  return frac ? `${intPart}.${frac}` : intPart;
}

export interface TokenInfoView {
  /** False until a mint is set: the page then says "Announced at launch". */
  live: boolean;
  mint: string | null;
  cluster: Cluster | null;
  decimals: number | null;
  /** Total supply as it reads ("1,000,000,000"), or null when it cannot be read from the chain. */
  supply: string | null;
  /** Whether withdrawals are open (a treasury is set up). */
  withdrawals: boolean;
  /** Whole tokens each achievement tier pays. */
  tiers: Record<AchTier, number>;
  limits: { dailyPool: number; walletDailyReward: number; minWithdraw: number; walletDailyWithdraw: number; clearRewards: number[]; slotPrices: number[]; stashPrices: number[]; bountyRewards: number[]; outfitPrices: number[]; keyPrice: number; kitPrice: number; potionPrices: Record<string, [number, number]>; mountPrices: Record<string, number> };
  /** Whole tokens, for the "honest numbers" the page promises. `spentTotal` is what players spent in the game: it stays in the treasury. */
  pool: { paidToday: number; paidTotal: number; withdrawnTotal: number; spentTotal: number };
  explorer: { token: string; tx: string; suffix: string } | null;
}

/** One UTC day of the economy, in whole tokens. `spent` is what players put into the game (purchases and the house's cuts): it stays in the treasury. */
export interface EconomyDay {
  day: string;
  earned: number;
  spent: number;
  withdrawn: number;
  sales: number;
  salesVolume: number;
  earners: number;
}

/**
 * How the tokens move, for the economy page: what comes in as rewards, what goes back to the treasury by spending, what leaves the game
 * by withdrawal, and what players hold. Public, and it names no wallet.
 */
export interface EconomyView {
  /** The last days, oldest first, today last (a day with nothing in it is there too, at zero). */
  days: EconomyDay[];
  totals: {
    earned: { achievements: number; clears: number; bounties: number; total: number };
    spent: { items: { label: string; amount: number }[]; fees: number; total: number };
    withdrawn: number;
    sales: { count: number; volume: number };
  };
  /** What players hold in balances (what the treasury owes them), and how many wallets hold any. */
  held: { tokens: number; wallets: number };
  /** Different wallets that earned something in the last 7 days. */
  earners7d: number;
  /** What was spent, in each hundred earned, all time (null before anything was earned). */
  returnedPct: number | null;
  dailyPool: number;
  paidToday: number;
}

export interface LedgerView {
  id: number;
  kind: 'reward' | 'withdraw' | 'spend' | 'trade' | 'fee';
  /** For a reward, the achievement's name; for a purchase, what was bought. */
  label: string;
  amount: number;
  status: 'ok' | 'pending' | 'done' | 'failed';
  signature: string | null;
  at: number;
}

export interface TokenMeView {
  balance: number;
  /** A withdrawal waiting for the chain, if any. */
  pending: { amount: number; signature: string | null } | null;
  /** What this wallet may still withdraw today. */
  withdrawableToday: number;
  history: LedgerView[];
  /** What this wallet can spend its balance on. */
  shop: ShopItemView[];
  /** Every outfit for sale and what it costs (empty when none are for sale): a buyer gets the item in the Stash. */
  outfits: OutfitView[];
  /** How many slots of the wallet's Stash are free (an outfit needs one to be bought); null when the Stash cannot be read. */
  stashFree: number | null;
  /** How many slots of the bags of the hero in the game are free (an item bought needs room there); null when the hero is not in the game. */
  bagFree: number | null;
}

/** One outfit, as the wallet sees it. */
export interface OutfitView {
  id: string;
  name: string;
  blurb: string;
  tier: string;
  shirt: string;
  pants: string;
  /** The class whose set it is: only its heroes can wear it. */
  cls: string;
  trim: string;
  glow: string;
  /** What it costs. */
  price: number | null;
  /** How many of it the wallet has in its Stash right now (it is an item: it may also be in a bag, on a hero, or sold). */
  have: number;
}

/** What the token shop needs of the Stash of the realm (see `GameRoom`): a wallet's, whether or not any of its heroes is in the world. */
export interface StashPort {
  /** Empty slots. */
  free(wallet: string): number;
  /** How many of an item are in it. */
  count(wallet: string, itemId: number): number;
  /** Put one of an item in it, written down at once; false when there is no room (nothing is put in). */
  give(wallet: string, itemId: number): boolean;
  /** Would one of an item fit (a free slot, or a stack of it with room)? Without it a free slot is asked for. */
  fits?(wallet: string, itemId: number): boolean;
}

/**
 * What the token shop needs of the bags of a hero in the game (see `GameRoom`): what is bought goes straight in, and the hero sees it at once.
 * A hero that is not in the game has no bags to put anything in (so nothing can be bought for it).
 */
export interface BagPort {
  /** How many of an item the hero carries (0 when it is not in the game). */
  count(accountId: string, itemId: number): number;
  /** Empty slots of its bags; null when the hero is not in the game. */
  free(accountId: string): number | null;
  /** Would one of an item fit in them (a free slot, or a stack with room)? Null when the hero is not in the game. */
  fits(accountId: string, itemId: number): boolean | null;
  /** Put one of an item in them, tell the hero and write it down at once; false when it does not fit or the hero is not in the game (nothing is put in). */
  give(accountId: string, itemId: number, name: string): boolean;
}

/** One thing for sale for $SOLRIFT, as the wallet sees it. */
export interface ShopItemView {
  sku: string;
  name: string;
  blurb: string;
  /** How many the wallet has bought (a consumable: holds now), and how many it can buy in all (a consumable: hold at once). */
  owned: number;
  max: number;
  /** Used up when it is used (a key), rather than kept for good (a slot). */
  consumable: boolean;
  /** What the next one costs (null: none left to buy). */
  price: number | null;
}

/** One movement the Auction House asks the ledger for (see `AuctionHouse.moves`). */
export interface TradeMove {
  id: number;
  wallet: string;
  amount: number;
  kind: 'trade' | 'fee';
  note: string;
}

export type BuyResult = { sku: string; name: string; price: number };

export type WithdrawResult = { status: 'done' | 'pending'; amount: number; signature: string };

export class TokenService {
  /** Withdrawals this process is working on (the reconciler leaves them alone). */
  private readonly inFlight = new Set<number>();
  private mintCache: { at: number; decimals: number; supply: bigint } | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private warnedDry = false;
  /** Where a bought outfit goes: set by the server once the room exists (without it outfits cannot be bought). */
  stash: StashPort | null = null;
  /** Where a bought item goes, when the game is running: the bags of the hero that buys it (without it, the Stash). */
  bags: BagPort | null = null;

  constructor(
    private readonly repo: TokenRepo,
    readonly cfg: TokenConfig = NO_TOKEN,
    private readonly chain: TokenChain | null = null,
    private readonly now: () => number = Date.now,
  ) {}

  /** True once there is a token: rewards are paid. */
  get live(): boolean {
    return !!this.cfg.mint;
  }

  get canWithdraw(): boolean {
    return this.live && !!this.chain?.canSend;
  }

  private dayStart(): number {
    const t = this.now();
    return t - (t % DAY_MS);
  }

  // ---- rewards ------------------------------------------------------------------------------------------------

  /**
   * An achievement was won: pay its tier's reward into the wallet's balance. Paid once per wallet per achievement (a deleted and
   * remade character cannot win it again), inside the day's pool and the wallet's daily cap. Returns the whole tokens credited
   * (0: no token yet, already paid, or a limit reached). Never throws: a payout problem must not disturb the game.
   */
  reward(wallet: string, accountId: string | null, achievementId: string): number {
    if (!this.live) return 0;
    try {
      const a = ACHIEVEMENT_BY_ID.get(achievementId);
      if (!a || a.board !== 'realm') return 0;
      const amount = ACH_TIERS[a.tier].reward;
      if (!this.roomFor(wallet, amount)) return 0;
      return this.repo.insertReward({ wallet, accountId, ref: achievementId, amount, now: this.now() }) ? amount : 0;
    } catch (err) {
      console.error('[solrift] token: crediting a reward failed', err);
      return 0;
    }
  }

  /**
   * A daily bounty was finished (see bounties.ts): pay what its tier is worth, once per wallet per day (the ledger's one-row-per-ref rule:
   * `bounty:<UTC day>:<id>`, so a second character of the wallet finishing the same bounty is not paid again). Only a bounty that was really
   * posted for a day that is today or yesterday (UTC) is paid. Inside the same pool and caps as the other rewards. Returns the whole tokens
   * credited (0: no token, nothing posted by that name, already paid, or a limit reached). Never throws.
   */
  rewardBounty(wallet: string, accountId: string | null, day: number, id: string): number {
    if (!this.live || this.cfg.bountyRewards.length === 0) return 0;
    try {
      const def = BOUNTY_BY_ID.get(id);
      const today = dayOf(this.now());
      if (!def || !Number.isInteger(day) || day < today - 1 || day > today || !bountiesOn(day).some((b) => b.id === id)) return 0;
      const amount = this.cfg.bountyRewards[BOUNTY_TIERS.indexOf(def.tier)];
      if (!amount || !this.roomFor(wallet, amount)) return 0;
      return this.repo.insertReward({ wallet, accountId, ref: `bounty:${dayName(day)}:${id}`, amount, now: this.now() }) ? amount : 0;
    } catch (err) {
      console.error('[solrift] token: crediting a bounty failed', err);
      return 0;
    }
  }

  /** Is there room in the day's pool, and in this wallet's daily cap, for `amount` more? */
  private roomFor(wallet: string, amount: number): boolean {
    const day = this.dayStart();
    // (the tokens in open Token Notes are set aside: they count against the pool and the wallet's cap until they are banked or given back)
    if (this.repo.sumSince('reward', day) + this.repo.reserved() + amount > this.cfg.dailyPool) {
      if (!this.warnedDry) console.warn('[solrift] token: the daily reward pool is dry, rewards stop until tomorrow (UTC)');
      this.warnedDry = true;
      return false;
    }
    this.warnedDry = false;
    return this.repo.sumSince('reward', day, wallet) + this.repo.reserved(wallet) + amount <= this.cfg.walletDailyReward;
  }

  // ---- satchel and Token Notes ------------------------------------------------------------------------------------

  /** The satchel the wallet is using (opening one it holds when none is open): its size and the slots it has left. Null: none. Never throws. */
  private openSatchel(wallet: string): { tier: number; left: number } | null {
    if (!this.live) return null;
    try {
      return this.repo.openSatchel(wallet, SATCHEL_SLOTS);
    } catch (err) {
      console.error('[solrift] token: opening a satchel failed', err);
      return null;
    }
  }

  /** How many Token Notes a hero of this wallet can carry: the slots the satchel in use has left (0: none, so nothing can be carried). */
  satchelSlots(wallet: string): number {
    return this.openSatchel(wallet)?.left ?? 0;
  }

  /**
   * Set `amount` tokens aside in a new Token Note carried by `holder` (a hero of `wallet`), inside the pool, the wallet's cap and the
   * satchel's room. Returns the note, or null (nothing carried, no room, a limit reached). Never throws.
   */
  reserveNote(wallet: string, holder: string, amount: number): TokenNote | null {
    if (!this.live || !(amount > 0)) return null;
    try {
      const slots = this.satchelSlots(wallet);
      if (slots <= 0) return null;
      this.sweepNotes(); // (what expired no longer holds the pool)
      const id = randomUUID();
      const now = this.now();
      const r = this.repo.reserveNote({ id, wallet, holder, amount, slots, since: this.dayStart(), pool: this.cfg.dailyPool, walletCap: this.cfg.walletDailyReward, ttlMs: NOTE_TTL_MS, now });
      if (r === 'pool' && !this.warnedDry) {
        console.warn('[solrift] token: the daily reward pool is dry, notes stop until tomorrow (UTC)');
        this.warnedDry = true;
      }
      return r === 'ok' ? this.repo.getNote(id) : null;
    } catch (err) {
      console.error('[solrift] token: reserving a note failed', err);
      return null;
    }
  }

  // ---- the note cap ------------------------------------------------------------------------------------------------

  private capBounds(): { min: number; max: number } {
    const min = this.cfg.noteCapMin ?? DEFAULT_NOTE_CAP_MIN;
    const max = this.cfg.noteCapMax ?? DEFAULT_NOTE_CAP_MAX;
    return { min, max: Math.max(min, max) };
  }

  /**
   * The most a Token Note can be built from, in tokens (see `noteDrops.ts`): the last cap worked out from the price, else the one in the
   * settings. Always between the floor and the ceiling, whatever was stored.
   */
  noteCap(): number {
    const { min, max } = this.capBounds();
    const stored = Number(this.repo.setting('note-cap'));
    const base = Number.isFinite(stored) && stored > 0 ? stored : (this.cfg.noteCap ?? DEFAULT_NOTE_CAP);
    return Math.min(max, Math.max(min, base));
  }

  /** Record what one token is worth in dollars right now (from whatever feed the server uses). Ignores a price that is not a positive number. */
  recordPrice(usd: number): void {
    if (!(usd > 0) || !Number.isFinite(usd)) return;
    try {
      this.repo.addPrice(this.now(), usd);
    } catch (err) {
      console.error('[solrift] token: recording a price failed', err);
    }
  }

  /**
   * Work the cap out again: `noteUsd` dollars divided by the time-weighted average price of the last day, kept between the floor and the
   * ceiling. With no prices, or none newer than six hours, the cap stays as it was and an alert is logged: a feed that failed must never
   * make the notes worth a hundred times more (or nothing). Returns the new cap, or null when it was left alone.
   */
  refreshNoteCap(): number | null {
    try {
      const now = this.now();
      const samples = this.repo.pricesSince(now - PRICE_WINDOW_MS);
      const latest = samples[samples.length - 1];
      if (!latest || now - latest.at > PRICE_STALE_MS) {
        console.warn(`[solrift] token: ALERT the price feed has gone quiet, the note cap stays at ${this.noteCap()} tokens`);
        return null;
      }
      let sum = 0;
      let span = 0;
      for (let i = 0; i < samples.length; i++) {
        const dt = Math.max(0, (i + 1 < samples.length ? samples[i + 1].at : now) - samples[i].at);
        sum += samples[i].usd * dt;
        span += dt;
      }
      const avg = span > 0 ? sum / span : samples.reduce((s, p) => s + p.usd, 0) / samples.length;
      const { min, max } = this.capBounds();
      const wanted = (this.cfg.noteUsd ?? DEFAULT_NOTE_USD) / avg;
      const cap = Math.min(max, Math.max(min, Math.round(wanted * 1e6) / 1e6));
      if (cap !== wanted) console.warn(`[solrift] token: ALERT the note cap wanted ${wanted} tokens at $${avg} each and was held to ${cap} (limits ${min} to ${max})`);
      this.repo.setSetting('note-cap', String(cap));
      this.repo.setSetting('note-cap-at', String(now));
      return cap;
    } catch (err) {
      console.error('[solrift] token: working out the note cap failed', err);
      return null;
    }
  }

  /** What a kill drops: roll the creature's note against the cap and, if there is one, reserve it in the hero's satchel. Null when nothing dropped or it could not be carried. Never throws. */
  dropNote(wallet: string, holder: string, tier: NoteTier, rand: () => number = secureRandom): TokenNote | null {
    if (!this.live) return null;
    try {
      if (this.satchelSlots(wallet) <= 0) return null; // (no satchel: nothing is rolled, so nothing is set aside)
      const amount = rollNote(tier, this.noteCap(), rand);
      return amount === null ? null : this.reserveNote(wallet, holder, amount);
    } catch (err) {
      console.error('[solrift] token: dropping a note failed', err);
      return null;
    }
  }

  /** The Token Notes a hero carries, oldest first. */
  notes(holder: string): TokenNote[] {
    return this.live ? this.repo.notesOf(holder) : [];
  }

  /** What a hero's satchel shows its player: the slots, and each note with the seconds before it can be banked and before it is worth nothing. */
  satchelView(wallet: string, holder: string): { slots: number; size: number; spare: number; notes: SatchelNote[] } {
    if (!this.live) return { slots: 0, size: 0, spare: 0, notes: [] };
    const now = this.now();
    const secs = (t: number): number => Math.max(0, Math.ceil((t - now) / 1000));
    const open = this.openSatchel(wallet);
    let spare = 0;
    try {
      spare = this.repo.spareSatchels(wallet, SATCHEL_SLOTS.length).reduce((a, b) => a + b, 0);
    } catch (err) {
      console.error('[solrift] token: counting satchels failed', err);
    }
    return {
      slots: open ? open.left : 0,
      size: open ? SATCHEL_SLOTS[open.tier - 1] : 0,
      spare,
      notes: this.repo.notesOf(holder).map((n) => ({ id: n.id, amount: n.amount, lockLeft: secs(n.lockUntil), expireLeft: secs(n.expiresAt) })),
    };
  }

  /** Bank a note: its tokens become part of the wallet's balance (see `TokenRepo.bankNote`). Never throws. */
  bankNote(wallet: string, accountId: string | null, holder: string, id: string): BankResult {
    if (!this.live) return { ok: false, why: 'gone' };
    try {
      return this.repo.bankNote({ id, holder, wallet, accountId, since: this.dayStart(), walletCap: this.cfg.walletDailyReward, now: this.now() });
    } catch (err) {
      console.error('[solrift] token: banking a note failed', err);
      return { ok: false, why: 'gone' };
    }
  }

  /**
   * Bank every note a hero carries that can be banked now: each is its own transaction (see `TokenRepo.bankNote`), so one that cannot be
   * (still locked, or past the wallet's daily cap) is left in the satchel and the rest go through. Returns what was banked and what was left.
   * Never throws.
   */
  bankAll(wallet: string, accountId: string | null, holder: string): { amount: number; count: number; locked: number; capped: number; wear: { left: number; broke: boolean } | null } {
    const out: { amount: number; count: number; locked: number; capped: number; wear: { left: number; broke: boolean } | null } = { amount: 0, count: 0, locked: 0, capped: 0, wear: null };
    for (const n of this.notes(holder)) {
      const r = this.bankNote(wallet, accountId, holder, n.id);
      if (r.ok) {
        out.amount += r.amount;
        out.count++;
      } else if (r.why === 'locked') out.locked++;
      else if (r.why === 'cap') out.capped++;
    }
    out.amount = Math.round(out.amount * 1e6) / 1e6;
    // Each note banked uses one slot of the satchel up for good (a visit that banked nothing costs nothing); the last slot uses it up.
    if (out.count > 0) {
      try {
        out.wear = this.repo.wearSatchel(wallet, out.count);
      } catch (err) {
        console.error('[solrift] token: wearing a satchel failed', err);
      }
    }
    return out;
  }

  /**
   * A hero was killed by a creature: some of its notes (see `rollDeathDrop`, chosen at random) leave the satchel and lie on the ground. Each moves in one
   * statement from the hero to a holder of its own (`ground:<id>`), so it is held by exactly one thing at every moment and cannot also be banked.
   * Returns the notes that fell. Never throws.
   */
  dropOnDeath(wallet: string, holder: string, rand: () => number = secureRandom): { id: string; amount: number }[] {
    if (!this.live) return [];
    try {
      const mine = [...this.repo.notesOf(holder)];
      const k = rollDeathDrop(mine.length, rand);
      for (let i = mine.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [mine[i], mine[j]] = [mine[j], mine[i]];
      }
      const fell: { id: string; amount: number }[] = [];
      for (const n of mine.slice(0, k)) {
        if (this.repo.moveNote({ id: n.id, from: holder, to: { wallet, holder: groundHolder(n.id) }, lockUntil: 0, now: this.now(), kind: 'drop' })) fell.push({ id: n.id, amount: n.amount });
      }
      return fell;
    } catch (err) {
      console.error('[solrift] token: dropping notes on a death failed', err);
      return [];
    }
  }

  /**
   * A hero takes a note from the ground into its satchel. The satchel must have room. A note from another wallet's death is locked for a day
   * (it cannot be banked before) and counts against the taker's daily limit of looted notes (one note cap's worth a day), so a thief cannot
   * simply bank the loot. The rules of *who* may take it (the owner's window, party, guild, address) are the room's. Never throws.
   */
  pickUpNote(e: { id: string; wallet: string; holder: string }): { ok: true; amount: number; locked: boolean } | { ok: false; why: 'gone' | 'full' | 'cap' } {
    if (!this.live) return { ok: false, why: 'gone' };
    try {
      const note = this.repo.getNote(e.id);
      if (!note || note.state !== 'open' || note.holder !== groundHolder(e.id)) return { ok: false, why: 'gone' };
      const slots = this.satchelSlots(e.wallet);
      if (slots <= 0 || this.repo.notesOf(e.holder).length >= slots) return { ok: false, why: 'full' };
      const foreign = note.wallet !== e.wallet;
      const now = this.now();
      if (foreign && this.repo.lootedSince(e.wallet, this.dayStart()) + note.amount > this.noteCap()) return { ok: false, why: 'cap' };
      const moved = this.repo.moveNote({ id: e.id, from: groundHolder(e.id), to: { wallet: e.wallet, holder: e.holder }, lockUntil: foreign ? now + LOOT_LOCK_HOURS * 3_600_000 : 0, now, kind: 'pickup', looted: foreign });
      return moved ? { ok: true, amount: note.amount, locked: foreign } : { ok: false, why: 'gone' };
    } catch (err) {
      console.error('[solrift] token: picking up a note failed', err);
      return { ok: false, why: 'gone' };
    }
  }

  /** A note nobody took has lain too long: destroy it and give its tokens back to the pool. Returns whether it was still there. */
  destroyNote(id: string): boolean {
    return this.releaseNote(id, 'destroyed');
  }

  /** A note was destroyed (or lost to nobody): its tokens go back to the pool. Returns whether it was open. Never throws. */
  releaseNote(id: string, reason: string): boolean {
    try {
      return this.repo.voidNote(id, reason, this.now());
    } catch (err) {
      console.error('[solrift] token: releasing a note failed', err);
      return false;
    }
  }

  /** Give back to the pool the notes that have expired. Returns how many. Never throws. */
  sweepNotes(): number {
    try {
      return this.repo.releaseExpired(this.now());
    } catch (err) {
      console.error('[solrift] token: sweeping notes failed', err);
      return 0;
    }
  }

  /**
   * A dungeon was cleared by a player who fought in it: pay the next amount on the wallet's clear schedule for today (see
   * `TokenConfig.clearRewards`). Each paid clear is its own ledger row (`clear:<UTC day>:<n>`), and the ledger's one-row-per-ref rule
   * is what stops two clears landing in the same tick from both taking slot `n`: the loser moves on to the next slot. Inside the same
   * pool and caps as achievements. Returns the whole tokens credited (0: no token, schedule used up, or a limit reached). Never throws.
   */
  rewardClear(wallet: string, accountId: string | null): number {
    if (!this.live || this.cfg.clearRewards.length === 0) return 0;
    try {
      const prefix = `clear:${new Date(this.dayStart()).toISOString().slice(0, 10)}:`;
      for (let n = this.repo.countRewards(wallet, prefix); n < this.cfg.clearRewards.length; n++) {
        const amount = this.cfg.clearRewards[n];
        if (!this.roomFor(wallet, amount)) return 0;
        if (this.repo.insertReward({ wallet, accountId, ref: `${prefix}${n}`, amount, now: this.now() })) return amount;
      }
      return 0;
    } catch (err) {
      console.error('[solrift] token: crediting a clear failed', err);
      return 0;
    }
  }

  balance(wallet: string): number {
    return this.repo.balance(wallet);
  }

  // ---- what the page and the player see ------------------------------------------------------------------------

  private async mint(): Promise<{ decimals: number; supply: bigint } | null> {
    if (!this.chain) return null;
    const t = this.now();
    if (this.mintCache && t - this.mintCache.at < 5 * 60_000) return this.mintCache;
    try {
      const m = await this.chain.mintInfo();
      this.mintCache = { at: t, ...m };
      return this.mintCache;
    } catch (err) {
      console.warn('[solrift] token: cannot read the mint', err instanceof Error ? err.message : err);
      return this.mintCache; // stale is better than nothing
    }
  }

  async info(): Promise<TokenInfoView> {
    const tiers = Object.fromEntries(ACH_TIER_ORDER.map((t) => [t, ACH_TIERS[t].reward])) as Record<AchTier, number>;
    const { mint, cluster } = this.cfg;
    const m = this.live ? await this.mint() : null;
    const suffix = cluster && cluster !== 'mainnet-beta' ? `?cluster=${cluster}` : '';
    return {
      live: this.live,
      mint,
      cluster,
      decimals: m?.decimals ?? null,
      supply: m ? formatUnits(m.supply, m.decimals) : null,
      withdrawals: this.canWithdraw,
      tiers,
      limits: { dailyPool: this.cfg.dailyPool, walletDailyReward: this.cfg.walletDailyReward, minWithdraw: this.cfg.minWithdraw, walletDailyWithdraw: this.cfg.walletDailyWithdraw, clearRewards: [...this.cfg.clearRewards], slotPrices: [...this.cfg.slotPrices], stashPrices: [...this.stashPriceList()], bountyRewards: [...this.cfg.bountyRewards], outfitPrices: [...this.cfg.outfitPrices], keyPrice: this.cfg.keyPrice, kitPrice: this.cfg.kitPrice ?? 0, potionPrices: Object.fromEntries(Object.entries(this.cfg.potionPrices ?? {}).map(([k, v]) => [k, [...v] as [number, number]])), mountPrices: { ...(this.cfg.mountPrices ?? {}) } },
      pool: { paidToday: this.repo.sumSince('reward', this.dayStart()), paidTotal: this.repo.total('reward'), withdrawnTotal: this.repo.total('withdraw'), spentTotal: this.repo.total('spend') + this.repo.total('fee') },
      explorer: mint ? { token: `https://solscan.io/token/${mint}${suffix}`, tx: 'https://solscan.io/tx/', suffix } : null,
    };
  }

  /** The economy as the ledger shows it (see `EconomyView`). */
  economy(days = 14): EconomyView {
    const today = this.dayStart();
    const n = Math.max(1, Math.min(60, Math.floor(days)));
    const first = today - (n - 1) * DAY_MS;
    const rows = this.repo.daily(0);
    const series = new Map<number, EconomyDay>();
    for (let i = 0; i < n; i++) {
      const t = first + i * DAY_MS;
      series.set(t / DAY_MS, { day: new Date(t).toISOString().slice(0, 10), earned: 0, spent: 0, withdrawn: 0, sales: 0, salesVolume: 0, earners: 0 });
    }
    let achievements = 0;
    let clears = 0;
    let bounties = 0;
    let fees = 0;
    let withdrawn = 0;
    let salesCount = 0;
    let salesVolume = 0;
    const items = new Map<string, number>();
    for (const r of rows) {
      const d = series.get(r.day);
      if (r.kind === 'reward') {
        if (r.sub === 'clear') clears += r.sum;
        else if (r.sub === 'bounty') bounties += r.sum;
        else achievements += r.sum;
        if (d) d.earned += r.sum;
      } else if (r.kind === 'spend') {
        items.set(r.sub, (items.get(r.sub) ?? 0) + r.sum);
        if (d) d.spent += r.sum;
      } else if (r.kind === 'fee') {
        fees += r.sum;
        salesVolume += r.sum;
        if (d) {
          d.spent += r.sum;
          d.salesVolume += r.sum;
        }
      } else if (r.kind === 'withdraw') {
        withdrawn += r.sum;
        if (d) d.withdrawn += r.sum;
      } else if (r.kind === 'trade' && r.sub === 'sale') {
        salesCount += r.n;
        salesVolume += r.sum;
        if (d) {
          d.sales += r.n;
          d.salesVolume += r.sum;
        }
      }
    }
    for (const [day, count] of this.repo.earnersByDay(first)) {
      const d = series.get(day);
      if (d) d.earners = count;
    }
    const earned = achievements + clears + bounties;
    const spentItems = [...items].map(([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount);
    const spent = spentItems.reduce((s, i) => s + i.amount, 0) + fees;
    return {
      days: [...series.values()],
      totals: { earned: { achievements, clears, bounties, total: earned }, spent: { items: spentItems, fees, total: spent }, withdrawn, sales: { count: salesCount, volume: salesVolume } },
      held: this.repo.held(),
      earners7d: this.repo.earners(today - 6 * DAY_MS),
      returnedPct: earned > 0 ? Math.round((spent / earned) * 100) : null,
      dailyPool: this.cfg.dailyPool,
      paidToday: this.repo.sumSince('reward', today),
    };
  }

  me(wallet: string, accountId: string | null = null): TokenMeView {
    const pending = this.repo.pendingFor(wallet);
    const used = this.repo.sumSince('withdraw', this.dayStart(), wallet);
    return {
      balance: this.repo.balance(wallet),
      pending: pending ? { amount: -pending.amount, signature: pending.signature } : null,
      withdrawableToday: Math.max(0, this.cfg.walletDailyWithdraw - used),
      history: this.repo.history(wallet, 25).map(viewOf),
      shop: this.shop(wallet, accountId),
      outfits: this.outfits(wallet, accountId),
      stashFree: this.stashFree(wallet),
      bagFree: this.bagFree(accountId),
    };
  }

  // ---- the Auction House ----------------------------------------------------------------------------------------

  /**
   * Write the Auction House's $SOLRIFT movements to the ledger, and (by `save`) the house itself, in one transaction: a bid is never
   * paid without being recorded, nor recorded without being paid. `scope` names the house (its moves are numbered inside it), and a move
   * already written is ignored, so sending the same moves again after a restart is safe. Throws when nothing could be written.
   */
  commitTrades(scope: string, moves: readonly TradeMove[], save: () => void): void {
    this.repo.atomic(() => {
      const t = this.now();
      for (const m of moves) this.repo.insertTrade({ wallet: m.wallet, ref: `${scope}:${m.id}`, kind: m.kind, amount: m.amount, note: m.note, now: t });
      save();
    });
  }

  // ---- spending -----------------------------------------------------------------------------------------------

  /** What the wallet can buy, and at what price. Empty until the token is live. */
  shop(wallet: string, accountId: string | null = null): ShopItemView[] {
    if (!this.live) return [];
    const items: ShopItemView[] = [];
    if (this.cfg.slotPrices.length > 0) {
      const owned = this.repo.perkCount(wallet, PERK_HERO_SLOT);
      const max = this.cfg.slotPrices.length;
      items.push({ sku: PERK_HERO_SLOT, name: 'Hero slot', blurb: 'One more character on your wallet.', owned, max, consumable: false, price: owned < max ? this.cfg.slotPrices[owned] : null });
    }
    const tabs = this.stashPriceList();
    if (tabs.length > 0) {
      const owned = this.repo.perkCount(wallet, PERK_STASH_TAB);
      items.push({ sku: PERK_STASH_TAB, name: 'Stash tab', blurb: `${STASH_TAB_SLOTS} more slots in your shared Stash, for every hero of your wallet.`, owned, max: tabs.length, consumable: false, price: owned < tabs.length ? tabs[owned] : null });
    }
    const satchels = (this.cfg.satchelPrices ?? []).slice(0, SATCHEL_SLOTS.length);
    satchels.forEach((price, i) => {
      if (!(price > 0)) return;
      const owned = this.repo.perkCount(wallet, satchelPerk(i + 1));
      items.push({ sku: satchelPerk(i + 1), name: SATCHEL_NAMES[i], blurb: `Has ${SATCHEL_SLOTS[i]} slots for Token Notes (the tokens monsters drop). Every note you bank from the Satchel window uses one slot up, and when none is left the satchel is used up. Notes in it are lost with some chance when you die, until you bank them. Bound to your wallet.`, owned, max: SATCHEL_STOCK_MAX, consumable: true, price: owned < SATCHEL_STOCK_MAX ? price : null });
    });
    if (this.cfg.keyPrice > 0) {
      const owned = this.repo.perkCount(wallet, PERK_HOLLOW_KEY);
      items.push({ sku: PERK_HOLLOW_KEY, name: 'Hollow Key', blurb: 'Opens the Hollow Deep for you and your party, in place of a Hollow Sigil. Used up on entering.', owned, max: KEY_MAX, consumable: true, price: owned < KEY_MAX ? this.cfg.keyPrice : null });
    }
    if ((this.cfg.kitPrice ?? 0) > 0) {
      // Not limited: it is an item, put in the bags (`owned` is how many the hero carries now).
      const owned = this.holds(wallet, accountId, I.REPAIR_KIT);
      items.push({ sku: SKU_REPAIR_KIT, name: 'Repair Kit', blurb: 'Right-click it, then click one piece of gear that wears out (armor, shield, tool or weapon) and it is made whole again. One kit repairs one item. Used up.', owned, max: 0, consumable: true, price: this.cfg.kitPrice ?? null });
    }
    for (const p of POTIONS) {
      const price = potionPriceOf(this.cfg.potionPrices, p);
      if (price <= 0) continue;
      items.push({ sku: potionSku(p), name: potionName(p), blurb: `${describePotion(p).does} Used up.`, owned: this.holds(wallet, accountId, p.item), max: 0, consumable: true, price });
    }
    for (const m of shopMounts()) {
      const price = this.cfg.mountPrices?.[m.id] ?? 0;
      if (price <= 0) continue;
      items.push({ sku: mountSku(m), name: m.horn, blurb: `${m.blurb} ${mountSpeedText(m)}; needs level ${m.level}.`, owned: this.holds(wallet, accountId, mountItemId(m.id)), max: 0, consumable: false, price });
    }
    return items;
  }

  /** What an outfit of a tier costs (null: none for sale). */
  private outfitPrice(tier: string): number | null {
    const i = OUTFIT_TIERS.findIndex((t) => t === tier);
    return this.live && i >= 0 ? (this.cfg.outfitPrices[i] ?? null) : null;
  }

  /** Free slots in the wallet's Stash (null: it cannot be read). */
  private stashFree(wallet: string): number | null {
    try {
      return this.stash ? this.stash.free(wallet) : null;
    } catch (err) {
      console.error('[solrift] token: reading the stash failed', err);
      return null;
    }
  }

  /** Free slots in the bags of the hero in the game (null: it is not in the game, or there is no game to ask). */
  private bagFree(accountId: string | null): number | null {
    try {
      return this.bags && accountId ? this.bags.free(accountId) : null;
    } catch (err) {
      console.error('[solrift] token: reading the bags failed', err);
      return null;
    }
  }

  /** How many of an item the buyer has: in the bags of the hero in the game, or (with no game) in the wallet's Stash. */
  private holds(wallet: string, accountId: string | null, itemId: number): number {
    try {
      if (this.bags) return accountId ? this.bags.count(accountId, itemId) : 0;
      return this.stash?.count(wallet, itemId) ?? 0;
    } catch {
      return 0; // (bags that cannot be read show none)
    }
  }

  /** The outfits for sale, with how many of each the buyer has. */
  outfits(wallet: string, accountId: string | null = null): OutfitView[] {
    if (!this.live) return [];
    const out: OutfitView[] = [];
    for (const o of OUTFITS) {
      const price = this.outfitPrice(o.tier);
      if (price === null) continue;
      const have = this.holds(wallet, accountId, outfitSetItemId(o.id));
      out.push({ id: o.id, cls: o.cls, name: o.name, blurb: o.blurb, tier: o.tier, shirt: o.shirt, pants: o.pants, trim: o.trim, glow: o.glow, price, have });
    }
    return out;
  }

  /**
   * Is there room for one of an item where a purchase puts it? Throws (nothing is spent) when there is not. With a game running the item goes
   * straight into the bags of the hero that buys it, so that hero has to be in the game and to have room; without one (a plain service) it goes to
   * the wallet's Stash.
   */
  private makeRoom(wallet: string, accountId: string | null, itemId: number, name: string): void {
    const bags = this.bags;
    if (bags) {
      const fits = accountId ? bags.fits(accountId, itemId) : null;
      if (fits === null) throw new TokenError(409, `Enter the game with your hero to buy ${name}: it goes straight into your inventory.`);
      if (!fits) throw new TokenError(409, `There is not enough space in your inventory for ${name}. Make room, then buy it.`);
      return;
    }
    const stash = this.stash;
    if (!stash) throw new TokenError(503, 'Your Stash cannot be reached right now. Try again shortly.');
    const fits = stash.fits ? stash.fits(wallet, itemId) : stash.free(wallet) >= 1;
    if (!fits) throw new TokenError(409, `Your Stash is full: ${name} is put there when you buy it, so make room for one more item first.`);
  }

  /** Put one of an item where a purchase puts it (see `makeRoom`); false when it did not go in. */
  private put(wallet: string, accountId: string | null, itemId: number, name: string): boolean {
    if (this.bags) return accountId ? this.bags.give(accountId, itemId, name) : false;
    return this.stash?.give(wallet, itemId) ?? false;
  }

  /**
   * Buy an ITEM: the tokens are spent and the item is put in the buyer's inventory at once (no reload: the hero in the game receives it as it is
   * paid for). With no room for it nothing is spent. The room is checked before the spend and the item put in right after it, with nothing awaited
   * in between, so the two happen together; if the item was still refused, the price is given back at once.
   */
  private buyItem(wallet: string, accountId: string | null, o: { sku: string; perk: string; item: number; name: string; label: string; price: number }): BuyResult {
    this.makeRoom(wallet, accountId, o.item, o.name);
    const result = this.repo.purchase({ wallet, accountId, perk: o.perk, label: o.label, price: o.price, max: 1_000_000, consumable: true, now: this.now() });
    if (result === 'maxed') throw new TokenError(409, 'You cannot buy any more of that.');
    if (result === 'broke') throw new TokenError(400, `${o.name} costs ${o.price.toLocaleString()} $SOLRIFT. You have ${this.repo.balance(wallet).toLocaleString()}.`);
    if (!this.put(wallet, accountId, o.item, o.name)) {
      // Cannot happen after the check above, but a spend with nothing to show for it must never stand.
      this.repo.insertReward({ wallet, accountId, ref: `refund:${randomUUID()}`, amount: o.price, now: this.now() });
      throw new TokenError(409, 'Your inventory could not take it, and nothing was spent.');
    }
    return { sku: o.sku, name: o.label, price: o.price };
  }

  /** Buy an outfit (an item: a glowing set, worn from the outfit slot). */
  private buyOutfit(wallet: string, accountId: string | null, id: string): BuyResult {
    const def = OUTFITS.find((o) => o.id === id);
    const price = def ? this.outfitPrice(def.tier) : null;
    if (!def || price === null) throw new TokenError(404, 'That is not for sale.');
    return this.buyItem(wallet, accountId, { sku: SKU_OUTFIT + def.id, perk: PERK_OUTFIT_PREFIX + def.id, item: outfitSetItemId(def.id), name: def.name, label: `Outfit: ${def.name}`, price });
  }

  /** Buy a potion (an item, drunk from the bags; it stacks like a kit). */
  private buyPotion(wallet: string, accountId: string | null, sku: string): BuyResult {
    const p = POTIONS.find((x) => potionSku(x) === sku);
    const price = p ? potionPriceOf(this.cfg.potionPrices, p) : 0;
    if (!p || price <= 0) throw new TokenError(404, 'That is not for sale.');
    return this.buyItem(wallet, accountId, { sku, perk: sku, item: p.item, name: potionName(p), label: potionName(p), price });
  }

  /** Buy a mount (its horn: an item, right-clicked into the mount slot). The shop sells one of each kind of horn as often as it is asked for. */
  private buyMount(wallet: string, accountId: string | null, sku: string): BuyResult {
    const m = shopMounts().find((x) => mountSku(x) === sku);
    const price = m ? (this.cfg.mountPrices?.[m.id] ?? 0) : 0;
    if (!m || price <= 0) throw new TokenError(404, 'That is not for sale.');
    return this.buyItem(wallet, accountId, { sku, perk: sku, item: mountItemId(m.id), name: m.horn, label: m.horn, price });
  }

  /** Buy a Repair Kit (an item; it stacks, so a bag with a kit stack that has room takes another even with no free slot). */
  private buyKit(wallet: string, accountId: string | null): BuyResult {
    const price = this.cfg.kitPrice ?? 0;
    if (price <= 0) throw new TokenError(404, 'That is not for sale.');
    return this.buyItem(wallet, accountId, { sku: SKU_REPAIR_KIT, perk: SKU_REPAIR_KIT, item: I.REPAIR_KIT, name: 'Repair Kit', label: 'Repair Kit', price });
  }
  /** The tab prices that count (no more than the stash has room for). */
  private stashPriceList(): readonly number[] {
    return this.cfg.stashPrices.slice(0, STASH_MAX_TABS);
  }

  /** How many extra stash tabs the wallet has bought. */
  stashTabs(wallet: string): number {
    return this.live ? Math.min(STASH_MAX_TABS, this.repo.perkCount(wallet, PERK_STASH_TAB)) : 0;
  }

  /** How many Hollow Keys the wallet holds. */
  keyCount(wallet: string): number {
    return this.live ? this.repo.perkCount(wallet, PERK_HOLLOW_KEY) : 0;
  }

  /** Use up one of the wallet's Hollow Keys (the party enters the Hollow Deep). Returns how many are left, or -1 when it had none. Never throws. */
  takeKey(wallet: string): number {
    if (!this.live) return -1;
    try {
      return this.repo.takePerk(wallet, PERK_HOLLOW_KEY);
    } catch (err) {
      console.error('[solrift] token: using a key failed', err);
      return -1;
    }
  }

  /**
   * Buy one of something with the wallet's balance. The debit and the thing bought are written together (see `TokenRepo.purchase`),
   * so a purchase is either whole or not there. What is spent is not paid out to anyone and not burned: it simply stays in the
   * treasury, where it backs the balances and funds later rewards. Throws a `TokenError` with the reason when it cannot be done.
   */
  buy(wallet: string, accountId: string | null, sku: unknown): BuyResult {
    if (!this.live) throw new TokenError(503, 'The token is not live yet.');
    if (typeof sku === 'string' && sku.startsWith(SKU_OUTFIT)) return this.buyOutfit(wallet, accountId, sku.slice(SKU_OUTFIT.length));
    if (sku === SKU_REPAIR_KIT) return this.buyKit(wallet, accountId);
    if (typeof sku === 'string' && sku.startsWith(SKU_POTION)) return this.buyPotion(wallet, accountId, sku);
    if (typeof sku === 'string' && sku.startsWith(SKU_MOUNT)) return this.buyMount(wallet, accountId, sku);
    const item = typeof sku === 'string' ? this.shop(wallet).find((i) => i.sku === sku) : undefined;
    if (!item) throw new TokenError(404, 'That is not for sale.');
    const maxed = item.consumable ? `You already hold ${item.max} ${item.name.toLowerCase()}s, the most you can keep. Use one first.` : item.sku === PERK_STASH_TAB ? 'Your stash already has every tab there is.' : 'You have already bought every hero slot there is.';
    if (item.price === null) throw new TokenError(409, maxed);
    const result = this.repo.purchase({ wallet, accountId, perk: item.sku, label: item.name, price: item.price, max: item.max, consumable: item.consumable, now: this.now() });
    if (result === 'maxed') throw new TokenError(409, maxed);
    if (result === 'broke') throw new TokenError(400, `A ${item.name.toLowerCase()} costs ${item.price.toLocaleString()} $SOLRIFT. You have ${this.repo.balance(wallet).toLocaleString()}.`);
    return { sku: item.sku, name: item.name, price: item.price };
  }

  // ---- withdrawals --------------------------------------------------------------------------------------------

  /**
   * Send `amount` whole tokens from the treasury to the signed-in wallet. The balance is debited first (as a pending row), the
   * signed transaction's signature is written down before it is broadcast, and the row is only ever released again when the
   * transaction is known not to have landed, so a crash or a lost answer can neither lose a player's tokens nor pay them twice.
   */
  async withdraw(wallet: string, accountId: string | null, amount: unknown): Promise<WithdrawResult> {
    if (!this.live) throw new TokenError(503, 'The token is not live yet.');
    const chain = this.chain;
    if (!chain || !chain.canSend) throw new TokenError(503, 'Withdrawals are not open yet.');
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1) throw new TokenError(400, 'Enter a whole number of tokens.');
    if (amount < this.cfg.minWithdraw) throw new TokenError(400, `The least you can withdraw is ${this.cfg.minWithdraw} $SOLRIFT.`);

    const m = await this.mint(); // before the checks: nothing may be awaited between them and the debit
    if (!m) throw new TokenError(503, 'The token cannot be reached right now. Try again shortly.');

    if (this.repo.pendingFor(wallet)) throw new TokenError(409, 'You already have a withdrawal on its way. Wait for it to finish.');
    if (amount > this.repo.balance(wallet)) throw new TokenError(400, 'You do not have that many $SOLRIFT.');
    if (this.repo.sumSince('withdraw', this.dayStart(), wallet) + amount > this.cfg.walletDailyWithdraw) throw new TokenError(429, `The most one wallet can withdraw in a day is ${this.cfg.walletDailyWithdraw} $SOLRIFT.`);
    const baseUnits = BigInt(amount) * 10n ** BigInt(m.decimals);
    const id = this.repo.insertWithdraw({ wallet, accountId, ref: randomUUID(), amount, now: this.now() });
    this.inFlight.add(id);
    try {
      let prepared;
      try {
        prepared = await chain.prepareTransfer(wallet, baseUnits);
      } catch (err) {
        // Nothing was signed or sent, so the debit is simply undone.
        this.repo.updateWithdraw(id, { status: 'failed', note: err instanceof Error ? err.message : 'prepare failed' }, this.now());
        throw err instanceof TokenError ? err : new TokenError(503, 'The transfer could not be set up. Nothing was taken from your balance.');
      }
      this.repo.updateWithdraw(id, { signature: prepared.signature, lastValid: prepared.lastValidBlockHeight }, this.now());
      try {
        await prepared.send();
      } catch (err) {
        const state = await chain.signatureStatus(prepared.signature).catch(() => 'unknown' as const);
        if (state === 'confirmed') {
          this.repo.updateWithdraw(id, { status: 'done' }, this.now());
          return { status: 'done', amount, signature: prepared.signature };
        }
        if (state === 'failed') {
          this.repo.updateWithdraw(id, { status: 'failed', note: 'failed on chain' }, this.now());
          throw new TokenError(502, 'The transfer failed on the network. Nothing was taken from your balance.');
        }
        console.warn('[solrift] token: a withdrawal is unconfirmed, the reconciler will settle it', prepared.signature, err instanceof Error ? err.message : err);
        return { status: 'pending', amount, signature: prepared.signature };
      }
      this.repo.updateWithdraw(id, { status: 'done' }, this.now());
      return { status: 'done', amount, signature: prepared.signature };
    } finally {
      this.inFlight.delete(id);
    }
  }

  /**
   * Settle withdrawals left pending (a restart, a lost confirmation): confirmed on chain becomes done; one that can no longer
   * land (its block height has passed and it is not there) is released; one never signed is released after a couple of minutes.
   */
  async reconcile(): Promise<void> {
    this.sweepNotes(); // (expired Token Notes give their tokens back to the pool, chain or not)
    this.repo.releaseGround(this.now() - GROUND_LOST_MS, this.now()); // (a note on the ground that the room lost track of, a restart: it is long past its 30 seconds)
    const at = Number(this.repo.setting('note-cap-at') ?? 0);
    if (this.now() - at >= DAY_MS) this.refreshNoteCap(); // (the cap follows the price once a day)
    const chain = this.chain;
    if (!chain) return;
    for (const e of this.repo.listPending()) {
      if (this.inFlight.has(e.id)) continue;
      try {
        await this.settle(chain, e);
      } catch (err) {
        console.warn('[solrift] token: reconcile failed for', e.id, err instanceof Error ? err.message : err);
      }
    }
  }

  private async settle(chain: TokenChain, e: LedgerEntry): Promise<void> {
    if (!e.signature) {
      if (this.now() - e.updatedAt > UNSENT_AFTER_MS) this.repo.updateWithdraw(e.id, { status: 'failed', note: 'never sent' }, this.now());
      return;
    }
    let state = await chain.signatureStatus(e.signature);
    if (state === 'unknown' && e.lastValid !== null && (await chain.blockHeight()) > e.lastValid) {
      state = await chain.signatureStatus(e.signature); // one last look: it may have landed at the very end
      if (state === 'unknown') {
        this.repo.updateWithdraw(e.id, { status: 'failed', note: 'expired' }, this.now());
        return;
      }
    }
    if (state === 'confirmed') this.repo.updateWithdraw(e.id, { status: 'done' }, this.now());
    else if (state === 'failed') this.repo.updateWithdraw(e.id, { status: 'failed', note: 'failed on chain' }, this.now());
  }

  /** Settle what a restart left behind, then keep looking every half minute. */
  start(): void {
    if (this.timer || !this.chain) return;
    void this.reconcile();
    this.timer = setInterval(() => void this.reconcile(), 30_000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

const viewOf = (e: LedgerEntry): LedgerView => ({
  id: e.id,
  kind: e.kind,
  label: e.kind === 'withdraw' ? 'Withdrawal' : e.kind === 'spend' || e.kind === 'trade' || e.kind === 'fee' ? (e.note ?? 'Purchase') : e.ref.startsWith('clear:') ? 'Hollow Deep cleared' : (ACHIEVEMENT_BY_ID.get(e.ref)?.name ?? 'Achievement'),
  amount: e.amount,
  status: e.status,
  signature: e.signature,
  at: e.createdAt,
});

// ---- HTTP ---------------------------------------------------------------------------------------------------

/** Serves `/token/*`: `GET info` (public), `GET me` (signed in), `POST withdraw`, `POST buy`. Returns false for other URLs. */
export function createTokenRouter(auth: AuthService, token: TokenService, opts: { trustProxy: boolean; withdrawsPerMinute?: number }) {
  const hits = new Map<string, { count: number; reset: number }>();
  const limit = opts.withdrawsPerMinute ?? 10;
  const limited = (req: IncomingMessage): boolean => {
    const fwd = opts.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : '';
    const key = fwd || req.socket.remoteAddress || 'unknown';
    const t = Date.now();
    const h = hits.get(key);
    if (!h || h.reset <= t) {
      if (hits.size > 5000) hits.clear();
      hits.set(key, { count: 1, reset: t + 60_000 });
      return false;
    }
    return ++h.count > limit;
  };

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (!url.pathname.startsWith('/token/')) return false;
    const cookie = readCookie(req.headers.cookie, SESSION_COOKIE);
    try {
      if (req.method === 'GET' && url.pathname === '/token/info') {
        json(res, 200, await token.info());
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/token/economy') {
        json(res, 200, token.economy());
        return true;
      }
      if (req.method === 'GET' && url.pathname === '/token/me') {
        const account = auth.resolve(cookie);
        if (!account) throw new AuthError(401, 'sign in first');
        json(res, 200, token.me(account.wallet, account.id));
        return true;
      }
      if (req.method === 'POST' && url.pathname === '/token/withdraw') {
        // Browsers always send Origin on cross-site POSTs; requiring a known one blocks CSRF (as for /auth).
        const origin = req.headers.origin;
        if (!auth.isAllowedOrigin(origin)) throw new AuthError(403, 'origin not allowed');
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new AuthError(415, 'expected application/json');
        const account = auth.resolve(cookie);
        if (!account) throw new AuthError(401, 'sign in first');
        if (limited(req)) throw new AuthError(429, 'too many requests');
        const body = (await readBody(req)) as Record<string, unknown>;
        const result = await token.withdraw(account.wallet, account.id, body?.amount);
        json(res, 200, { ...result, me: token.me(account.wallet, account.id) });
        return true;
      }
      if (req.method === 'POST' && url.pathname === '/token/buy') {
        const origin = req.headers.origin;
        if (!auth.isAllowedOrigin(origin)) throw new AuthError(403, 'origin not allowed');
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new AuthError(415, 'expected application/json');
        const account = auth.resolve(cookie);
        if (!account) throw new AuthError(401, 'sign in first');
        if (limited(req)) throw new AuthError(429, 'too many requests');
        const body = (await readBody(req)) as Record<string, unknown>;
        const bought = token.buy(account.wallet, account.id, body?.sku);
        json(res, 200, { ...bought, me: token.me(account.wallet, account.id), account: auth.view(account) });
        return true;
      }
      throw new AuthError(404, 'not found');
    } catch (err) {
      if (err instanceof AuthError || err instanceof TokenError) json(res, err.status, { error: err.message });
      else {
        console.error('[token] unexpected error', err);
        json(res, 500, { error: 'internal error' });
      }
      return true;
    }
  };
}
