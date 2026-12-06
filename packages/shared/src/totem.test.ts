import { describe, expect, it } from 'vitest';
import {
  B,
  GameSession,
  HeadlessWorld,
  I,
  LOOT_TABLES,
  RIFT_GRADE_DEFS,
  WorldGenerator,
  armorId,
  makeStack,
  mulberry32,
  rollChest,
  tooltipLines,
  type SessionEvent,
} from './index';

const SEED = 1337;
const FLOOR = 100;

function make(opts: { classId?: 'warrior' | null; hardcore?: boolean } = {}) {
  const generator = new WorldGenerator(SEED);
  const world = new HeadlessWorld(generator);
  for (let x = -4; x <= 20; x++)
    for (let z = -4; z <= 20; z++) {
      for (let y = FLOOR + 1; y < FLOOR + 30; y++) world.setBlock(x, y, z, B.AIR);
      world.setBlock(x, FLOOR, z, B.STONE);
    }
  const s = new GameSession({ seed: SEED, world, generator, naturalSpawning: false, rand: mulberry32(7), mode: 'survival', classId: opts.classId ?? null, hardcore: opts.hardcore });
  s.finishLoading();
  s.teleport(8.5, FLOOR + 1, 8.5, 0, 0);
  s.drainEvents();
  return s;
}

/** A lethal blow, then the step that notices a death. */
function kill(s: GameSession, source: 'mob' | 'void' | 'fall' = 'mob'): SessionEvent[] {
  s.vitals.health = 4;
  s.vitals.damage(50, source);
  s.postRealm(0.05);
  return s.drainEvents();
}

describe('Totem of Undying', () => {
  it('spends the one in the main hand first, and the death does not happen', () => {
    const s = make();
    s.inventory.set(0, makeStack(I.TOTEM, 2));
    s.offhand.set(0, makeStack(I.TOTEM, 1));
    s.armor.set(0, makeStack(armorId(0, 'iron'), 1));
    const events = kill(s);
    expect(s.vitals.dead).toBe(false);
    expect(s.vitals.health).toBe(1);
    expect(s.screen).not.toBe('dead');
    expect(s.inventory.get(0)?.count).toBe(1);
    expect(s.offhand.get(0)?.count).toBe(1);
    expect(s.armor.get(0)?.damage).toBe(0);
    expect(s.potionFx.get('regen')).toMatchObject({ left: 20, power: 1 });
    expect(s.potionFx.get('fire')).toMatchObject({ left: 40, power: 1 });
    expect(s.vitals.untouchable).toBe(2);
    expect(events.some((e) => e.t === 'totem')).toBe(true);
    expect(events.some((e) => e.t === 'died')).toBe(false);
    expect(events.some((e) => e.t === 'toast' && e.text.includes('saves you'))).toBe(true);
  });

  it('the off hand saves when the main hand holds something else', () => {
    const s = make();
    s.inventory.set(0, makeStack(B.DIRT, 1));
    s.offhand.set(0, makeStack(I.TOTEM, 1));
    kill(s);
    expect(s.vitals.health).toBe(1);
    expect(s.vitals.dead).toBe(false);
    expect(s.offhand.get(0)).toBeNull();
    expect(s.inventory.get(0)?.id).toBe(B.DIRT);
  });

  it('one in the bags does nothing', () => {
    const s = make();
    s.inventory.set(8, makeStack(I.TOTEM, 1));
    kill(s);
    expect(s.screen).toBe('dead');
    expect(s.vitals.dead).toBe(true);
    expect(s.inventory.get(8)?.id).toBe(I.TOTEM);
  });

  it('the void does not spend it', () => {
    const s = make();
    s.offhand.set(0, makeStack(I.TOTEM, 1));
    const events = kill(s, 'void');
    expect(s.screen).toBe('dead');
    expect(s.offhand.get(0)?.id).toBe(I.TOTEM);
    expect(events.some((e) => e.t === 'totem')).toBe(false);
    expect(events.some((e) => e.t === 'died')).toBe(true);
  });

  it('a second death, with none left, wears the gear', () => {
    const s = make();
    s.inventory.set(0, makeStack(I.TOTEM, 1));
    s.armor.set(0, makeStack(armorId(0, 'iron'), 1));
    kill(s);
    expect(s.armor.get(0)?.damage).toBe(0);
    s.vitals.untouchable = 0;
    s.vitals.sinceHit = 99;
    kill(s, 'fall');
    expect(s.screen).toBe('dead');
    expect(s.armor.get(0)!.damage).toBeGreaterThan(0);
  });

  it('stops a hardcore death, and the next one ends the run', () => {
    const s = make({ hardcore: true });
    s.offhand.set(0, makeStack(I.TOTEM, 1));
    kill(s);
    expect(s.gameOver).toBe(false);
    expect(s.screen).not.toBe('dead');
    s.vitals.untouchable = 0;
    s.vitals.sinceHit = 99;
    kill(s, 'fall');
    expect(s.gameOver).toBe(true);
    expect(s.screen).toBe('dead');
  });

  it('shields a hero who has a class', () => {
    const s = make({ classId: 'warrior' });
    s.offhand.set(0, makeStack(I.TOTEM, 1));
    kill(s);
    expect(s.cls!.absorbAmount).toBe(8);
    expect(s.potionFx.get('stoneskin')?.left).toBe(5);
  });

  it('the moment after is safe from a blow, and not from the void', () => {
    const s = make();
    s.offhand.set(0, makeStack(I.TOTEM, 1));
    kill(s);
    s.vitals.damage(50, 'fall');
    expect(s.vitals.dead).toBe(false);
    expect(s.vitals.health).toBe(1);
    s.vitals.damage(1000, 'void');
    expect(s.vitals.dead).toBe(true);
  });

  it('can be swapped into the off hand', () => {
    const s = make();
    s.inventory.set(0, makeStack(I.TOTEM, 1));
    s.swapHands();
    expect(s.offhand.get(0)?.id).toBe(I.TOTEM);
    expect(s.inventory.get(0)).toBeNull();
    s.inventory.set(0, makeStack(B.DIRT, 1));
    s.swapHands();
    const text = s.drainEvents().flatMap((e) => (e.t === 'toast' ? [e.text] : []));
    expect(text.some((t) => t.includes('totem'))).toBe(true);
    expect(s.inventory.get(0)?.id).toBe(B.DIRT);
  });

  it('says what it does', () => {
    const text = tooltipLines(makeStack(I.TOTEM, 1)).map((l) => l.text).join(' ');
    expect(text).toContain('saves you from one death');
    expect(text).toContain('sealed rift');
  });

  it('is in the chests a sealed rift leaves, one at a time, and not in the other tables', () => {
    const entry = (name: 'cache' | 'temple' | 'relic') => LOOT_TABLES[name].entries.find((e) => e.item === I.TOTEM);
    expect(entry('cache')).toMatchObject({ weight: 1, min: 1, max: 1 });
    expect(entry('temple')).toMatchObject({ weight: 2, min: 1, max: 1 });
    expect(entry('relic')).toMatchObject({ weight: 4, min: 1, max: 1 });
    expect(entry('cache')!.weight).toBeLessThan(entry('temple')!.weight);
    expect(entry('temple')!.weight).toBeLessThan(entry('relic')!.weight);
    expect(RIFT_GRADE_DEFS.uncommon.chest).toBe('cache');
    expect(RIFT_GRADE_DEFS.rare.chest).toBe('temple');
    expect(RIFT_GRADE_DEFS.epic.chest).toBe('relic');
    for (const name of ['dungeon', 'mineshaft', 'village', 'isle', 'hollow_king'] as const) {
      expect(LOOT_TABLES[name].entries.some((e) => e.item === I.TOTEM), name).toBe(false);
    }
    let found = false;
    for (let i = 0; i < 400 && !found; i++) found = rollChest(LOOT_TABLES.relic, mulberry32(i)).some((st) => st?.id === I.TOTEM);
    expect(found).toBe(true);
  });
});
