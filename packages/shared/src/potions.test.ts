import { describe, expect, it } from 'vitest';
import {
  B,
  GameSession,
  HeadlessWorld,
  I,
  POTIONS,
  POTION_LABEL,
  SEA_LEVEL,
  TILE_NAMES,
  WorldGenerator,
  buildMove,
  describePotion,
  getItem,
  makeGenerator,
  makeStack,
  mulberry32,
  potionName,
  potionOfItem,
  tooltipLines,
  type InputFrame,
  type PotionEffect,
  type SessionEvent,
} from './index';

const SEED = 1337;
const FLOOR = 100;

const idle = (): InputFrame => ({ t: 'frame', dt: 1 / 20, locked: true, yaw: 0, pitch: 0, forward: 0, strafe: 0, jump: false, sprint: false, sneak: false, left: false, right: false });

function make(mode: 'survival' | 'creative' = 'survival', classId: 'warrior' | null = null) {
  const generator = new WorldGenerator(SEED);
  const world = new HeadlessWorld(generator);
  for (let x = -4; x <= 20; x++)
    for (let z = -4; z <= 20; z++) {
      for (let y = FLOOR + 1; y < FLOOR + 30; y++) world.setBlock(x, y, z, B.AIR);
      world.setBlock(x, FLOOR, z, B.STONE);
    }
  const s = new GameSession({ seed: SEED, world, generator, naturalSpawning: false, rand: mulberry32(7), mode, classId });
  s.finishLoading();
  s.teleport(8.5, FLOOR + 1, 8.5, 0, 0);
  s.drainEvents();
  return s;
}

const seconds = (s: GameSession, n: number): void => {
  for (let i = 0; i < Math.round(n * 20); i++) s.tick(idle());
};
const kinds = (events: SessionEvent[]): string[] => events.map((e) => e.t);
const drink = (s: GameSession, effect: PotionEffect, size: 'small' | 'large' = 'small', slot = 0): boolean => {
  const def = POTIONS.find((p) => p.effect === effect && p.size === size)!;
  s.inventory.set(slot, makeStack(def.item, 3));
  return s.drinkPotion(slot);
};
const def = (effect: PotionEffect, size: 'small' | 'large' = 'small') => POTIONS.find((p) => p.effect === effect && p.size === size)!;

describe('the potions: what there is', () => {
  it('are eleven effects in two sizes, each an item with its own id, name and picture, drunk from the bags', () => {
    expect(POTIONS).toHaveLength(Object.keys(POTION_LABEL).length * 2);
    expect(new Set(POTIONS.map((p) => p.item)).size).toBe(POTIONS.length);
    expect(new Set(POTIONS.map((p) => potionName(p))).size).toBe(POTIONS.length);
    for (const p of POTIONS) {
      const item = getItem(p.item);
      expect(item.use).toBe('potion');
      expect(item.kind).toBe('Potion');
      expect(item.maxStack).toBe(16);
      expect(TILE_NAMES[item.tile]).toMatch(/potion/);
      expect(potionOfItem(p.item)).toBe(p);
      const text = tooltipLines(makeStack(p.item)).map((l) => l.text);
      expect(text.some((t) => t.startsWith('Right-click to drink: '))).toBe(true);
      expect(text.join(' ')).toContain(describePotion(p).does);
      expect(p.seconds).toBeGreaterThan(0);
      expect(p.power).toBeGreaterThan(0);
    }
    expect(potionOfItem(I.REPAIR_KIT)).toBeNull();
  });

  it('ids that were already out do not move, and the new ones sit in a clear range', () => {
    expect(def('speed').item).toBe(629);
    expect(def('speed', 'large').item).toBe(630);
    const rest = POTIONS.filter((p) => p.effect !== 'speed').map((p) => p.item);
    expect(Math.min(...rest)).toBe(631);
    expect(Math.max(...rest)).toBe(652);
  });

  it('the large one is stronger (or longer) than the small one, for every effect', () => {
    for (const effect of Object.keys(POTION_LABEL) as PotionEffect[]) {
      const [a, b] = [def(effect), def(effect, 'large')];
      expect(b.power >= a.power && b.seconds >= a.seconds).toBe(true);
      expect(b.power > a.power || b.seconds > a.seconds).toBe(true);
    }
  });
});

describe('Speed', () => {
  it('makes the player faster for a while, then lets it go', () => {
    const s = make();
    expect(s.moveMul).toBe(1);
    s.inventory.set(0, makeStack(I.SPEED_POTION_SMALL, 2));
    expect(s.drinkPotion(0)).toBe(true);
    expect(s.moveMul).toBeCloseTo(def('speed').power);
    expect(s.fxLeft('speed')).toBe(def('speed').seconds);
    expect(s.inventory.get(0)!.count).toBe(1);
    const events = s.drainEvents();
    expect(kinds(events)).toContain('inv');
    expect(events).toContainEqual({ t: 'eat', drink: true });
    seconds(s, def('speed').seconds + 2);
    expect(s.fxLeft('speed')).toBe(0);
    expect(s.moveMul).toBe(1);
  });

  it('a stronger potion takes the place of a weaker one, and a weaker one is refused and kept', () => {
    const s = make();
    drink(s, 'speed', 'small', 0);
    drink(s, 'speed', 'large', 1);
    expect(s.moveMul).toBeCloseTo(def('speed', 'large').power);
    expect(s.fxLeft('speed')).toBe(def('speed', 'large').seconds);
    s.drainEvents();
    drink(s, 'speed', 'small', 2);
    expect(s.inventory.get(2)!.count).toBe(3);
    expect(s.moveMul).toBeCloseTo(def('speed', 'large').power);
    expect(s.drainEvents().some((e) => e.t === 'toast')).toBe(true);
  });

  it('one that is as strong is refused while it has the time left, and tops the time up when it does not', () => {
    const s = make();
    drink(s, 'speed');
    s.drainEvents();
    drink(s, 'speed', 'small', 1);
    expect(s.inventory.get(1)!.count).toBe(3); // already working
    seconds(s, 30);
    drink(s, 'speed', 'small', 1);
    expect(s.inventory.get(1)!.count).toBe(2);
    expect(s.fxLeft('speed')).toBe(def('speed').seconds);
  });

  it('is not used up in creative (and nothing happens there), and a slot that holds something else is not a potion', () => {
    const s = make('creative');
    drink(s, 'speed', 'large');
    expect(s.inventory.get(0)!.count).toBe(3);
    s.inventory.set(1, makeStack(I.REPAIR_KIT));
    expect(s.drinkPotion(1)).toBe(false);
    expect(s.drinkPotion(7)).toBe(false);
  });
});

describe('Healing', () => {
  it('heals a share of the health bar over a few seconds, and is spaced out', () => {
    const s = make();
    s.vitals.hunger = 10;
    s.vitals.health = 4;
    drink(s, 'healing');
    expect(s.vitals.health).toBe(4); // not at once
    seconds(s, def('healing').seconds + 1);
    expect(s.vitals.health).toBeCloseTo(4 + def('healing').power * s.vitals.maxHealth, 1);
    s.vitals.health = 4;
    s.drainEvents();
    expect(drink(s, 'healing', 'small', 1)).toBe(true);
    expect(s.inventory.get(1)!.count).toBe(3); // too soon
    seconds(s, 12);
    drink(s, 'healing', 'small', 1);
    expect(s.inventory.get(1)!.count).toBe(2);
  });

  it('is kept when the health bar is full', () => {
    const s = make();
    drink(s, 'healing');
    expect(s.inventory.get(0)!.count).toBe(3);
  });

  it('the large one also cures poison and hunger sickness, the small one does not', () => {
    const s = make();
    s.vitals.health = 10;
    s.poison = 20;
    s.foodSick = 20;
    drink(s, 'healing', 'small', 0);
    expect(s.poison).toBeGreaterThan(0);
    seconds(s, 13);
    drink(s, 'healing', 'large', 1);
    expect(s.poison).toBe(0);
    expect(s.foodSick).toBe(0);
  });
});

describe('Antidote', () => {
  it('cures what poisons and sickens at once, and keeps both away while it lasts', () => {
    const s = make();
    s.poison = 20;
    s.foodSick = 20;
    drink(s, 'antidote');
    expect(s.poison).toBe(0);
    expect(s.foodSick).toBe(0);
    s.afflict('poison', 10);
    expect(s.poison).toBe(0);
    seconds(s, def('antidote').seconds + 1);
    s.afflict('poison', 10);
    expect(s.poison).toBeGreaterThan(0);
  });
});

describe('Fire Resistance', () => {
  it('puts out the flames and keeps them from catching', () => {
    const s = make();
    s.afflict('burn', 6);
    expect(s.burning).toBe(true);
    drink(s, 'fire');
    expect(s.burning).toBe(false);
    s.afflict('burn', 6);
    expect(s.burning).toBe(false);
    seconds(s, def('fire').seconds + 1);
    s.afflict('burn', 6);
    expect(s.burning).toBe(true);
  });

  it('keeps lava from hurting', () => {
    const lava = (potion: boolean): number => {
      const s = make();
      for (let dy = 1; dy <= 3; dy++) s.world.setBlock(8, FLOOR + dy, 8, B.LAVA);
      if (potion) drink(s, 'fire');
      s.teleport(8.5, FLOOR + 1, 8.5, 0, 0);
      seconds(s, 2);
      return s.vitals.health;
    };
    expect(lava(false)).toBeLessThan(20);
    expect(lava(true)).toBe(20);
  });
});

describe('Water Breathing and Night Vision', () => {
  function sea(potion: PotionEffect | null) {
    const generator = makeGenerator(3, 'isle');
    const world = new HeadlessWorld(generator);
    const s = new GameSession({ seed: 3, world, generator, naturalSpawning: false, rand: mulberry32(1), mode: 'survival', classId: null });
    s.finishLoading();
    s.clearInventory();
    const floor = SEA_LEVEL - 12;
    for (let y = floor; y <= floor + 5; y++)
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) world.setBlock(80 + dx, y, 4 + dz, Math.abs(dx) === 1 || Math.abs(dz) === 1 || y === floor || y === floor + 5 ? B.STONE : B.WATER);
    s.teleport(80.5, floor + 1, 4.5, 0, 0);
    if (potion) drink(s, potion);
    return s;
  }

  it('Water Breathing: no drowning, and the eyes see clearly in the water', () => {
    const bare = sea(null);
    seconds(bare, 30);
    expect(bare.body.eyeInWater).toBe(true);
    expect(bare.vitals.health).toBeLessThan(20);
    const brave = sea('water');
    seconds(brave, 30);
    expect(brave.body.eyeInWater).toBe(true);
    expect(brave.vitals.health).toBe(20);
    expect(brave.waterSight).toBeGreaterThan(0);
  });

  it('Night Vision: the eyes are clear in the water and the potion is shown to the client', () => {
    const s = sea('night');
    seconds(s, 1);
    expect(s.waterSight).toBeGreaterThan(0);
    expect(s.potions.night).toBeGreaterThan(def('night').seconds - 3);
  });
});

describe('Stoneskin', () => {
  it('raises the class shield, soaks up the blow and is over when it is spent', () => {
    const s = make('survival', 'warrior');
    drink(s, 'stoneskin');
    expect(s.cls!.absorbAmount).toBe(def('stoneskin').power);
    expect(s.fxLeft('stoneskin')).toBeGreaterThan(0);
    const before = s.vitals.health;
    s.hurtByMob(2, 0, 0, 'zombie');
    expect(s.vitals.health).toBe(before);
    expect(s.cls!.absorbAmount).toBeLessThan(def('stoneskin').power);
    s.hurtByMob(60, 0, 0, 'zombie');
    expect(s.cls!.absorbAmount).toBe(0);
    seconds(s, 1);
    expect(s.fxLeft('stoneskin')).toBe(0);
  });

  it('is kept by a hero with no class, and when a stronger shield is up', () => {
    const bare = make();
    drink(bare, 'stoneskin');
    expect(bare.inventory.get(0)!.count).toBe(3);
    const s = make('survival', 'warrior');
    drink(s, 'stoneskin', 'large', 0);
    drink(s, 'stoneskin', 'small', 1);
    expect(s.inventory.get(1)!.count).toBe(3);
    expect(s.cls!.absorbAmount).toBe(def('stoneskin', 'large').power);
  });
});

describe('Leaping', () => {
  it('lifts the feet off the ground faster, for the client as well as the server', () => {
    const s = make();
    expect(s.jumpMul).toBe(1);
    drink(s, 'leaping');
    expect(s.jumpMul).toBeCloseTo(def('leaping').power);
    const f = { ...idle(), jump: true };
    expect(buildMove(f, false, false, false, 1, null, false, 1).jumpVelocity).toBeUndefined();
    expect(buildMove(f, false, false, false, 1, null, false, 1.2).jumpVelocity).toBeGreaterThan(8.6);
  });

  it('jumps higher than without it', () => {
    const peak = (potion: boolean): number => {
      const s = make();
      if (potion) drink(s, 'leaping', 'large');
      let top = s.body.y;
      s.tick({ ...idle(), jump: true });
      for (let i = 0; i < 40; i++) {
        s.tick(idle());
        top = Math.max(top, s.body.y);
      }
      return top - (FLOOR + 1);
    };
    expect(peak(true)).toBeGreaterThan(peak(false) + 0.4);
  });

  it('takes no fall damage', () => {
    const fall = (potion: boolean): number => {
      const s = make();
      if (potion) drink(s, 'leaping');
      s.teleport(8.5, FLOOR + 20, 8.5, 0, 0);
      seconds(s, 5);
      return s.vitals.health;
    };
    expect(fall(false)).toBeLessThan(20);
    expect(fall(true)).toBe(20);
  });
});

describe('Mining Haste', () => {
  it('shortens the time a block takes to break', () => {
    const s = make();
    s.world.setBlock(9, FLOOR + 1, 8, B.STONE);
    const slow = s.breakTimeAt(9, FLOOR + 1, 8);
    drink(s, 'mining', 'large');
    expect(s.breakTimeAt(9, FLOOR + 1, 8)).toBeCloseTo(slow / def('mining', 'large').power, 5);
  });
});

describe('Wisdom', () => {
  it('brings more experience from everything that gives it', () => {
    const gain = (potion: boolean): number => {
      const s = make();
      if (potion) drink(s, 'wisdom', 'large');
      s.drainEvents();
      s.addXp(10);
      const e = s.drainEvents().find((x) => x.t === 'xp') as { gain?: number } | undefined;
      return e?.gain ?? 0;
    };
    expect(gain(false)).toBe(10);
    expect(gain(true)).toBe(15);
  });
});

describe('Regeneration', () => {
  it('heals a little at a time for as long as it lasts', () => {
    const s = make();
    s.vitals.health = 4;
    s.vitals.hunger = 10; // (no healing from the food bar to muddy it, and no starving either)
    drink(s, 'regen');
    seconds(s, 10);
    expect(s.vitals.health).toBeCloseTo(4 + def('regen').power * 10, 0);
    expect(s.fxLeft('regen')).toBeGreaterThan(0);
    seconds(s, def('regen').seconds);
    expect(s.fxLeft('regen')).toBe(0);
  });
});

describe('what the potions do when you die, and when you come back', () => {
  it('are gone with death', () => {
    const s = make();
    drink(s, 'speed');
    drink(s, 'night', 'small', 1);
    s.vitals.damage(100, 'generic');
    seconds(s, 1);
    expect(Object.keys(s.potions)).toEqual([]);
  });

  it('are kept through a log out, with the time that was left, but not the healing or the stone skin', () => {
    const s = make('survival', 'warrior');
    drink(s, 'speed', 'large');
    drink(s, 'leaping', 'small', 1);
    s.vitals.health = 5;
    drink(s, 'healing', 'small', 2);
    drink(s, 'stoneskin', 'small', 3);
    seconds(s, 10);
    const save = s.savePlayer();
    expect(save.pf).toHaveLength(2);
    const back = make('survival', 'warrior');
    back.loadPlayer(JSON.parse(JSON.stringify(save)));
    expect(back.moveMul).toBeCloseTo(def('speed', 'large').power);
    expect(back.jumpMul).toBeCloseTo(def('leaping').power);
    expect(back.fxLeft('speed')).toBeGreaterThan(def('speed', 'large').seconds - 12);
    expect(back.fxLeft('healing')).toBe(0);
    expect(back.fxLeft('stoneskin')).toBe(0);
  });

  it('ignore a bad save', () => {
    const s = make();
    const save = s.savePlayer();
    for (const pf of ['x', [['speed', 'a', 1]], [['nope', 10, 1]], [['speed', -5, 1]], [['healing', 10, 1]], [['speed', 1e9, 1e9]], [null]]) {
      s.loadPlayer({ ...save, pf } as never);
      for (const left of Object.values(s.potions)) expect(left).toBeLessThanOrEqual(3600);
      expect(s.fxPower('speed')).toBeLessThanOrEqual(10);
      expect(s.fxLeft('healing')).toBe(0);
    }
  });
});
