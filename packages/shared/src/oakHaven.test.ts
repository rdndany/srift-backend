import { describe, expect, it } from 'vitest';
import { B, BARREL, GROVE, BEEHIVE, BLOCKS, BREWING_STAND, CAULDRON, END_ROD, FLETCHING_TABLE, IS_SOLID, LOOM, SMITHING_TABLE, STONECUTTER, bedInfo, isChest } from './blocks';
import { OAK_HAVEN, placeOakHaven } from './oakHaven';
import { BUILDINGS, type HouseWorld } from './paleHouse';
import { canStayAt } from './plants';
import { RECIPES } from './crafting';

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

describe('Oak Haven', () => {
  const build = (facing = 2) => {
    const w = meadow();
    const bounds = placeOakHaven(w, 100, 63, 100, facing);
    return { w, bounds };
  };

  it('is a /build target', () => {
    expect(BUILDINGS.oak_haven).toBeDefined();
  });

  it('covers the lot it says and nothing wider', () => {
    const { bounds } = build();
    const width = OAK_HAVEN.c1 - OAK_HAVEN.c0 + 1;
    const depth = OAK_HAVEN.r1 - OAK_HAVEN.r0 + 1;
    expect(bounds.x1 - bounds.x0 + 1 === width || bounds.x1 - bounds.x0 + 1 === depth).toBe(true);
  });

  it('is made of the village palette (pale oak walls, deepslate tile roof) and the blocks the guide names', () => {
    const { w } = build();
    expect(count(w, GROVE.paleOak.planks)).toBeGreaterThan(300);
    expect(countNamed(w, 'deepslate_tiles_stairs')).toBeGreaterThan(100);
    expect(countNamed(w, 'deepslate_tiles_slab')).toBeGreaterThanOrEqual(11);
    expect(countNamed(w, 'stripped_pale_oak_log')).toBeGreaterThan(40);
    // the same exterior as the two pale oak houses: no yellow oak and no deepslate brick left on the outside
    expect(count(w, B.PLANKS)).toBe(0);
    expect(countNamed(w, 'deepslate_bricks_stairs')).toBe(0);
    expect(countNamed(w, 'quartz_stairs')).toBe(6);
    expect(countNamed(w, 'spruce_door')).toBe(4);
    expect(countNamed(w, 'pink_carpet')).toBe(7);
    expect(count(w, END_ROD)).toBe(2);
    expect(count(w, BARREL)).toBe(3);
    for (const id of [BEEHIVE, FLETCHING_TABLE, LOOM, SMITHING_TABLE, STONECUTTER, CAULDRON, BREWING_STAND, B.CRAFTING_TABLE, B.GRINDSTONE]) {
      expect(count(w, id), BLOCKS[id].name).toBe(1);
    }
    expect([...w.cells.values()].filter((id) => bedInfo(id)).length).toBe(2);
    expect([...w.cells.values()].filter((id) => isChest(id)).length).toBe(42);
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
        const shape = BLOCKS[id].shape;
        if (shape === 'cross' || shape === 'crop' || shape === 'lantern' || shape === 'pot') {
          const [x, y, z] = k.split(',').map(Number);
          if (!canStayAt(id, w, x, y, z)) bad.push(`${BLOCKS[id].name}@${k}`);
        }
      }
      expect(bad.slice(0, 8)).toEqual([]);
    }
  });

  it('has doors you can walk through and a floor to walk on', () => {
    const { w } = build(2);
    expect(countNamed(w, 'spruce_door')).toBe(4);
    // facing +z: the garden gate is two blocks ahead of (100, 100); the floor stands one block above the grass
    expect(IS_SOLID[w.at(100, 64, 107)]).toBe(1);
  });

  it('has recipes for the blocks it adds', () => {
    for (const id of [BEEHIVE, FLETCHING_TABLE, END_ROD]) expect(RECIPES.some((r) => r.result.id === id), BLOCKS[id].name).toBe(true);
  });
});
