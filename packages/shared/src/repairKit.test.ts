import { describe, expect, it } from 'vitest';
import { B, GameSession, HeadlessWorld, I, TILE_NAMES, WorldGenerator, armorId, getItem, makeStack, mulberry32, tileIndex, tooltipLines, toolId, type SessionEvent } from './index';

const SEED = 1337;
const FLOOR = 100;

function make(mode: 'survival' | 'creative' = 'survival') {
  const generator = new WorldGenerator(SEED);
  const world = new HeadlessWorld(generator);
  for (let x = -4; x <= 20; x++)
    for (let z = -4; z <= 20; z++) {
      for (let y = FLOOR + 1; y < FLOOR + 10; y++) world.setBlock(x, y, z, B.AIR);
      world.setBlock(x, FLOOR, z, B.STONE);
    }
  const s = new GameSession({ seed: SEED, world, generator, naturalSpawning: false, rand: mulberry32(7), mode });
  s.finishLoading();
  s.teleport(8.5, FLOOR + 1, 8.5, 0, 0);
  s.drainEvents();
  return s;
}

const kinds = (events: SessionEvent[]): string[] => events.map((e) => e.t);

describe('the Repair Kit', () => {
  it('is an item with a picture, used from the bags, that nothing in the game makes or drops', () => {
    const def = getItem(I.REPAIR_KIT);
    expect(def.use).toBe('repair_kit');
    expect(def.name).toBe('repair_kit');
    expect(def.maxStack).toBe(16);
    expect(TILE_NAMES[def.tile]).toBe('repair_kit');
    expect(tileIndex('repair_kit')).toBe(def.tile);
    expect(tooltipLines(makeStack(I.REPAIR_KIT)).some((l) => /whole again/.test(l.text))).toBe(true);
  });

  const worn = (s: ReturnType<typeof make>) => {
    const pick = makeStack(toolId('pickaxe', 'iron'));
    pick.damage = 100;
    s.inventory.set(0, pick);
    const bagSword = makeStack(toolId('sword', 'stone'));
    bagSword.damage = 7;
    s.inventory.set(5, bagSword);
    const helm = makeStack(armorId(0, 'iron'));
    helm.damage = 30;
    s.armor.set(0, helm);
    const shield = makeStack(I.SHIELD);
    shield.damage = 200;
    s.offhand.set(0, shield);
  };
  const slotOf = (s: ReturnType<typeof make>, box: unknown, index: number) => s.menu!.slots.findIndex((x) => x.container === box && x.kind === 'normal' && x.index === index);

  it('repairs one piece only: right-click the kit, then click the piece', () => {
    const s = make();
    worn(s);
    s.inventory.set(1, makeStack(I.REPAIR_KIT, 2));

    expect(s.useRepairKit(1)).toBe(true);
    // Nothing is mended by the right-click: the inventory opens and waits for the piece.
    expect(s.repairPicking).toBe(true);
    expect(s.menu).not.toBeNull();
    expect(s.inventory.get(0)!.damage).toBe(100);
    expect(s.inventory.get(1)!.count).toBe(2);
    expect(s.drainEvents()).toContainEqual({ t: 'repairPick', on: true });

    s.apply({ t: 'click', slot: slotOf(s, s.inventory, 5), button: 0 });
    expect(s.inventory.get(5)!.damage).toBe(0);
    // ...and only that one: the rest stays worn, one kit is used up.
    expect(s.inventory.get(0)!.damage).toBe(100);
    expect(s.armor.get(0)!.damage).toBe(30);
    expect(s.offhand.get(0)!.damage).toBe(200);
    expect(s.inventory.get(1)!.count).toBe(1);
    expect(s.repairPicking).toBe(false);
    expect(s.menu!.cursor).toBeNull(); // the click mended it, it did not pick it up
    const events = s.drainEvents();
    expect(events).toContainEqual({ t: 'repaired', n: 1 });
    expect(events).toContainEqual({ t: 'repairPick', on: false });
    expect(kinds(events)).toContain('inv');

    // Done: the next click is an ordinary click again (it picks the pickaxe up, as worn as it was; a second piece needs a second kit).
    s.apply({ t: 'click', slot: slotOf(s, s.inventory, 0), button: 0 });
    expect(s.menu!.cursor!.damage).toBe(100);
  });

  it('tells the menu which pieces can be repaired (to highlight them): only worn gear, in the bags or on the body', () => {
    const s = make();
    worn(s);
    s.inventory.set(1, makeStack(I.REPAIR_KIT));
    s.inventory.set(2, makeStack(toolId('axe', 'iron'))); // whole
    s.inventory.set(4, makeStack(B.STONE, 5));
    s.apply({ t: 'inventory' });
    const fits = (box: unknown, index: number) => s.menu!.repairFits(slotOf(s, box, index));
    expect(fits(s.inventory, 0)).toBe(true);
    expect(fits(s.inventory, 5)).toBe(true);
    expect(fits(s.armor, 0)).toBe(true);
    expect(fits(s.offhand, 0)).toBe(true);
    expect(fits(s.inventory, 1)).toBe(false); // the kit
    expect(fits(s.inventory, 2)).toBe(false); // not worn
    expect(fits(s.inventory, 4)).toBe(false); // nothing to wear out
    expect(fits(s.inventory, 7)).toBe(false); // empty
  });

  it('can mend what is worn on the body and in the off hand, with a click or a shift-click', () => {
    const s = make();
    worn(s);
    s.inventory.set(1, makeStack(I.REPAIR_KIT, 2));
    s.useRepairKit(1);
    s.apply({ t: 'click', slot: slotOf(s, s.armor, 0), button: 1 });
    expect(s.armor.get(0)!.damage).toBe(0);
    s.useRepairKit(1);
    s.apply({ t: 'shift', slot: slotOf(s, s.offhand, 0) });
    expect(s.offhand.get(0)!.damage).toBe(0);
    expect(s.inventory.get(1)).toBeNull();
  });

  it('opens the inventory itself when the kit is used from the hand', () => {
    const s = make();
    worn(s);
    s.inventory.set(3, makeStack(I.REPAIR_KIT));
    expect(s.menu).toBeNull();
    s.selectSlot(3);
    s.apply({ t: 'inventory' });
    s.apply({ t: 'closeMenu' });
    expect(s.menu).toBeNull();
    expect(s.useRepairKit(3)).toBe(true);
    expect(s.menu).not.toBeNull();
    expect(s.repairPicking).toBe(true);
  });

  it('keeps choosing after a piece that cannot be mended, and says why', () => {
    const s = make();
    worn(s);
    s.inventory.set(1, makeStack(I.REPAIR_KIT));
    s.inventory.set(2, makeStack(toolId('axe', 'iron')));
    s.inventory.set(4, makeStack(B.STONE, 5));
    s.useRepairKit(1);
    s.drainEvents();
    s.apply({ t: 'click', slot: slotOf(s, s.inventory, 2), button: 0 });
    expect(s.drainEvents().some((e) => e.t === 'toast' && /not worn/.test(e.text))).toBe(true);
    s.apply({ t: 'click', slot: slotOf(s, s.inventory, 4), button: 0 });
    expect(s.drainEvents().some((e) => e.t === 'toast' && /cannot be repaired/.test(e.text))).toBe(true);
    expect(s.repairPicking).toBe(true);
    expect(s.inventory.get(1)!.count).toBe(1);
  });

  it('is put away by a second right-click on the kit, or by closing the menu, and is not used up', () => {
    const s = make();
    worn(s);
    s.inventory.set(1, makeStack(I.REPAIR_KIT));
    s.useRepairKit(1);
    s.apply({ t: 'click', slot: slotOf(s, s.inventory, 1), button: 1 });
    expect(s.repairPicking).toBe(false);
    expect(s.inventory.get(1)!.count).toBe(1);
    s.useRepairKit(1);
    expect(s.repairPicking).toBe(true);
    s.apply({ t: 'closeMenu' });
    expect(s.repairPicking).toBe(false);
    expect(s.inventory.get(0)!.damage).toBe(100);
    expect(s.inventory.get(1)!.count).toBe(1);
  });

  it('is used up with the last of the stack, and leaves the slot empty', () => {
    const s = make();
    const pick = makeStack(toolId('pickaxe', 'wood'));
    pick.damage = 3;
    s.inventory.set(0, pick);
    s.inventory.set(2, makeStack(I.REPAIR_KIT));
    expect(s.useRepairKit(2)).toBe(true);
    s.apply({ t: 'click', slot: slotOf(s, s.inventory, 0), button: 0 });
    expect(s.inventory.get(0)!.damage).toBe(0);
    expect(s.inventory.get(2)).toBeNull();
  });

  it('is not used when nothing is worn (the menu does not wait)', () => {
    const s = make();
    s.inventory.set(0, makeStack(toolId('pickaxe', 'iron')));
    s.inventory.set(1, makeStack(I.REPAIR_KIT));
    expect(s.useRepairKit(1)).toBe(true);
    expect(s.repairPicking).toBe(false);
    expect(s.inventory.get(1)!.count).toBe(1);
    const events = s.drainEvents();
    expect(kinds(events)).not.toContain('repairPick');
    expect(events.some((e) => e.t === 'toast' && /worn out/.test(e.text))).toBe(true);
  });

  it('is left alone by a slot that holds something else', () => {
    const s = make();
    s.inventory.set(0, makeStack(toolId('pickaxe', 'iron')));
    expect(s.useRepairKit(0)).toBe(false);
    expect(s.useRepairKit(8)).toBe(false);
  });

  it('is kept by a creative hero, who still gets the piece mended', () => {
    const s = make('creative');
    const pick = makeStack(toolId('pickaxe', 'iron'));
    pick.damage = 40;
    s.inventory.set(0, pick);
    s.inventory.set(1, makeStack(I.REPAIR_KIT));
    expect(s.useRepairKit(1)).toBe(true);
    const slot = s.menu!.slots.findIndex((x) => x.container === s.inventory && x.kind === 'normal' && x.index === 0);
    s.apply({ t: 'click', slot, button: 0 });
    expect(s.inventory.get(0)!.damage).toBe(0);
    expect(s.inventory.get(1)!.count).toBe(1);
  });

  it('works by a right-click on it in the bags (the inventory screen)', () => {
    const s = make();
    const pick = makeStack(toolId('pickaxe', 'iron'));
    pick.damage = 10;
    s.inventory.set(0, pick);
    s.inventory.set(1, makeStack(I.REPAIR_KIT, 3));
    s.apply({ t: 'inventory' });
    const menu = s.menu!;
    const slot = slotOf(s, s.inventory, 1);
    expect(slot).toBeGreaterThanOrEqual(0);
    s.apply({ t: 'click', slot, button: 1 });
    expect(s.repairPicking).toBe(true);
    expect(menu.cursor).toBeNull(); // the click used the kit, it did not pick it up
    s.apply({ t: 'click', slot: slotOf(s, s.inventory, 0), button: 0 });
    expect(s.inventory.get(0)!.damage).toBe(0);
    expect(s.inventory.get(1)!.count).toBe(2);
    expect(menu.cursor).toBeNull();
  });
});
