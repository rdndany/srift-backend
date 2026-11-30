import { describe, expect, it } from 'vitest';
import { B, GameSession, HeadlessWorld, I, getItem, makeGenerator, mulberry32, type InputFrame } from './index';
import { MAX_THIRST, THIRST_HURT_FLOOR, Vitals } from './survival';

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

  it('drinks the rain with an empty hand turned up to the sky, and only then', () => {
    const s = start();
    // (The start is under a tree: clear the way to the sky.)
    for (let y = Math.floor(s.eye().y) + 1; y < Math.floor(s.eye().y) + 70; y++) s.world.setBlock(Math.floor(s.eye().x), y, Math.floor(s.eye().z), B.AIR);
    s.weather.set('rain', 100000);
    for (let i = 0; i < 400; i++) s.tick(frame());
    expect(s.weather.rain).toBeGreaterThan(0.3);
    s.vitals.thirst = 8;
    for (let i = 0; i < 30; i++) s.tick(frame({ pitch: 1.55, right: true }));
    expect(s.vitals.thirst).toBeGreaterThan(9);
    // Not looking up: nothing to drink.
    s.vitals.thirst = 8;
    for (let i = 0; i < 40; i++) s.tick(frame({ pitch: 0, right: true }));
    expect(s.vitals.thirst).toBeLessThan(8);
    // No rain: nothing to drink.
    s.weather.set('clear', 100000);
    for (let i = 0; i < 400; i++) s.tick(frame());
    s.vitals.thirst = 8;
    for (let i = 0; i < 40; i++) s.tick(frame({ pitch: 1.55, right: true }));
    expect(s.vitals.thirst).toBeLessThan(8);
  });

  it('drinks from the sea, a little, and it sickens', () => {
    const s = start();
    s.vitals.thirst = 8;
    const d = s.look();
    const eye = s.eye();
    const x = Math.floor(eye.x + d.x * 2.5);
    const y = Math.floor(eye.y + d.y * 2.5);
    const z = Math.floor(eye.z + d.z * 2.5);
    s.world.setBlock(x, y, z, B.WATER);
    for (let i = 0; i < 70; i++) s.tick(frame({ right: true }));
    // Three cupped drinks of one point each, less what the body spends in the time.
    expect(s.vitals.thirst).toBeGreaterThan(9.5);
    expect(s.vitals.thirst).toBeLessThan(12);
    expect(s.foodSick).toBeGreaterThan(0);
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
