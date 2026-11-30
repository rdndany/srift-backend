import { describe, expect, it } from 'vitest';
import { ADVENTURE_SEED, I, base58Encode, makeGenerator, makeStack, mulberry32, outfitSetItemId, parsePlayerSave, type NetServerMessage } from '@solrift/shared';
import { SqliteRepo } from './db';
import { GameRoom } from './room';
import { MemoryRoomStore } from './roomStore';
import { SKU_REPAIR_KIT, TokenService, type TokenConfig } from './token';
import { MockChain } from './tokenChain';

makeGenerator(ADVENTURE_SEED, 'adventure');

const MINT = base58Encode(new Uint8Array(32).fill(7));
const cfg = (over: Partial<TokenConfig> = {}): TokenConfig => ({ mint: MINT, cluster: 'devnet', rpcUrl: 'http://rpc.invalid', dailyPool: 10_000, walletDailyReward: 10_000, minWithdraw: 10, walletDailyWithdraw: 10_000, clearRewards: [20], slotPrices: [], bountyRewards: [3, 6, 12], keyPrice: 0, stashPrices: [], outfitPrices: [30, 60, 120], kitPrice: 25, ...over });

class Client {
  messages: NetServerMessage[] = [];
  id = 0;
  conn = { send: (m: NetServerMessage) => this.messages.push(m), close: () => {} };
  constructor(readonly room: GameRoom) {}
  join(name: string, account: string, wallet: string): void {
    const id = this.room.join(this.conn, name, account, null, 'mage', wallet);
    if (id === null) throw new Error('join refused');
    this.id = id;
  }
  events() {
    return this.messages.flatMap((m) => (m.t === 'events' ? m.events : []));
  }
}

const ticks = (room: GameRoom, n: number): void => {
  for (let i = 0; i < n; i++) room.tick();
};

/** A room with a hero in it and a token service whose purchases go into that hero's bags (as the server wires them). */
function world(over: Partial<TokenConfig> = {}) {
  const store = new MemoryRoomStore();
  const room = new GameRoom({ seed: 1, kind: 'adventure', naturalSpawning: false, rand: mulberry32(3), store });
  const repo = new SqliteRepo(':memory:');
  const svc = new TokenService(repo.tokens, cfg(over), new MockChain());
  svc.bags = { count: (a, i) => room.bagCount(a, i), free: (a) => room.bagFree(a), fits: (a, i) => room.bagFits(a, i), give: (a, i, n) => room.bagGive(a, i, n) };
  const fund = (wallet: string, n: number) => repo.tokens.insertTrade({ wallet, ref: `gift:${wallet}:${n}`, kind: 'trade', amount: n, note: 'Test funds', now: 1 });
  const hero = new Client(room);
  hero.join('hero', 'char-1', 'W1');
  const p = room.player(hero.id)!;
  p.clearInventory();
  ticks(room, 2);
  return { room, svc, fund, hero, p, store };
}

describe('the shop puts what is bought straight into the inventory', () => {
  it('adds the item to the bags of the hero in the game at once, and tells it', () => {
    const { room, svc, fund, hero, p } = world();
    fund('W1', 100);
    hero.messages.length = 0;
    expect(svc.buy('W1', 'char-1', SKU_REPAIR_KIT)).toMatchObject({ name: 'Repair Kit', price: 25 });
    expect(p.inventory.countOf(I.REPAIR_KIT)).toBe(1); // no reload: it is there as soon as it is paid for
    ticks(room, 2);
    const ev = hero.events();
    expect(ev.some((e) => e.t === 'inv')).toBe(true); // the client is told to redraw its bags
    expect(ev.some((e) => e.t === 'toast' && /Repair Kit was added to your inventory/.test(e.text))).toBe(true);
    expect(svc.balance('W1')).toBe(75);
    expect(svc.me('W1', 'char-1').bagFree).toBe(freeSlots(p));
  });

  it('puts an outfit in the bags too, and counts what the hero carries', () => {
    const { svc, fund, p } = world();
    fund('W1', 100);
    svc.buy('W1', 'char-1', 'outfit:mossback');
    expect(p.inventory.countOf(outfitSetItemId('mossback'))).toBe(1);
    expect(svc.outfits('W1', 'char-1').find((o) => o.id === 'mossback')!.have).toBe(1);
    expect(svc.shop('W1', 'char-1').find((i) => i.sku === SKU_REPAIR_KIT)!.owned).toBe(0);
  });

  it('writes the hero down at once (it is paid for: no autosave to wait for)', () => {
    const { svc, fund, store } = world();
    fund('W1', 100);
    svc.buy('W1', 'char-1', SKU_REPAIR_KIT);
    const saved = parsePlayerSave(store.getJson('player:char-1'));
    expect(JSON.stringify(saved?.inv)).toContain(`[${I.REPAIR_KIT},1,`);
  });

  it('stacks kits onto the stack that is there', () => {
    const { svc, fund, p } = world();
    fund('W1', 100);
    svc.buy('W1', 'char-1', SKU_REPAIR_KIT);
    svc.buy('W1', 'char-1', SKU_REPAIR_KIT);
    expect(p.inventory.countOf(I.REPAIR_KIT)).toBe(2);
    expect(svc.me('W1', 'char-1').bagFree).toBe(freeSlots(p));
  });

  it('refuses when the bags are full, says so, and spends nothing', () => {
    const { svc, fund, p, room } = world();
    fund('W1', 500);
    for (let i = 0; i < p.inventory.size; i++) if (p.inventory.isUsable(i)) p.inventory.set(i, makeStack(I.COAL, 1));
    ticks(room, 1);
    expect(svc.me('W1', 'char-1').bagFree).toBe(0);
    expect(() => svc.buy('W1', 'char-1', 'outfit:mossback')).toThrow(/not enough space in your inventory/i);
    expect(() => svc.buy('W1', 'char-1', SKU_REPAIR_KIT)).toThrow(/not enough space in your inventory/i);
    expect(svc.balance('W1')).toBe(500);
    expect(p.inventory.countOf(outfitSetItemId('mossback'))).toBe(0);
  });

  it('still lets a kit join a stack that has room when no slot is free', () => {
    const { svc, fund, p, room } = world();
    fund('W1', 100);
    for (let i = 0; i < p.inventory.size; i++) if (p.inventory.isUsable(i)) p.inventory.set(i, makeStack(I.COAL, 1));
    p.inventory.set(0, makeStack(I.REPAIR_KIT, 3));
    ticks(room, 1);
    expect(svc.me('W1', 'char-1').bagFree).toBe(0);
    expect(() => svc.buy('W1', 'char-1', SKU_REPAIR_KIT)).not.toThrow();
    expect(p.inventory.countOf(I.REPAIR_KIT)).toBe(4);
    // ...but not an outfit, which needs a slot of its own
    expect(() => svc.buy('W1', 'char-1', 'outfit:mossback')).toThrow(/not enough space/i);
  });

  it('needs the hero to be in the game: the item has nowhere to go otherwise', () => {
    const { svc, fund, room, hero } = world();
    fund('W1', 100);
    expect(() => svc.buy('W1', 'someone-else', SKU_REPAIR_KIT)).toThrow(/Enter the game/);
    expect(() => svc.buy('W1', null, SKU_REPAIR_KIT)).toThrow(/Enter the game/);
    expect(svc.me('W1', 'someone-else').bagFree).toBeNull();
    room.leave(hero.id);
    expect(() => svc.buy('W1', 'char-1', SKU_REPAIR_KIT)).toThrow(/Enter the game/);
    expect(svc.balance('W1')).toBe(100);
  });
});

function freeSlots(p: { inventory: { size: number; get(i: number): unknown; isUsable(i: number): boolean } }): number {
  let n = 0;
  for (let i = 0; i < p.inventory.size; i++) if (!p.inventory.get(i) && p.inventory.isUsable(i)) n++;
  return n;
}
