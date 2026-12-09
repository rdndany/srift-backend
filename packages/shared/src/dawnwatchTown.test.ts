import { describe, expect, it } from 'vitest';
import { ADVENTURE_SEED, DAWNWATCH_COURT, HUB_HALF, IS_SOLID, NPCS, SPAWN_SIZE, SPAWN_X0, SPAWN_Z0, WORKSHOPS, YARD, HeadlessWorld, makeGenerator, type AdventureWorldGenerator } from './index';
import { SQUARE, TOWN_LAMPS, TOWN_LOTS, TOWN_NPC_SPOTS, TOWN_STREETS, lotRect } from './dawnwatchTown';

const gen = makeGenerator(ADVENTURE_SEED, 'adventure') as AdventureWorldGenerator;
const world = new HeadlessWorld(gen);
const gy = gen.hubY;

type Rect = { x0: number; z0: number; x1: number; z1: number };
const grow = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, z0: r.z0 - m, x1: r.x1 + m, z1: r.z1 + m });
const meets = (a: Rect, b: Rect): boolean => a.x0 <= b.x1 && b.x0 <= a.x1 && a.z0 <= b.z1 && b.z0 <= a.z1;
const inside = (r: Rect, x: number, z: number): boolean => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

/** The castle (its walls, its porch and its towers), the Landing, the wheel court, the training yard and the workshop: nothing of the town may stand on them. */
const KEEP_CLEAR: Record<string, Rect> = {
  castle: { x0: -17, z0: -18, x1: 14, z1: 15 },
  landing: { x0: SPAWN_X0, z0: SPAWN_Z0, x1: SPAWN_X0 + SPAWN_SIZE - 1, z1: SPAWN_Z0 + SPAWN_SIZE - 1 },
  court: { x0: DAWNWATCH_COURT.x0, z0: DAWNWATCH_COURT.z0, x1: DAWNWATCH_COURT.x1, z1: DAWNWATCH_COURT.z1 },
  yard: { ...YARD },
  workshop: { x0: WORKSHOPS.dawnwatch.x0 - 2, z0: WORKSHOPS.dawnwatch.zb - 1, x1: WORKSHOPS.dawnwatch.x0 + 9, z1: WORKSHOPS.dawnwatch.zb + 3 },
};

const townPeople = ['tobin', 'hilda', 'garrick', 'fenna', 'lysa', 'auctioneer', 'stashkeeper', 'ilse'];

describe('the town of Dawnwatch round the castle', () => {
  it('keeps only two people in the castle yard: the Elder and the Captain', () => {
    const inYard = NPCS.filter((n) => !n.place && !n.dungeon && !n.isle && inside(KEEP_CLEAR.castle, n.x, n.z)).map((n) => n.id);
    expect(inYard.sort()).toEqual(['maren', 'varro']);
    for (const id of townPeople) {
      const n = NPCS.find((x) => x.id === id)!;
      expect(inside(KEEP_CLEAR.castle, n.x, n.z), `${id} is outside the castle`).toBe(false);
      expect(n.x).toBe(TOWN_NPC_SPOTS[id].x);
      expect(n.z).toBe(TOWN_NPC_SPOTS[id].z);
    }
  });

  it('gives each of the eight a place of their own, and each lot with a person is a building, a tower or a stall', () => {
    expect(TOWN_LOTS.filter((l) => l.npc).map((l) => l.npc).sort()).toEqual([...townPeople].sort());
    expect(TOWN_LOTS.length).toBeGreaterThanOrEqual(12);
    expect(TOWN_LOTS.filter((l) => l.kind === 'farm').length).toBeGreaterThanOrEqual(2);
  });

  it('builds on free ground: nothing runs into the castle, the Landing, the court, the yard, the workshop, a street or another building', () => {
    const lots = TOWN_LOTS.map((l) => ({ l, r: lotRect(l) }));
    for (const { l, r } of lots) {
      const name = `${l.kind} at ${l.x0},${l.z0}`;
      for (const [what, area] of Object.entries(KEEP_CLEAR)) expect(meets(grow(r, 1), area), `${name} against the ${what}`).toBe(false);
      for (const s of TOWN_STREETS) expect(meets(r, s), `${name} against a street`).toBe(false);
      expect(meets(r, grow({ x0: SQUARE.x, z0: SQUARE.z, x1: SQUARE.x, z1: SQUARE.z }, SQUARE.half)), `${name} against the Square`).toBe(false);
      expect(r.x0).toBeGreaterThanOrEqual(-HUB_HALF + 1);
      expect(r.x1).toBeLessThan(HUB_HALF - 2);
      expect(r.z0).toBeGreaterThanOrEqual(-HUB_HALF + 1);
      expect(r.z1).toBeLessThan(HUB_HALF - 2);
    }
    for (let a = 0; a < lots.length; a++) {
      for (let b = a + 1; b < lots.length; b++) expect(meets(grow(lots[a].r, 1), lots[b].r), `lot ${a} against lot ${b}`).toBe(false);
    }
    for (const s of TOWN_STREETS) for (const [what, area] of Object.entries(KEEP_CLEAR)) if (what !== 'landing') expect(meets(s, area), `a street against the ${what}`).toBe(false);
  });

  it('puts the lamps where they block nobody', () => {
    const spots = Object.values(TOWN_NPC_SPOTS).map((s) => [Math.floor(s.x), Math.floor(s.z)]);
    for (const [x, z] of TOWN_LAMPS) {
      for (const l of TOWN_LOTS) expect(inside(lotRect(l), x, z), `lamp ${x},${z} against ${l.kind} at ${l.x0},${l.z0}`).toBe(false);
      for (const [px, pz] of spots) expect(x === px && z === pz, `lamp ${x},${z} on a person`).toBe(false);
      for (const [what, area] of Object.entries(KEEP_CLEAR)) expect(inside(area, x, z), `lamp ${x},${z} on the ${what}`).toBe(false);
    }
  });

  it('stands everybody on ground in front of the building they belong to, facing the street', () => {
    for (const l of TOWN_LOTS.filter((x) => x.npc)) {
      const s = TOWN_NPC_SPOTS[l.npc!];
      const x = Math.floor(s.x);
      const z = Math.floor(s.z);
      expect(IS_SOLID[world.getBlock(x, gy, z)], `${l.npc} has ground`).toBe(1);
      expect(IS_SOLID[world.getBlock(x, gy + 1, z)], `${l.npc} has room (feet)`).toBe(0);
      expect(IS_SOLID[world.getBlock(x, gy + 2, z)], `${l.npc} has room (head)`).toBe(0);
      // The cell ahead of them, the way they face, is open: they look at the street, not at a wall.
      const ax = x + Math.round(-Math.sin(s.yaw));
      const az = z + Math.round(-Math.cos(s.yaw));
      expect(IS_SOLID[world.getBlock(ax, gy + 1, az)], `${l.npc} faces a clear cell`).toBe(0);
      // And they stand within a few steps of their building (the stalls: inside it).
      const r = lotRect(l);
      expect(meets(grow(r, 3), { x0: x, z0: z, x1: x, z1: z }), `${l.npc} stands at their building`).toBe(true);
    }
  });

  it('can be walked to from the Landing: every person of the town is on a street that leads there', () => {
    const lo = { x0: -40, z0: -22, x1: 32, z1: 38 };
    const open = (x: number, z: number): boolean => inside(lo, x, z) && IS_SOLID[world.getBlock(x, gy, z)] === 1 && IS_SOLID[world.getBlock(x, gy + 1, z)] === 0 && IS_SOLID[world.getBlock(x, gy + 2, z)] === 0;
    const land = gen.landingFor(0);
    const start: [number, number] = [Math.floor(land.x), Math.floor(land.z)];
    const seen = new Set<string>([`${start[0]},${start[1]}`]);
    const queue: [number, number][] = [start];
    while (queue.length) {
      const [x, z] = queue.shift()!;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const nz = z + dz;
        const k = `${nx},${nz}`;
        if (seen.has(k) || !open(nx, nz)) continue;
        seen.add(k);
        queue.push([nx, nz]);
      }
    }
    for (const id of townPeople) {
      const s = TOWN_NPC_SPOTS[id];
      expect(seen.has(`${Math.floor(s.x)},${Math.floor(s.z)}`), `${id} can be reached on foot`).toBe(true);
    }
  });
});
