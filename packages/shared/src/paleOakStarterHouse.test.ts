import { describe, expect, it } from 'vitest';
import { B, BARREL, BLAST_FURNACE, BLOCKS, BREWING_STAND, CAULDRON, GROVE, IS_SOLID, SCAFFOLDING, SMITHING_TABLE, SMOKER, STONECUTTER, bedInfo, isChest } from './blocks';
import { BUILDINGS, type HouseWorld } from './paleHouse';
import { PALE_OAK_STARTER_HOUSE, placePaleOakStarterHouse } from './paleOakStarterHouse';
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

describe('the pale oak starter house', () => {
  const build = (facing = 2) => {
    const w = meadow();
    const bounds = placePaleOakStarterHouse(w, 100, 63, 100, facing);
    return { w, bounds };
  };

  it('is a /build target', () => {
    expect(BUILDINGS.pale_oak_starter_house).toBeDefined();
  });

  it('covers the lot it says and nothing wider', () => {
    const { bounds } = build();
    const width = PALE_OAK_STARTER_HOUSE.c1 - PALE_OAK_STARTER_HOUSE.c0 + 1;
    const depth = PALE_OAK_STARTER_HOUSE.r1 - PALE_OAK_STARTER_HOUSE.r0 + 1;
    expect(bounds.x1 - bounds.x0 + 1 === width || bounds.x1 - bounds.x0 + 1 === depth).toBe(true);
  });

  it('is made of the blocks the guide names', () => {
    const { w } = build();
    const P = GROVE.paleOak;
    // the deck: 120 planks inside, 46 in the ring, seven of them swapped for planters
    expect(count(w, P.planks)).toBe(166 - 7);
    expect(count(w, P.log)).toBeGreaterThan(50);
    expect(count(w, P.strippedLog)).toBe(16);
    expect(countNamed(w, 'deepslate_tiles_stairs')).toBeGreaterThan(20);
    expect(countNamed(w, 'deepslate_tiles_slab')).toBeGreaterThanOrEqual(30);
    expect(countNamed(w, 'campfire')).toBe(4);
    expect(countNamed(w, 'andesite')).toBe(40);
    expect(countNamed(w, 'andesite_wall')).toBe(6);
    expect(countNamed(w, 'diorite_wall')).toBe(2);
    expect(countNamed(w, 'spruce_trapdoor')).toBe(9);
    expect(countNamed(w, 'barrel')).toBe(1 + 6);
    expect(countNamed(w, 'blast_furnace')).toBe(2);
    expect(countNamed(w, 'smoker')).toBe(2);
    expect(countNamed(w, 'black_carpet')).toBe(2);
    for (const id of [BREWING_STAND, CAULDRON, SCAFFOLDING, SMITHING_TABLE, STONECUTTER, B.GRINDSTONE, B.ANVIL, B.FURNACE]) {
      expect(count(w, id), BLOCKS[id].name).toBeGreaterThanOrEqual(1);
    }
    expect(count(w, BARREL)).toBe(7);
    expect(count(w, BLAST_FURNACE) + count(w, SMOKER)).toBe(4);
    expect([...w.cells.values()].filter((id) => bedInfo(id)).length).toBe(2);
    expect([...w.cells.values()].filter((id) => isChest(id)).length).toBe(4);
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
    expect(countNamed(w, 'pale_oak_door')).toBe(2);
    // facing +z: the front step is two blocks ahead of (100, 100); the deck stands one block above the grass
    expect(IS_SOLID[w.at(100, 64, 107)]).toBe(1);
  });
});
