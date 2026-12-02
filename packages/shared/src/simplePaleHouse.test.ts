import { describe, expect, it } from 'vitest';
import { B, BARREL, BLAST_FURNACE, BLOCKS, BREWING_STAND, CAULDRON, COMPOSTER, GROVE, IS_SOLID, LECTERN, LOOM, SCAFFOLDING, SMITHING_TABLE, SMOKER, STONECUTTER, bedInfo, idByName } from './blocks';
import { BUILDINGS, type HouseWorld } from './paleHouse';
import { placeSimplePaleOakHouse, SIMPLE_PALE_HOUSE } from './simplePaleHouse';
import { RECIPES } from './crafting';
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
const count = (w: { cells: Map<string, number> }, id: number): number => [...w.cells.values()].filter((v) => v === id).length;
const countNamed = (w: { cells: Map<string, number> }, name: string): number => [...w.cells.values()].filter((v) => BLOCKS[v].name === name).length;

describe('the simple pale oak house', () => {
  const build = (facing = 2) => {
    const w = meadow();
    const bounds = placeSimplePaleOakHouse(w, 100, 63, 100, facing);
    return { w, bounds };
  };

  it('is a /build target', () => {
    expect(BUILDINGS.simple_pale_oak_house).toBeDefined();
  });

  it('covers the lot it says and nothing wider', () => {
    const { bounds } = build();
    const width = SIMPLE_PALE_HOUSE.c1 - SIMPLE_PALE_HOUSE.c0 + 1;
    const depth = SIMPLE_PALE_HOUSE.r1 - SIMPLE_PALE_HOUSE.r0 + 1;
    expect(bounds.x1 - bounds.x0 + 1 === width || bounds.x1 - bounds.x0 + 1 === depth).toBe(true);
  });

  it('is made of the blocks the guide names', () => {
    const { w } = build();
    expect(count(w, GROVE.paleOak.strippedLog)).toBeGreaterThan(100);
    expect(count(w, GROVE.paleOak.planks)).toBeGreaterThan(20);
    expect(countNamed(w, 'deepslate_tiles_stairs')).toBeGreaterThan(40);
    expect(count(w, B.STONE_BRICKS)).toBeGreaterThan(10);
    expect(count(w, B.WATER)).toBeGreaterThanOrEqual(5);
    expect(count(w, B.FARMLAND)).toBeGreaterThan(15);
    expect(count(w, B.MOSS_BLOCK)).toBe(10);
    for (const id of [BARREL, BLAST_FURNACE, CAULDRON, BREWING_STAND, SMOKER, LOOM, SMITHING_TABLE, STONECUTTER, COMPOSTER, SCAFFOLDING, LECTERN, B.CRAFTING_TABLE, B.FURNACE, B.GRINDSTONE]) {
      expect(count(w, id), BLOCKS[id].name).toBeGreaterThanOrEqual(1);
    }
    expect([...w.cells.values()].filter((id) => bedInfo(id)).length).toBe(2);
  });

  it('builds the same house whichever way you face', () => {
    const sig = (facing: number) => {
      const { w } = build(facing);
      const names = new Map<string, number>();
      for (const v of w.cells.values()) names.set(BLOCKS[v].name, (names.get(BLOCKS[v].name) ?? 0) + 1);
      return JSON.stringify([...names.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    };
    const a = sig(0);
    for (const f of [1, 2, 3]) expect(sig(f)).toBe(a);
  });

  it('leaves nothing hanging in the air that needs a support', () => {
    for (const facing of [0, 1, 2, 3]) {
      const { w } = build(facing);
      const bad: string[] = [];
      for (const [k, id] of w.cells) {
        if (BLOCKS[id].shape === 'cross' || BLOCKS[id].shape === 'crop' || BLOCKS[id].shape === 'lantern') {
          const [x, y, z] = k.split(',').map(Number);
          if (!canStayAt(id, w, x, y, z)) bad.push(`${BLOCKS[id].name}@${k}`);
        }
      }
      expect(bad.slice(0, 8)).toEqual([]);
    }
  });

  it('has a door you can walk through and a floor to walk on', () => {
    const { w } = build(2);
    // facing +z: the front is towards -z... the door is two blocks of stairs-free air above the floor on the front wall
    let doors = 0;
    for (const [, id] of w.cells) if (BLOCKS[id].name === 'pale_oak_door') doors++;
    expect(doors).toBe(4);
    expect(IS_SOLID[w.at(100, 63, 90)]).toBe(1);
  });

  it('can be crafted: every new workstation has a recipe', () => {
    for (const id of [SMOKER, LOOM, SMITHING_TABLE, STONECUTTER, COMPOSTER, SCAFFOLDING, LECTERN]) {
      expect(RECIPES.some((r) => r.result.id === id), BLOCKS[id].name).toBe(true);
    }
  });
});
