import { describe, expect, it } from 'vitest';
import { B, FluidSim, FLUID_KIND, FLUID_LEVEL, FLUID_WATER, type FluidHost } from './index';

/** A solid world (stone everywhere) that a test hollows out and floods. */
function rock(protectedAt?: (x: number, y: number, z: number) => boolean) {
  const cells = new Map<string, number>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const host: FluidHost = {
    getBlock: (x, y, z) => cells.get(key(x, y, z)) ?? B.STONE,
    setBlock: (x, y, z, id) => {
      cells.set(key(x, y, z), id);
      return true;
    },
    washAway: () => undefined,
    hiss: () => undefined,
    isProtected: protectedAt,
  };
  const sim = new FluidSim(host);
  const fill = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, id: number) => {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) cells.set(key(x, y, z), id);
  };
  /** The block at (x, y, z) is dug out, the way the game does it. */
  const dig = (x: number, y: number, z: number) => {
    cells.set(key(x, y, z), B.AIR);
    sim.opened(x, y, z);
    sim.notify(x, y, z);
  };
  const count = (id: (b: number) => boolean) => {
    let n = 0;
    for (const v of cells.values()) if (id(v)) n++;
    return n;
  };
  return { host, sim, cells, fill, dig, count, get: host.getBlock };
}
const isSource = (id: number): boolean => FLUID_KIND[id] === FLUID_WATER && FLUID_LEVEL[id] === 0;

/** The sea over rock: sources x -6..6, y 10..14 (surface cell at y 14, air from 15), z -6..6. */
function sea() {
  const r = rock();
  r.fill(-6, 6, 15, 20, -6, 6, B.AIR);
  r.fill(-6, 6, 10, 14, -6, 6, B.WATER);
  return r;
}

describe('water under pressure', () => {
  it('fills a cave pocket opened under the sea, whole and to the ceiling', () => {
    const r = sea();
    // A sealed pocket in the rock under the sea floor, 5 long, 3 across, 2 high; the sea floor is the rock at y <= 9 here.
    r.fill(-6, 6, 2, 9, -6, 6, B.STONE);
    r.fill(0, 4, 5, 6, -1, 1, B.AIR);
    r.dig(0, 9, 0); // the shaft down from the sea floor
    r.dig(0, 8, 0);
    r.dig(0, 7, 0);
    r.sim.settle();
    for (let x = 0; x <= 4; x++) for (let y = 5; y <= 6; y++) for (let z = -1; z <= 1; z++) expect(isSource(r.get(x, y, z)), `${x},${y},${z}`).toBe(true);
    expect(r.get(5, 5, 0), 'the rock around it stays').toBe(B.STONE);
  });

  it('floods a tunnel dug block after block out of a sea cave', () => {
    const r = rock();
    r.fill(-6, 0, 3, 5, -2, 2, B.WATER); // a flooded cave
    r.fill(-6, 0, 6, 20, -2, 2, B.WATER); // joined to the sea above it
    r.fill(-6, 0, 21, 24, -2, 2, B.AIR);
    for (let x = 1; x <= 12; x++) r.dig(x, 3, 0);
    r.sim.settle();
    for (let x = 1; x <= 12; x++) expect(isSource(r.get(x, 3, 0)), `x=${x}`).toBe(true);
  });

  it('stops at the level of the surface: a pocket above it stays dry', () => {
    const r = rock();
    r.fill(0, 4, 0, 8, 0, 0, B.AIR); // a shaft room
    r.fill(-3, -1, 0, 4, 0, 0, B.WATER); // a pond 5 high next to it, surface cell at y 4
    r.fill(-3, -1, 5, 6, 0, 0, B.AIR);
    r.dig(0, 2, 0);
    r.sim.settle();
    expect(isSource(r.get(2, 3, 0)), 'below the surface').toBe(true);
    expect(r.get(2, 4, 0), 'level with it').not.toBe(B.WATER);
    expect(r.get(2, 6, 0), 'above it').toBe(B.AIR);
  });

  it('does nothing for a pool on a floor with no surface over the hole', () => {
    const r = rock();
    r.fill(0, 6, 1, 1, 0, 0, B.AIR);
    r.cells.set('0,1,0', B.WATER); // a source with air over it, the floor beside it
    r.fill(-3, -1, 1, 1, 0, 0, B.STONE);
    r.dig(1, 1, 0); // dug level with the surface
    r.sim.settle();
    expect(isSource(r.get(1, 1, 0)), 'it is a flow, not a new source').toBe(false);
    expect(r.count(isSource)).toBe(1);
  });

  it('does not make a hole in a sealed lake fill the world', () => {
    const r = rock();
    r.fill(0, 3, 1, 3, 0, 3, B.WATER); // water shut in on every side, no air anywhere
    r.fill(5, 9, 1, 3, 0, 3, B.AIR); // a hall beside it
    r.dig(4, 2, 1);
    r.sim.settle();
    expect(r.get(7, 2, 1), 'the hall is not flooded by a lake with no surface').toBe(B.AIR);
  });

  it('fills a large hall in steps, and never past the cap', () => {
    const r = sea();
    r.fill(-6, 6, 2, 9, -6, 6, B.STONE);
    r.fill(-5, 5, 3, 8, -5, 5, B.AIR); // a hall of 11 x 6 x 11 under the sea
    r.dig(0, 9, 0);
    r.sim.update(0.05);
    expect(r.count((b) => b === B.WATER), 'the first step is a few cells').toBeLessThan(sea().count((b) => b === B.WATER) + 40);
    r.sim.settle();
    expect(isSource(r.get(-5, 3, -5))).toBe(true);
    expect(isSource(r.get(5, 8, 5))).toBe(true);
  });

  it('leaves protected cells dry', () => {
    const r = rock((x) => x >= 3);
    r.fill(-6, 6, 15, 20, -6, 6, B.AIR);
    r.fill(-6, 6, 10, 14, -6, 6, B.WATER);
    r.fill(0, 6, 5, 6, 0, 0, B.AIR);
    r.dig(0, 7, 0);
    r.fill(0, 0, 7, 9, 0, 0, B.AIR);
    r.dig(0, 9, 0);
    r.sim.settle();
    expect(isSource(r.get(2, 5, 0))).toBe(true);
    expect(r.get(3, 5, 0)).toBe(B.AIR);
  });
});
