import { describe, expect, it } from 'vitest';
import { I, base58Encode } from '@solrift/shared';
import { SqliteRepo } from './db';
import { SKU_REPAIR_KIT, TokenService, tokenConfigFromEnv, type StashPort, type TokenConfig } from './token';
import { MockChain } from './tokenChain';

const MINT = base58Encode(new Uint8Array(32).fill(7));
const cfg = (over: Partial<TokenConfig> = {}): TokenConfig => ({ mint: MINT, cluster: 'devnet', rpcUrl: 'http://rpc.invalid', dailyPool: 10_000, walletDailyReward: 10_000, minWithdraw: 10, walletDailyWithdraw: 10_000, clearRewards: [20], slotPrices: [], bountyRewards: [3, 6, 12], keyPrice: 0, stashPrices: [], outfitPrices: [], kitPrice: 25, ...over });

/** A Stash that is a plain list of item ids with `size` slots; kits stack 16 to a slot, as in the game. */
function fakeStash(size: number, over: Partial<StashPort> = {}) {
  const held: number[] = [];
  const slotsUsed = () => {
    const kits = held.filter((x) => x === I.REPAIR_KIT).length;
    return held.length - kits + Math.ceil(kits / 16);
  };
  const fits = (id: number) => slotsUsed() < size || (id === I.REPAIR_KIT && held.filter((x) => x === id).length % 16 !== 0);
  const port: StashPort = {
    free: () => size - slotsUsed(),
    count: (_w, id) => held.filter((x) => x === id).length,
    give: (_w, id) => (fits(id) ? (held.push(id), true) : false),
    fits: (_w, id) => fits(id),
    ...over,
  };
  return { held, port };
}

function world(over: Partial<TokenConfig> = {}, size = 10) {
  const repo = new SqliteRepo(':memory:');
  const svc = new TokenService(repo.tokens, cfg(over), new MockChain());
  const stash = fakeStash(size);
  svc.stash = stash.port;
  const fund = (wallet: string, n: number) => repo.tokens.insertTrade({ wallet, ref: `gift:${wallet}:${n}`, kind: 'trade', amount: n, note: 'Test funds', now: 1 });
  return { repo, svc, fund, stash };
}

describe('the Repair Kit in the shop (an item, put in the Stash)', () => {
  it('is for sale at its price, spends the tokens and puts a kit in the Stash', () => {
    const { svc, fund, stash } = world();
    fund('W1', 100);
    expect(svc.shop('W1').find((i) => i.sku === SKU_REPAIR_KIT)).toMatchObject({ name: 'Repair Kit', price: 25, owned: 0, consumable: true });
    expect(svc.buy('W1', 'hero-a', SKU_REPAIR_KIT)).toEqual({ sku: SKU_REPAIR_KIT, name: 'Repair Kit', price: 25 });
    expect(svc.balance('W1')).toBe(75);
    expect(stash.held).toEqual([I.REPAIR_KIT]);
    expect(svc.shop('W1').find((i) => i.sku === SKU_REPAIR_KIT)).toMatchObject({ owned: 1, price: 25 });
    expect(svc.economy().totals.spent.items).toEqual([{ label: 'Repair Kit', amount: 25 }]);
  });

  it('may be bought again and again: each is one more kit', () => {
    const { svc, fund, stash } = world();
    fund('W1', 100);
    svc.buy('W1', 'a', SKU_REPAIR_KIT);
    svc.buy('W1', 'a', SKU_REPAIR_KIT);
    svc.buy('W1', 'a', SKU_REPAIR_KIT);
    expect(stash.held).toHaveLength(3);
    expect(svc.balance('W1')).toBe(25);
  });

  it('is bought into a stack that has room even when the Stash has no free slot', () => {
    const { svc, fund, stash } = world({}, 1);
    fund('W1', 100);
    svc.buy('W1', 'a', SKU_REPAIR_KIT);
    expect(svc.me('W1').stashFree).toBe(0);
    expect(() => svc.buy('W1', 'a', SKU_REPAIR_KIT)).not.toThrow();
    expect(stash.held).toHaveLength(2);
  });

  it('cannot be bought when nothing fits in the Stash: nothing is spent', () => {
    const { svc, fund, stash } = world({}, 1);
    stash.held.push(I.AURELION_CODEX);
    fund('W1', 100);
    expect(() => svc.buy('W1', 'a', SKU_REPAIR_KIT)).toThrow(/Stash is full/);
    expect(svc.balance('W1')).toBe(100);
    expect(stash.held).toEqual([I.AURELION_CODEX]);
  });

  it('gives the tokens back if the Stash refuses after the spend', () => {
    const { svc, fund, stash } = world();
    svc.stash = { ...stash.port, give: () => false };
    fund('W1', 100);
    expect(() => svc.buy('W1', 'a', SKU_REPAIR_KIT)).toThrow(/nothing was spent/);
    expect(svc.balance('W1')).toBe(100);
  });

  it('needs a Stash, a price it can pay, and is off at price 0', () => {
    const { svc, fund } = world();
    fund('W1', 10);
    expect(() => svc.buy('W1', 'a', SKU_REPAIR_KIT)).toThrow(/costs 25 \$SOLRIFT. You have 10/);
    svc.stash = null;
    fund('W2', 100);
    expect(() => svc.buy('W2', 'a', SKU_REPAIR_KIT)).toThrow(/Stash cannot be reached/);
    expect(svc.balance('W2')).toBe(100);

    const off = world({ kitPrice: 0 });
    off.fund('W1', 100);
    expect(off.svc.shop('W1').some((i) => i.sku === SKU_REPAIR_KIT)).toBe(false);
    expect(() => off.svc.buy('W1', 'a', SKU_REPAIR_KIT)).toThrow(/not for sale/);
    // (a config that does not name a price, as the older ones do not, sells none)
    const bare = world({ kitPrice: undefined });
    expect(bare.svc.shop('W1').some((i) => i.sku === SKU_REPAIR_KIT)).toBe(false);
  });

  it('is priced by TOKEN_KIT_PRICE (25 by default)', () => {
    expect(tokenConfigFromEnv({}).kitPrice).toBe(25);
    expect(tokenConfigFromEnv({ TOKEN_KIT_PRICE: '40' }).kitPrice).toBe(40);
    expect(tokenConfigFromEnv({ TOKEN_KIT_PRICE: '0' }).kitPrice).toBe(0);
  });
});
