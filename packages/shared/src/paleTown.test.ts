import { describe, expect, it } from 'vitest';
import { B, BLOCKS, GROVE, IS_SOLID, doorInfo, isChest } from './blocks';
import { BUILDINGS, type HouseWorld } from './paleHouse';
import { PALE_TOWN, placePaleTown } from './paleTown';
import { canStayAt } from './plants';

function meadow(): HouseWorld & { cells: Map<string, number>; at(x: number, y: number, z: number): number } {
  const cells = new Map<string, number>();
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const at = (x: number, y: number, z: number): number => {
    const v = cells.get(key(x, y, z));
    if (v !== undefined) return v;
    return y > 63 ? B.AIR : y === 63 ? B.GRASS : B.STONE;
  };
  return { cells, at, getBlock: at, setBlock: (x, y, z, id) => void cells.set(key(x, y, z), id) };
}
const countNamed = (w: { cells: Map<string, number> }, name: string): number => [...w.cells.values()].filter((v) => BLOCKS[v].name === name).length;

describe('Pale Town', () => {
  const build = (facing = 3) => {
    const w = meadow();
    const bounds = placePaleTown(w, 0, 63, 0, facing);
    return { w, bounds };
  };

  it('is a /build target', () => {
    expect(BUILDINGS.pale_town).toBeDefined();
  });

  it('keeps the houses, the shops and the stalls apart: nothing stands in the lanes between them', () => {
    const { w } = build(3);
    // plan z is world z + 70 here (facing -z, the plaza 70 ahead); the lanes: between the Starter House (x -36..-18) and the Flower Shop (x -15..-9, its roof one wider each side)
    // on the street's north side, and the lamp posts that stand about them
    const solidAt = (px: number, pz: number): number => {
      let n = 0;
      for (let y = 64; y <= 70; y++) if (IS_SOLID[w.at(px, y, pz - 70)] === 1) n++;
      return n;
    };
    for (let pz = -9; pz <= -6; pz++) for (const px of [-17]) expect(solidAt(px, pz), `lane at plan ${px},${pz}`).toBe(0);
    // every lamp post of the plaza and the street stands clear of whatever is near it: a free block between its head and anything else
    const lamps: [number, number][] = [[-4, -8], [4, -8], [-4, 8], [4, 8]];
    for (const lx of [-60, -30, 30, 60]) lamps.push([lx, -3], [lx, 3]);
    for (const [lx, lz] of lamps) {
      // the head is the post and its two arms along x; the cells touching it must be free of anything solid
      for (let pz = lz - 1; pz <= lz + 1; pz++) {
        for (let px = lx - 2; px <= lx + 2; px++) {
          if (pz === lz && Math.abs(px - lx) <= 1) continue;
          for (let y = 66; y <= 72; y++) expect(IS_SOLID[w.at(px, y, pz - 70)], `plan ${px},${pz} y${y} beside the lamp at ${lx},${lz}`).not.toBe(1);
        }
      }
    }
  });

  it('lies in front of you and covers its plan', () => {
    const { bounds } = build(3);
    expect(bounds.x1 - bounds.x0 + 1).toBe(PALE_TOWN.halfX * 2);
    expect(bounds.z1 - bounds.z0 + 1).toBe(PALE_TOWN.halfZ * 2);
    // facing north (-z): the town starts ahead of you, so all of it is at negative z
    expect(bounds.z1).toBeLessThan(0);
  });

  it('has the three finished houses and the pale village palette', () => {
    const { w } = build();
    // Oak Haven: 42 chests; the other two houses add their own
    expect([...w.cells.values()].filter((id) => isChest(id)).length).toBeGreaterThanOrEqual(42);
    expect(countNamed(w, 'deepslate_tiles_stairs')).toBeGreaterThan(600);
    expect([...w.cells.values()].filter((id) => id === GROVE.paleOak.planks).length).toBeGreaterThan(1200);
    expect(countNamed(w, 'pale_oak_door')).toBeGreaterThanOrEqual(6);
    expect(countNamed(w, 'water')).toBeGreaterThan(30);
    expect(countNamed(w, 'farmland')).toBeGreaterThan(100);
  });

  it('has the wbuilds.app decorations', () => {
    const { w } = build();
    // medieval lamp posts (anvil under a lantern), old fashioned lamps, the bell, the clock tower, the fountains, the windmill's sails
    expect(countNamed(w, 'anvil')).toBeGreaterThanOrEqual(12);
    expect(countNamed(w, 'gold_block')).toBeGreaterThanOrEqual(1);
    expect(countNamed(w, 'light_blue_stained_glass')).toBeGreaterThanOrEqual(40);
    expect(countNamed(w, 'end_rod')).toBeGreaterThanOrEqual(1);
    expect(countNamed(w, 'smooth_sandstone')).toBeGreaterThanOrEqual(50);
    expect(countNamed(w, 'ladder')).toBeGreaterThanOrEqual(19);
    expect(countNamed(w, 'cauldron')).toBeGreaterThanOrEqual(3);
    expect(countNamed(w, 'azalea_leaves')).toBeGreaterThanOrEqual(4);
    expect(countNamed(w, 'spruce_trapdoor')).toBeGreaterThan(40);
    expect(countNamed(w, 'potted_rose')).toBeGreaterThan(0);
  });

  it('has an Undercroft: a cellar house, a stair down to a furnished hall, and a sealed cave', () => {
    const { w } = build(3); // facing north: plan (x, z) is world (x, z - 70), the grass at y = 63
    const pos = (px: number, dy: number, pz: number): [number, number, number] => [px, 63 + dy, pz - 70];
    const flood = (from: [number, number, number], through: (id: number) => boolean): Set<string> => {
      const seen = new Set<string>([from.join(',')]);
      const queue = [from];
      for (let i = 0; i < queue.length && i < 60000; i++) {
        const [x, y, z] = queue[i];
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
          const n: [number, number, number] = [x + dx, y + dy, z + dz];
          const k = n.join(',');
          if (!seen.has(k) && through(w.at(...n))) {
            seen.add(k);
            queue.push(n);
          }
        }
      }
      return seen;
    };
    // sealed: with the door shut, the air of the cellar house, the stair, the hall and the cavern reaches nothing else underground
    const sealed = flood(pos(-57, -13, -27), (id) => !IS_SOLID[id]);
    expect(sealed.size).toBeGreaterThan(1500);
    expect(sealed.size).toBeLessThan(6000);
    for (const k of sealed) {
      const [x, y, z] = k.split(',').map(Number);
      if (y < 63) {
        expect(x >= -68 && x <= -31 && z + 70 >= -53 && z + 70 <= -20, `air outside the cave at ${k}`).toBe(true);
      }
    }
    // and with the door open you can walk from the hall out into the town
    const open = flood(pos(-57, -13, -27), (id) => !IS_SOLID[id] || doorInfo(id) !== null);
    expect(open.has(pos(-20, 2, -27).join(','))).toBe(true);
    // the hall is lived in
    expect(countNamed(w, 'enchanting_table')).toBeGreaterThanOrEqual(1);
    expect(countNamed(w, 'bookshelf')).toBeGreaterThanOrEqual(15);
    expect(countNamed(w, 'red_wool')).toBeGreaterThanOrEqual(40);
    expect(countNamed(w, 'blast_furnace')).toBeGreaterThanOrEqual(1);
  });

  it('is the same town whichever way you face', () => {
    const sig = (facing: number) => {
      const { w } = build(facing);
      const names = new Map<string, number>();
      // the buildings, paths and farm are the same whichever way the plan is turned; the scatter of wild plants can differ by a block at the edges
      for (const v of w.cells.values()) {
        const shape = BLOCKS[v].shape;
        if (shape === 'cross' || shape === 'crop' || /leaves|_log$|^log$/.test(BLOCKS[v].name) || ['grass', 'tall_grass', 'coarse_dirt'].includes(BLOCKS[v].name)) continue;
        names.set(BLOCKS[v].name, (names.get(BLOCKS[v].name) ?? 0) + 1);
      }
      return JSON.stringify([...names.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    };
    const a = sig(0);
    for (const f of [1, 2, 3]) expect(sig(f)).toBe(a);
  });

  it('leaves nothing hanging in the air that needs a support', () => {
    for (const facing of [0, 3]) {
      const { w } = build(facing);
      const bad: string[] = [];
      for (const [k, id] of w.cells) {
        const shape = BLOCKS[id].shape;
        if (shape === 'cross' || shape === 'crop' || shape === 'lantern' || shape === 'pot') {
          const [x, y, z] = k.split(',').map(Number);
          if (!canStayAt(id, w, x, y, z)) bad.push(`${BLOCKS[id].name} at ${k}`);
        }
      }
      expect(bad.slice(0, 5)).toEqual([]);
    }
  });
});
