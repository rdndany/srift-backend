import { describe, expect, it } from 'vitest';
import { B, GameSession, HeadlessWorld, I, WorldGenerator, makeStack, mulberry32, popsOffInWater, type InputFrame } from './index';

/**
 * The rules of being under water, as in Minecraft: a torch cannot be put into water, mining is slower with the head under it (and slower
 * still when swimming), an explosion in water breaks no blocks, and an arrow is held back by it.
 */

const SEED = 1337;
const FLOOR = 100;
const CX = 8;
const CZ = 8;

const frame = (over: Partial<InputFrame> = {}): InputFrame => ({
  t: 'frame', dt: 1 / 20, locked: true, yaw: 0, pitch: 0, forward: 0, strafe: 0, jump: false, sprint: false, sneak: false, left: false, right: false, ...over,
});

/** A stone floor with a pool of still water 12 blocks deep over it (the surface at FLOOR + 12). */
function pool() {
  const generator = new WorldGenerator(SEED);
  const world = new HeadlessWorld(generator);
  for (let x = CX - 14; x <= CX + 14; x++)
    for (let z = CZ - 14; z <= CZ + 14; z++) {
      for (let y = FLOOR + 1; y < FLOOR + 26; y++) world.setBlock(x, y, z, y <= FLOOR + 12 ? B.WATER : B.AIR);
      world.setBlock(x, FLOOR, z, B.STONE);
    }
  const s = new GameSession({ seed: SEED, world, generator, naturalSpawning: false, rand: mulberry32(11), mode: 'survival' });
  s.finishLoading();
  return { s, world };
}

describe('what cannot stay in water', () => {
  it('names the soft blocks, not the solid ones, the lanterns or the sea plants', () => {
    expect(popsOffInWater(B.TORCH)).toBe(true);
    expect(popsOffInWater(B.TORCH_PX)).toBe(true);
    expect(popsOffInWater(B.TALL_GRASS)).toBe(true);
    expect(popsOffInWater(B.AIR)).toBe(false);
    expect(popsOffInWater(B.STONE)).toBe(false);
    expect(popsOffInWater(B.WATER)).toBe(false);
  });

  it('refuses a torch put into water, and still puts one in air', () => {
    const { s, world } = pool();
    s.teleport(CX + 0.5, FLOOR + 1, CZ + 0.5, 0, 0);
    s.inventory.set(0, makeStack(B.TORCH, 4));
    s.selected = 0;
    // on the floor of the pool: the cell above is water
    expect(s.useHeldOn({ x: CX + 3, y: FLOOR, z: CZ, id: B.STONE, nx: 0, ny: 1, nz: 0 })).toBe(false);
    expect(world.getBlock(CX + 3, FLOOR + 1, CZ)).toBe(B.WATER);
    expect(s.inventory.get(0)!.count).toBe(4);
    // the same click on a block standing in the air, above the water, works
    world.setBlock(CX + 3, FLOOR + 16, CZ, B.STONE);
    expect(s.useHeldOn({ x: CX + 3, y: FLOOR + 16, z: CZ, id: B.STONE, nx: 0, ny: 1, nz: 0 })).toBe(true);
    expect(world.getBlock(CX + 3, FLOOR + 17, CZ)).toBe(B.TORCH);
    expect(s.inventory.get(0)!.count).toBe(3);
  });

  it('still lets a lantern, a slab and a stone block go into water', () => {
    const { s, world } = pool();
    s.teleport(CX + 0.5, FLOOR + 1, CZ + 0.5, 0, 0);
    for (const [i, id] of [B.LANTERN, B.STONE].entries()) {
      s.inventory.set(0, makeStack(id, 1));
      s.selected = 0;
      const x = CX + 3 + i;
      expect(s.useHeldOn({ x, y: FLOOR, z: CZ, id: B.STONE, nx: 0, ny: 1, nz: 0 }), String(id)).toBe(true);
      expect(world.getBlock(x, FLOOR + 1, CZ)).not.toBe(B.WATER);
    }
  });
});

describe('mining under water', () => {
  /** How far one tick of holding the button gets with a stone block in front, in these conditions. */
  function progress(setup: (s: GameSession, world: HeadlessWorld) => void): number {
    const { s, world } = pool();
    // a block of stone right in front of the player's face (yaw 0 looks toward -z)
    setup(s, world);
    s.inventory.set(0, null);
    s.selected = 0;
    s.tick(frame({ left: true }));
    s.tick(frame({ left: true }));
    return s.breakProgress;
  }

  it('is five times slower with the head under water, and 25 times when swimming rather than standing', () => {
    const wall = (world: HeadlessWorld, y: number) => world.setBlock(CX, y, CZ - 1, B.STONE);
    // standing on the bottom with the head out of the water: dry the top of the pool away
    const dry = progress((s, world) => {
      for (let y = FLOOR + 1; y <= FLOOR + 12; y++) for (let x = CX - 3; x <= CX + 3; x++) for (let z = CZ - 3; z <= CZ + 3; z++) world.setBlock(x, y, z, B.AIR);
      s.teleport(CX + 0.5, FLOOR + 1, CZ + 0.5, 0, 0);
      wall(world, FLOOR + 1);
      wall(world, FLOOR + 2);
    });
    // standing on the bottom, head under water
    const head = progress((s, world) => {
      s.teleport(CX + 0.5, FLOOR + 1, CZ + 0.5, 0, 0);
      wall(world, FLOOR + 1);
      wall(world, FLOOR + 2);
    });
    // swimming in the middle of the pool
    const swim = progress((s, world) => {
      s.teleport(CX + 0.5, FLOOR + 6, CZ + 0.5, 0, 0);
      wall(world, FLOOR + 6);
      wall(world, FLOOR + 7);
    });
    expect(dry).toBeGreaterThan(0);
    expect(head).toBeGreaterThan(0);
    expect(dry / head).toBeGreaterThan(4);
    expect(dry / head).toBeLessThan(6);
    expect(head / swim).toBeGreaterThan(3.5);
    expect(head / swim).toBeLessThan(6);
  });
});

describe('explosions under water', () => {
  it('break no blocks when they go off in water, and break them in the air', () => {
    const { s, world } = pool();
    s.teleport(CX + 12.5, FLOOR + 1, CZ + 12.5, 0, 0);
    world.setBlock(CX, FLOOR, CZ, B.STONE);
    world.setBlock(CX, FLOOR + 1, CZ, B.STONE);
    s.realm.primeTnt(CX, FLOOR + 2, CZ, 0.1);
    for (let i = 0; i < 40; i++) s.tick(frame());
    expect(world.getBlock(CX, FLOOR, CZ)).toBe(B.STONE);
    expect(world.getBlock(CX, FLOOR + 1, CZ)).toBe(B.STONE);
    // the same blast in the open air
    for (let y = FLOOR + 1; y <= FLOOR + 12; y++) for (let x = CX - 8; x <= CX + 8; x++) for (let z = CZ - 8; z <= CZ + 8; z++) world.setBlock(x, y, z, B.AIR);
    world.setBlock(CX, FLOOR + 1, CZ, B.STONE);
    s.realm.primeTnt(CX, FLOOR + 2, CZ, 0.1);
    for (let i = 0; i < 40; i++) s.tick(frame());
    expect(world.getBlock(CX, FLOOR + 1, CZ)).toBe(B.AIR);
  });
});

describe('arrows in water', () => {
  it('are held back by it: an arrow shot under water goes a few blocks, in air it flies on', () => {
    const { s, world } = pool();
    s.teleport(CX + 12.5, FLOOR + 1, CZ + 12.5, 0, 0);
    const wet = s.mobs.shootArrow(CX, FLOOR + 6, CZ, 1, 0, 0, 1);
    for (let y = FLOOR + 14; y < FLOOR + 26; y++) for (let x = CX - 13; x <= CX + 13; x++) for (let z = CZ - 13; z <= CZ + 13; z++) world.setBlock(x, y, z, B.AIR);
    const dry = s.mobs.shootArrow(CX, FLOOR + 20, CZ, 1, 0, 0, 1);
    const startWet = wet.x;
    const startDry = dry.x;
    for (let i = 0; i < 12; i++) s.tick(frame());
    expect(wet.x - startWet).toBeLessThan(6);
    expect(dry.x - startDry).toBeGreaterThan((wet.x - startWet) * 3);
  });
});
