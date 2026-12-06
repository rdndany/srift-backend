import { describe, expect, it } from 'vitest';
import {
  B,
  COMPASS_FRAMES,
  GameSession,
  HeadlessWorld,
  I,
  TILE_NAMES,
  WorldGenerator,
  findRecipe,
  makeStack,
  mulberry32,
  recoveryCompassTileName,
  recoveryNeedle,
  tooltipLines,
} from './index';

const SEED = 1337;
const FLOOR = 100;

function make() {
  const generator = new WorldGenerator(SEED);
  const world = new HeadlessWorld(generator);
  for (let x = -4; x <= 40; x++)
    for (let z = -8; z <= 20; z++) {
      for (let y = FLOOR + 1; y < FLOOR + 16; y++) world.setBlock(x, y, z, B.AIR);
      world.setBlock(x, FLOOR, z, B.STONE);
    }
  const s = new GameSession({ seed: SEED, world, generator, naturalSpawning: false, rand: mulberry32(7), mode: 'survival' });
  s.finishLoading();
  s.teleport(8.5, FLOOR + 1, 8.5, 0, 0);
  s.drainEvents();
  return s;
}

function kill(s: GameSession): void {
  s.vitals.health = 4;
  s.vitals.damage(50, 'fall');
  s.postRealm(0.05);
}

describe('recovery compass', () => {
  it('is crafted from a compass ringed with soul dust', () => {
    const dust = () => makeStack(I.SOUL_DUST, 1);
    const grid = [dust(), dust(), dust(), dust(), makeStack(I.COMPASS, 1), dust(), dust(), dust(), dust()];
    expect(findRecipe(grid, 3, 3)?.result).toEqual({ id: I.RECOVERY_COMPASS, count: 1 });
    const lone = [null, null, null, null, makeStack(I.COMPASS, 1), null, null, null, null];
    expect(findRecipe(lone, 3, 3)?.result.id).not.toBe(I.RECOVERY_COMPASS);
  });

  it('remembers where you died, and a totem does not count as dying', () => {
    const s = make();
    expect(s.lastDeath).toBeNull();
    s.inventory.set(0, makeStack(I.TOTEM, 1));
    s.teleport(12.2, FLOOR + 1, 4.8, 0, 0);
    kill(s);
    expect(s.vitals.dead).toBe(false);
    expect(s.lastDeath).toBeNull();
    s.vitals.untouchable = 0;
    s.teleport(20.7, FLOOR + 1, -4.2, 0, 0);
    kill(s);
    expect(s.screen).toBe('dead');
    expect(s.lastDeath).toEqual({ x: 20, y: FLOOR + 1, z: -5 });
  });

  it('keeps the place across a save', () => {
    const s = make();
    s.teleport(3.1, FLOOR + 1, 9.9, 0, 0);
    kill(s);
    const saved = s.savePlayer();
    expect(saved.death).toEqual({ x: 3, y: FLOOR + 1, z: 9 });
    const again = make();
    again.loadPlayer(saved);
    expect(again.lastDeath).toEqual(saved.death);
    const fresh = again.savePlayer();
    delete fresh.death;
    again.loadPlayer(fresh);
    expect(again.lastDeath).toBeNull();
  });

  it('points straight ahead when you face the place, and behind you when you face away', () => {
    expect(recoveryNeedle(0, 0, -10)).toBeCloseTo(0);
    expect(recoveryNeedle(Math.PI, 0, -10)).toBeCloseTo(0.5);
    expect(recoveryNeedle(0, 10, 0)).toBeCloseTo(0.25);
    const names = new Set(Array.from({ length: COMPASS_FRAMES }, (_, i) => recoveryCompassTileName(i)));
    expect(names.size).toBe(COMPASS_FRAMES);
    for (const name of names) expect(TILE_NAMES).toContain(name);
  });

  it('says what it does', () => {
    const text = tooltipLines(makeStack(I.RECOVERY_COMPASS, 1)).map((l) => l.text).join(' ');
    expect(text).toContain('last died');
    expect(text).toContain('soul dust');
  });
});
