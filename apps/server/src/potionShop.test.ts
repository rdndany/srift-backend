import { describe, expect, it } from 'vitest';
import { I, POTIONS, base58Encode, potionName } from '@solrift/shared';
import { SqliteRepo } from './db';
import { DEFAULT_POTION_PRICES, TokenService, potionPriceOf, potionSku, tokenConfigFromEnv, type BagPort, type TokenConfig } from './token';
import { MockChain } from './tokenChain';

const MINT = base58Encode(new Uint8Array(32).fill(7));
const cfg = (over: Partial<TokenConfig> = {}): TokenConfig => ({ mint: MINT, cluster: 'devnet', rpcUrl: 'http://rpc.invalid', dailyPool: 10_000, walletDailyReward: 10_000, minWithdraw: 10, walletDailyWithdraw: 10_000, clearRewards: [20], slotPrices: [], bountyRewards: [3, 6, 12], keyPrice: 0, stashPrices: [], outfitPrices: [], kitPrice: 0, potionPrices: DEFAULT_POTION_PRICES, ...over });
const potion = (effect: string, size: 'small' | 'large') => POTIONS.find((p) => p.effect === effect && p.size === size)!;
const SMALL = potionSku(potion('speed', 'small'));
const LARGE = potionSku(potion('speed', 'large'));

/** A hero's bags: a plain list of item ids with `size` slots, potions stacking 16 to a slot. */
function bags(size: number) {
  const held: number[] = [];
  const isPotion = (x: number) => POTIONS.some((p) => p.item === x);
  const used = () => {
    const stackable = held.filter(isPotion);
    let slots = held.length - stackable.length;
    for (const k of new Set(stackable)) slots += Math.ceil(stackable.filter((x) => x === k).length / 16);
    return slots;
  };
  const fits = (id: number) => used() < size || (held.filter((x) => x === id).length % 16 !== 0 && held.includes(id));
  const port: BagPort = {
    count: (_a, id) => held.filter((x) => x === id).length,
    free: () => size - used(),
    fits: (a, id) => (a === 'acc' ? fits(id) : null),
    give: (a, id) => (a === 'acc' && fits(id) ? (held.push(id), true) : false),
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

describe('the potions in the shop (items, put in the bags)', () => {
  it('every potion is for sale, small and large, by its own name and at its own price', () => {
    const { svc, fund } = world();
    fund('W1', 100);
    const shop = svc.shop('W1', 'acc');
    expect(shop.filter((i) => i.sku.startsWith('potion:'))).toHaveLength(POTIONS.length);
    for (const p of POTIONS) {
      expect(shop.find((i) => i.sku === potionSku(p))).toMatchObject({ name: potionName(p), price: potionPriceOf(DEFAULT_POTION_PRICES, p), consumable: true, owned: 0 });
    }
    expect(shop.find((i) => i.sku === SMALL)).toMatchObject({ name: 'Small Speed Potion', price: 10 });
    expect(shop.find((i) => i.sku === potionSku(potion('regen', 'large')))?.blurb).toMatch(/health/);
    expect(new Set(shop.map((i) => i.sku)).size).toBe(shop.length);
  });

  it('a large one costs more than the small one of the same kind', () => {
    for (const effect of Object.keys(DEFAULT_POTION_PRICES)) {
      const [small, large] = DEFAULT_POTION_PRICES[effect as keyof typeof DEFAULT_POTION_PRICES]!;
      expect(large).toBeGreaterThan(small);
    }
  });

  it('spend the tokens and put the potion in the bags, as many as are bought', () => {
    const { svc, fund, b } = world();
    fund('W1', 200);
    expect(svc.buy('W1', 'acc', SMALL)).toEqual({ sku: SMALL, name: 'Small Speed Potion', price: 10 });
    svc.buy('W1', 'acc', LARGE);
    svc.buy('W1', 'acc', SMALL);
    svc.buy('W1', 'acc', potionSku(potion('healing', 'small')));
    expect(b.held.sort()).toEqual([I.SPEED_POTION_SMALL, I.SPEED_POTION_SMALL, I.SPEED_POTION_LARGE, potion('healing', 'small').item].sort());
    expect(svc.balance('W1')).toBe(200 - 10 - 25 - 10 - 8);
    expect(svc.shop('W1', 'acc').find((i) => i.sku === SMALL)).toMatchObject({ owned: 2 });
    expect(svc.economy().totals.spent.items).toEqual(expect.arrayContaining([{ label: 'Small Speed Potion', amount: 20 }, { label: 'Large Speed Potion', amount: 25 }, { label: 'Small Healing Potion', amount: 8 }]));
  });

  it('are refused when the bags are full: nothing is spent', () => {
    const { svc, fund, b } = world({}, 1);
    b.held.push(I.AURELION_CODEX);
    fund('W1', 100);
    expect(() => svc.buy('W1', 'acc', SMALL)).toThrow(/not enough space in your inventory/);
    expect(svc.balance('W1')).toBe(100);
  });

  it('cannot be bought without the funds, without a price, or under a made-up name', () => {
    const { svc, fund } = world();
    fund('W1', 5);
    expect(() => svc.buy('W1', 'acc', LARGE)).toThrow(/costs 25 \$SOLRIFT. You have 5/);
    expect(() => svc.buy('W1', 'acc', 'potion:speed-huge')).toThrow(/not for sale/);
    expect(() => svc.buy('W1', 'acc', 'potion:')).toThrow(/not for sale/);
    const off = world({ potionPrices: {} });
    off.fund('W1', 100);
    expect(off.svc.shop('W1', 'acc').some((i) => i.sku.startsWith('potion:'))).toBe(false);
    expect(() => off.svc.buy('W1', 'acc', SMALL)).toThrow(/not for sale/);
    const bare = world({ potionPrices: undefined });
    expect(bare.svc.shop('W1', 'acc').some((i) => i.sku.startsWith('potion:'))).toBe(false);
    // one effect off the shelf leaves the others
    const some = world({ potionPrices: { fire: [12, 30] } });
    expect(some.svc.shop('W1', 'acc').filter((i) => i.sku.startsWith('potion:')).map((i) => i.name)).toEqual(['Small Fire Resistance Potion', 'Large Fire Resistance Potion']);
  });

  it('are priced by TOKEN_POTION_PRICES: the defaults, laid over by effect=small/large, or off', () => {
    expect(tokenConfigFromEnv({}).potionPrices).toEqual(DEFAULT_POTION_PRICES);
    expect(tokenConfigFromEnv({ TOKEN_POTION_PRICES: 'speed=15/40' }).potionPrices).toEqual({ ...DEFAULT_POTION_PRICES, speed: [15, 40] });
    expect(tokenConfigFromEnv({ TOKEN_POTION_PRICES: 'speed=15/40, wisdom=off' }).potionPrices).toEqual((({ wisdom: _w, ...rest }) => ({ ...rest, speed: [15, 40] }))(DEFAULT_POTION_PRICES));
    expect(tokenConfigFromEnv({ TOKEN_POTION_PRICES: 'off' }).potionPrices).toEqual({});
    expect(() => tokenConfigFromEnv({ TOKEN_POTION_PRICES: 'speed=15' })).toThrow(/two whole amounts/);
    expect(() => tokenConfigFromEnv({ TOKEN_POTION_PRICES: 'speed=0/5' })).toThrow(/two whole amounts/);
    expect(() => tokenConfigFromEnv({ TOKEN_POTION_PRICES: 'luck=5/9' })).toThrow(/effect=small\/large/);
    expect(() => tokenConfigFromEnv({ TOKEN_POTION_PRICES: 'nonsense' })).toThrow(/effect=small\/large/);
  });
});
