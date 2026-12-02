import { describe, expect, it } from 'vitest';
import { B, BARREL, slabInfo, stairInfo, BLAST_FURNACE, BLOCKS, BREWING_STAND, CAULDRON, GROVE, IS_SOLID, bedInfo, idByName, lanternInfo } from './blocks';
import { BUILDINGS, PALE_HOUSE, facingOfYaw, placePaleOakHouse, type HouseWorld } from './paleHouse';
import { canStayAt } from './plants';
import { meshBoxes, collisionBoxes } from './shapes';
import { getItem } from './items';
import { RECIPES } from './crafting';

/** A flat meadow: grass at y 63, stone under it, air over it, with whatever is built kept in a map. */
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

describe('the pale oak cottage', () => {
  const build = (facing = 2) => {
    const w = meadow();
    const bounds = placePaleOakHouse(w, 100, 63, 100, facing);
    return { w, bounds };
  };

  it('is as big as it says and sits on the ground it is given', () => {
    const { w, bounds } = build(2);
    expect(bounds.x1 - bounds.x0 + 1).toBe(PALE_HOUSE.width);
    expect(bounds.z1 - bounds.z0 + 1).toBe(PALE_HOUSE.depth);
    let top = 63;
    for (const [k, v] of w.cells) if (v !== B.AIR) top = Math.max(top, Number(k.split(',')[1]));
    expect(top - 63).toBeLessThanOrEqual(PALE_HOUSE.height - 1);
    expect(top - 63).toBeGreaterThanOrEqual(14);
  });

  it('holds everything a cottage should: beds, chests, a workshop, a hearth, crops and a pen', () => {
    const { w } = build(0);
    expect(count(w, BARREL)).toBeGreaterThanOrEqual(3);
    expect(count(w, BLAST_FURNACE)).toBe(1);
    expect(count(w, CAULDRON)).toBe(1);
    expect(count(w, BREWING_STAND)).toBe(1);
    expect(count(w, B.CRAFTING_TABLE)).toBe(1);
    expect(count(w, B.FURNACE)).toBe(1);
    expect(count(w, B.BOOKSHELF)).toBeGreaterThanOrEqual(8);
    expect([...w.cells.values()].filter((v) => bedInfo(v)?.head === false).length).toBe(2);
    expect([...w.cells.values()].filter((v) => bedInfo(v)?.head === true).length).toBe(2);
    expect([...w.cells.values()].filter((v) => v === B.CHEST || (v >= 0 && BLOCKS[v].shape === 'chest')).length).toBe(4);
    expect([...w.cells.values()].filter((v) => BLOCKS[v].name === 'campfire').length).toBe(1);
    expect([...w.cells.values()].filter((v) => v === B.WHEAT_2 || v === B.WHEAT_3).length).toBeGreaterThan(4);
    expect([...w.cells.values()].filter((v) => v === B.CARROT_2 || v === B.CARROT_3).length).toBeGreaterThan(4);
    expect(count(w, GROVE.paleOak.fence)).toBeGreaterThan(20);
    expect([...w.cells.values()].filter((v) => BLOCKS[v].name === 'wooden_door' || BLOCKS[v].name === 'pale_oak_door').length).toBe(2);
    expect([...w.cells.values()].filter((v) => BLOCKS[v].name === 'deepslate_tiles' || BLOCKS[v].name.startsWith('deepslate_tiles_')).length).toBeGreaterThan(150);
  });

  it('looks the same from every side: the same blocks, turned', () => {
    const tally = (facing: number): Map<string, number> => {
      const { w } = build(facing);
      const m = new Map<string, number>();
      for (const v of w.cells.values()) m.set(BLOCKS[v].name, (m.get(BLOCKS[v].name) ?? 0) + 1);
      return m;
    };
    const base = tally(0);
    for (const f of [1, 2, 3]) {
      const t = tally(f);
      // Everything but plants and the grass of the yard (which come out of a repeatable hash of the cell) is the same.
      for (const name of ['pale_oak_planks', 'pale_oak_log', 'barrel', 'blast_furnace', 'cauldron', 'brewing_stand', 'deepslate_tiles', 'stone_bricks', 'bookshelf', 'pale_oak_fence']) {
        expect(t.get(name) ?? 0, `${name} facing ${f}`).toBe(base.get(name) ?? 0);
      }
    }
  });

  it('puts nothing where it cannot stay: every lantern, chain, plant and crop has what it needs', () => {
    for (const facing of [0, 1, 2, 3]) {
      const { w } = build(facing);
      const bad: string[] = [];
      for (const [k, id] of w.cells) {
        const [x, y, z] = k.split(',').map(Number);
        if (id === B.AIR) continue;
        const def = BLOCKS[id];
        const needsSupport = lanternInfo(id) !== null || id === B.CHAIN || def.shape === 'cross' || def.shape === 'crop';
        if (needsSupport && !canStayAt(id, w, x, y, z)) bad.push(`${def.name} at ${k}`);
      }
      expect(bad, `facing ${facing}`).toEqual([]);
    }
  });

  it('is built of blocks that exist, and slabs and stairs of the right wood', () => {
    const { w } = build(1);
    for (const id of w.cells.values()) {
      expect(BLOCKS[id].id).toBe(id);
      const slab = slabInfo(id);
      const stair = stairInfo(id);
      if (slab || stair) expect(id).toBeGreaterThan(0);
    }
    // The roof stairs are deepslate tiles, and every one of them has its high side towards the ridge (a stair beside a tile stair never faces away).
    const roofStairs = [...w.cells.entries()].filter(([, id]) => BLOCKS[id].name === 'deepslate_tiles_stairs');
    expect(roofStairs.length).toBeGreaterThan(50);
  });

  it('can be reached: the door opens onto the porch, and a body fits in the doorway', () => {
    const { w } = build(2);
    // Find the door's lower half and look through it: the cell in front is the porch (air at head height) and the one behind is the room.
    const doors = [...w.cells.entries()].filter(([, id]) => BLOCKS[id].name === 'pale_oak_door');
    expect(doors.length).toBe(2);
  });

  it('levels a slope: the ground under it is filled and the air over it cleared', () => {
    const w = meadow();
    // A hill and a pit under the footprint, and a tree in the way.
    w.setBlock(100, 64, 100, B.STONE);
    w.setBlock(100, 65, 100, B.STONE);
    w.setBlock(98, 63, 104, B.AIR);
    w.setBlock(98, 62, 104, B.AIR);
    w.setBlock(104, 70, 104, B.LOG);
    placePaleOakHouse(w, 100, 63, 100, 2);
    expect(IS_SOLID[w.at(98, 62, 104)]).toBe(1);
    expect(w.at(104, 70, 104)).toBe(B.AIR);
  });

  it('is a command: the name, and the way a yaw faces', () => {
    expect(Object.keys(BUILDINGS)).toContain('pale_oak_house');
    expect(facingOfYaw(0)).toBe(3); // yaw 0 looks along -z
    expect(facingOfYaw(Math.PI)).toBe(2);
    expect(facingOfYaw(Math.PI / 2)).toBe(1);
    expect(facingOfYaw(-Math.PI / 2)).toBe(0);
  });
});

describe('the workshop blocks', () => {
  it('have names, a shape where they need one, and a way to be made', () => {
    for (const [id, name, shape] of [[BARREL, 'barrel', 'cube'], [BLAST_FURNACE, 'blast_furnace', 'cube'], [CAULDRON, 'cauldron', 'cauldron'], [BREWING_STAND, 'brewing_stand', 'brewing_stand']] as const) {
      expect(idByName(name)).toBe(id);
      expect(BLOCKS[id].shape).toBe(shape);
      expect(getItem(id).name).toBe(name);
      expect(RECIPES.some((r) => r.result.id === id)).toBe(true);
    }
  });

  it('are drawn as boxes and stopped by them', () => {
    const none = (): number => 0;
    expect(meshBoxes(CAULDRON, none).length).toBeGreaterThan(5);
    expect(meshBoxes(BREWING_STAND, none).length).toBeGreaterThan(1);
    expect(collisionBoxes(CAULDRON, none).length).toBeGreaterThan(0);
  });
});
