import { describe, expect, it } from 'vitest';
import { B, FRESH_BOTTLE_THIRST, GameSession, HeadlessWorld, I, SMELTING, findRecipe, getItem, makeGenerator, makeStack, mulberry32, type InputFrame } from './index';
import { MAX_THIRST, THIRST_HURT_FLOOR, Vitals } from './survival';
import { campfireFood } from './campfire';

const dry = { eyeInWater: false, invulnerable: false, thirst: true } as const;

describe('thirst (vitals)', () => {
  it('only moves on a world that has it', () => {
    const v = new Vitals();
    for (let i = 0; i < 1000; i++) v.tick(1, { eyeInWater: false, invulnerable: false });
    expect(v.thirst).toBe(MAX_THIRST);
  });

  it('drains slowly, and faster while sprinting', () => {
    const walk = new Vitals();
    const run = new Vitals();
    for (let i = 0; i < 60; i++) {
      walk.tick(1, dry);
      run.tick(1, { ...dry, sprinting: true });
    }
    expect(walk.thirst).toBeGreaterThan(MAX_THIRST - 2);
    expect(walk.thirst).toBeLessThan(MAX_THIRST);
    expect(run.thirst).toBeLessThan(walk.thirst - 0.5);
  });

  it('hurts a heart now and then when dry, and never takes the last hearts', () => {
    const v = new Vitals();
    v.thirst = 0;
    for (let i = 0; i < 600; i++) v.tick(1, dry);
    expect(v.health).toBe(THIRST_HURT_FLOOR);
    expect(v.dead).toBe(false);
    expect(v.lastDamage).toBe('thirst');
  });

  it('does not heal while dry, and heals again once watered', () => {
    const v = new Vitals();
    v.thirst = 0;
    v.health = 10;
    for (let i = 0; i < 30; i++) v.tick(1, dry);
    expect(v.health).toBeLessThanOrEqual(10);
    v.drink(10);
    for (let i = 0; i < 30; i++) v.tick(1, dry);
    expect(v.health).toBeGreaterThan(10);
  });

  it('is quenched by fruit, and fruit can be eaten on a full stomach only when thirsty on the island', () => {
    const apple = getItem(I.APPLE).food!;
    const v = new Vitals();
    expect(v.canEat(apple, true)).toBe(false);
    v.thirst = 10;
    expect(v.canEat(apple, true)).toBe(true);
    expect(v.canEat(apple, false)).toBe(false);
    v.hunger = 10;
    v.eat(apple);
    expect(v.thirst).toBe(13);
    expect(getItem(I.SWEET_BERRIES).food!.thirst).toBe(1);
  });

  it('is saved, and an old save starts with a full bar', () => {
    const v = new Vitals();
    v.thirst = 7;
    const back = new Vitals();
    back.loadJSON(v.toJSON());
    expect(back.thirst).toBe(7);
    const old = new Vitals();
    old.loadJSON({ h: 20, f: 20, s: 5, e: 0 });
    expect(old.thirst).toBe(MAX_THIRST);
  });

  it('is full again after dying', () => {
    const v = new Vitals();
    v.thirst = 0;
    v.respawn();
    expect(v.thirst).toBe(MAX_THIRST);
  });
});

describe('thirst on the island', () => {
  const frame = (over: Partial<InputFrame> = {}): InputFrame => ({ t: 'frame', dt: 1 / 20, locked: true, yaw: 0, pitch: 0, forward: 0, strafe: 0, jump: false, sprint: false, sneak: false, left: false, right: false, ...over });
  const start = (kind: 'isle' | 'overworld' = 'isle') => {
    const gen = makeGenerator(4, kind);
    const world = new HeadlessWorld(gen);
    const s = new GameSession({ seed: 4, world, generator: gen, naturalSpawning: false, rand: mulberry32(1) });
    s.finishLoading();
    for (let i = 0; i < 40; i++) s.tick(frame());
    return s;
  };

  it('has thirst on the island and nowhere else', () => {
    expect(start('isle').hasThirst).toBe(true);
    expect(start('overworld').hasThirst).toBe(false);
  });

  const hold = (s: GameSession, id: number, n = 1) => {
    s.inventory.set(0, makeStack(id, n));
    s.selected = 0;
  };
  const clearSky = (s: GameSession) => {
    // (The start is under a tree: clear the way to the sky.)
    for (let y = Math.floor(s.eye().y) + 1; y < Math.floor(s.eye().y) + 70; y++) s.world.setBlock(Math.floor(s.eye().x), y, Math.floor(s.eye().z), B.AIR);
  };

  it('catches fresh water in an empty bottle held out in the rain, and only in the rain', () => {
    const s = start();
    clearSky(s);
    hold(s, I.EMPTY_BOTTLE, 2);
    for (let i = 0; i < 60; i++) s.tick(frame({ pitch: 1.55, right: true }));
    expect(s.inventory.countOf(I.FRESH_BOTTLE)).toBe(0);
    s.weather.set('rain', 100000);
    for (let i = 0; i < 400; i++) s.tick(frame());
    expect(s.weather.rain).toBeGreaterThan(0.3);
    for (let i = 0; i < 60; i++) s.tick(frame({ pitch: 1.55, right: true }));
    expect(s.inventory.countOf(I.FRESH_BOTTLE)).toBeGreaterThanOrEqual(1);
    expect(s.inventory.countOf(I.EMPTY_BOTTLE)).toBeLessThanOrEqual(1);
  });

  it('fills an empty bottle with salt water at the sea', () => {
    const s = start();
    const d = s.look();
    const eye = s.eye();
    s.world.setBlock(Math.floor(eye.x + d.x * 2.5), Math.floor(eye.y + d.y * 2.5), Math.floor(eye.z + d.z * 2.5), B.WATER);
    hold(s, I.EMPTY_BOTTLE, 1);
    for (let i = 0; i < 10; i++) s.tick(frame({ right: true }));
    expect(s.inventory.countOf(I.SALT_BOTTLE)).toBe(1);
    expect(s.inventory.countOf(I.EMPTY_BOTTLE)).toBe(0);
  });

  it('does nothing with the bare hand at the sea or in the rain', () => {
    const s = start();
    clearSky(s);
    s.weather.set('rain', 100000);
    for (let i = 0; i < 400; i++) s.tick(frame());
    s.vitals.thirst = 8;
    s.inventory.set(0, null);
    for (let i = 0; i < 60; i++) s.tick(frame({ pitch: 1.55, right: true }));
    expect(s.vitals.thirst).toBeLessThan(8);
  });

  it('drinks a bottle of fresh water and keeps the empty bottle; salt water sickens', () => {
    const s = start();
    s.vitals.thirst = 6;
    hold(s, I.FRESH_BOTTLE, 1);
    for (let i = 0; i < 45; i++) s.tick(frame({ right: true }));
    expect(s.vitals.thirst).toBeGreaterThan(6 + FRESH_BOTTLE_THIRST - 1);
    expect(s.inventory.countOf(I.FRESH_BOTTLE)).toBe(0);
    expect(s.inventory.countOf(I.EMPTY_BOTTLE)).toBe(1);
    s.vitals.thirst = 6;
    hold(s, I.SALT_BOTTLE, 3);
    for (let i = 0; i < 150; i++) s.tick(frame({ right: true }));
    expect(s.inventory.countOf(I.EMPTY_BOTTLE)).toBeGreaterThan(1);
    expect(s.foodSick).toBeGreaterThan(0);
  });

  it('cannot drink on a full bar', () => {
    const s = start();
    s.vitals.thirst = MAX_THIRST;
    hold(s, I.FRESH_BOTTLE, 1);
    for (let i = 0; i < 60; i++) s.tick(frame({ right: true }));
    expect(s.inventory.countOf(I.FRESH_BOTTLE)).toBe(1);
  });

  it('cannot sprint on a dry mouth', () => {
    const s = start();
    s.vitals.thirst = 3;
    const before = { x: s.body.x, z: s.body.z };
    for (let i = 0; i < 40; i++) s.tick(frame({ forward: 1, sprint: true }));
    const walked = Math.hypot(s.body.x - before.x, s.body.z - before.z);
    const t = start();
    for (let i = 0; i < 40; i++) t.tick(frame({ forward: 1, sprint: true }));
    const ran = Math.hypot(t.body.x - before.x, t.body.z - before.z);
    expect(walked).toBeLessThan(ran);
  });

  it('keeps thirst out of creative', () => {
    const s = start();
    s.vitals.thirst = MAX_THIRST;
    s.setMode('creative');
    for (let i = 0; i < 400; i++) s.tick(frame());
    expect(s.vitals.thirst).toBe(MAX_THIRST);
  });
});

describe('bottles', () => {
  it('boil salt water into fresh water over a fire, and are made from glass', () => {
    expect(SMELTING.get(I.SALT_BOTTLE)).toBe(I.FRESH_BOTTLE);
    expect(getItem(I.SALT_BOTTLE).food?.leaves).toBe(I.EMPTY_BOTTLE);
    expect(getItem(I.FRESH_BOTTLE).food?.thirst).toBe(FRESH_BOTTLE_THIRST);
    expect(getItem(I.EMPTY_BOTTLE).food).toBeFalsy();
    const g = makeStack(B.GLASS, 1);
    const made = findRecipe([g, null, g, null, g, null, null, null, null], 3, 3);
    expect(made?.result).toEqual({ id: I.EMPTY_BOTTLE, count: 3 });
  });
});

describe('the island food chain', () => {
  it('fries an egg on a campfire or in a furnace', () => {
    expect(campfireFood(I.EGG)).toBe(I.FRIED_EGG);
    expect(SMELTING.get(I.EGG)).toBe(I.FRIED_EGG);
    expect(getItem(I.FRIED_EGG).food?.hunger).toBeGreaterThan(getItem(I.EGG).food?.hunger ?? 0);
    // Things a furnace makes that are not food stay out of a campfire.
    expect(campfireFood(B.COBBLE)).toBeNull();
    expect(campfireFood(I.RAW_IRON)).toBeNull();
  });
});
