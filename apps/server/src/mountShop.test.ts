import { describe, expect, it } from 'vitest';
import { MOUNTS, base58Encode, mountItemId } from '@solrift/shared';
import { SqliteRepo } from './db';
import { DEFAULT_MOUNT_PRICES, TokenService, mountSku, tokenConfigFromEnv, type BagPort, type TokenConfig } from './token';
import { MockChain } from './tokenChain';

const MINT = base58Encode(new Uint8Array(32).fill(7));
const cfg = (over: Partial<TokenConfig> = {}): TokenConfig => ({ mint: MINT, cluster: 'devnet', rpcUrl: 'http://rpc.invalid', dailyPool: 10_000, walletDailyReward: 10_000, minWithdraw: 10, walletDailyWithdraw: 10_000, clearRewards: [20], slotPrices: [], bountyRewards: [3, 6, 12], keyPrice: 0, stashPrices: [], outfitPrices: [], kitPrice: 0, potionPrices: {}, mountPrices: DEFAULT_MOUNT_PRICES, ...over });
const fenrir = MOUNTS.filter((m) => m.source === 'shop');
const GOLD = mountSku(MOUNTS.find((m) => m.id === 'fenrir_gold')!);
const PLAIN = mountSku(MOUNTS.find((m) => m.id === 'fenrir')!);

/** A hero's bags: a plain list of item ids with `size` slots (a horn does not stack). */
function bags(size: number) {
  const held: number[] = [];
  const port: BagPort = {
    count: (_a, id) => held.filter((x) => x === id).length,
    free: () => size - held.length,
    fits: (a) => (a === 'acc' ? held.length < size : null),
    give: (a, id) => (a === 'acc' && held.length < size ? (held.push(id), true) : false),
  };
  return { held, port };
}

function world(over: Partial<TokenConfig> = {}, size = 10) {
  const repo = new SqliteRepo(':memory:');
  const svc = new TokenService(repo.tokens, cfg(over), new MockChain());
  const b = bags(size);
  svc.bags = b.port;
  const fund = (wallet: string, n: number) => repo.tokens.insertTrade({ wallet, ref: `gift:${wallet}:${n}`, kind: 'trade', amount: n, note: 'Test funds', now: 1 });
  return { svc, fund, b };
}

describe('the Fenrir in the shop (horns, put in the bags)', () => {
  it('the four Fenrir are for sale, each by its horn, and the plain wolf of the world is not', () => {
    const { svc, fund } = world();
    fund('W1', 1000);
    const shop = svc.shop('W1', 'acc').filter((i) => i.sku.startsWith('mount:'));
    expect(shop.map((i) => i.sku)).toEqual(fenrir.map(mountSku));
    for (const m of fenrir) expect(shop.find((i) => i.sku === mountSku(m))).toMatchObject({ name: m.horn, price: DEFAULT_MOUNT_PRICES[m.id], consumable: false, owned: 0 });
    expect(shop.some((i) => i.sku === 'mount:wolf')).toBe(false);
    expect(() => svc.buy('W1', 'acc', 'mount:wolf')).toThrow(/not for sale/);
  });

  it('the rarer ones cost more', () => {
    for (let i = 1; i < fenrir.length; i++) expect(DEFAULT_MOUNT_PRICES[fenrir[i].id]).toBeGreaterThanOrEqual(DEFAULT_MOUNT_PRICES[fenrir[i - 1].id]);
  });

  it('spend the tokens and put the horn in the bags', () => {
    const { svc, fund, b } = world();
    fund('W1', 1000);
    expect(svc.buy('W1', 'acc', GOLD)).toEqual({ sku: GOLD, name: 'Horn of the Golden Fenrir', price: 400 });
    expect(b.held).toEqual([mountItemId('fenrir_gold')]);
    expect(svc.balance('W1')).toBe(600);
    expect(svc.shop('W1', 'acc').find((i) => i.sku === GOLD)).toMatchObject({ owned: 1 });
  });

  it('are refused when the bags are full: nothing is spent', () => {
    const { svc, fund, b } = world({}, 1);
    b.held.push(1);
    fund('W1', 1000);
    expect(() => svc.buy('W1', 'acc', PLAIN)).toThrow(/not enough space in your inventory/);
    expect(svc.balance('W1')).toBe(1000);
  });

  it('cannot be bought without the funds, without a price, or under a made-up name', () => {
    const { svc, fund } = world();
    fund('W1', 5);
    expect(() => svc.buy('W1', 'acc', GOLD)).toThrow(/costs 400 \$SOLRIFT. You have 5/);
    expect(() => svc.buy('W1', 'acc', 'mount:dragon')).toThrow(/not for sale/);
    expect(() => svc.buy('W1', 'acc', 'mount:')).toThrow(/not for sale/);
    const off = world({ mountPrices: {} });
    off.fund('W1', 1000);
    expect(off.svc.shop('W1', 'acc').some((i) => i.sku.startsWith('mount:'))).toBe(false);
    expect(() => off.svc.buy('W1', 'acc', GOLD)).toThrow(/not for sale/);
    const bare = world({ mountPrices: undefined });
    expect(bare.svc.shop('W1', 'acc').some((i) => i.sku.startsWith('mount:'))).toBe(false);
  });

  it('are priced by TOKEN_MOUNT_PRICES: the defaults, laid over by mount=price, or off', () => {
    expect(tokenConfigFromEnv({}).mountPrices).toEqual(DEFAULT_MOUNT_PRICES);
    expect(tokenConfigFromEnv({ TOKEN_MOUNT_PRICES: 'fenrir_gold=500' }).mountPrices).toEqual({ ...DEFAULT_MOUNT_PRICES, fenrir_gold: 500 });
    expect(tokenConfigFromEnv({ TOKEN_MOUNT_PRICES: 'fenrir=80, fenrir_blue=off' }).mountPrices).toEqual({ fenrir: 80, fenrir_black: 200, fenrir_gold: 400 });
    expect(tokenConfigFromEnv({ TOKEN_MOUNT_PRICES: 'off' }).mountPrices).toEqual({});
    expect(() => tokenConfigFromEnv({ TOKEN_MOUNT_PRICES: 'fenrir=0' })).toThrow(/whole amount/);
    expect(() => tokenConfigFromEnv({ TOKEN_MOUNT_PRICES: 'wolf=5' })).toThrow(/mount=price/);
    expect(() => tokenConfigFromEnv({ TOKEN_MOUNT_PRICES: 'nonsense' })).toThrow(/mount=price/);
  });
});
