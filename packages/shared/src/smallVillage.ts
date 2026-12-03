import { B, BED_DIRS, BLOCKS, IS_SOLID, JOINERY, doorId, idByName, pillarFor } from './blocks';
import type { HouseWorld } from './paleHouse';
import { castleBlock } from './survivalCastle2';
import { SMALL_VILLAGE_CELLS, SMALL_VILLAGE_EXTENT, SMALL_VILLAGE_PALETTE } from './smallVillageCells';

/**
 * "Small Village": a walled village of 50 x 50 blocks after the wbuilds.app guide "Survival City" (b631): a stone brick wall with oak
 * log pillars round the lot and a spruce gate arch on the west, east and south sides; paths that run to a ring of path round a small pond;
 * and, set about it, a windmill, two small houses with a chicken yard, a two-storey cobblestone house, a thatched barn, a wheat field with a
 * pen, a field of crops, an animal pen and two market stalls under striped awnings. The block list in `smallVillageCells.ts` is read off the
 * guide's steps and pictures (the scripts that wrote it check, step range by step range, that the blocks of the guide's own material list are
 * used exactly as often wherever the pictures made the plan certain), and is turned into game blocks here.
 *
 * The plan: x runs west to east, z north to south and y is the height above the grass layer (y -1 is the grass layer itself, y 0 the first
 * layer above it).
 */
export const SMALL_VILLAGE = { ...SMALL_VILLAGE_EXTENT, height: SMALL_VILLAGE_EXTENT.y1 + 3 } as const;

/** What the guide builds with a block the game does not have, and what it is built with here. */
export const SMALL_VILLAGE_STAND_INS = [
  'crimson / warped trapdoors and stairs (the stall awnings) -> red and cyan wool slabs and stairs',
  'pale oak / bamboo trapdoors (the second stall awning) -> pale oak / bamboo slabs',
  'dirt path -> sandstone, so the paths stay the same sandy yellow as in the guide',
  'items, buttons, mobs and the dripleaf are only decoration and are left out',
] as const;

interface Dirs {
  E: number;
  W: number;
  S: number;
  N: number;
}

const RENAMED: Record<string, string> = {
  oak_planks: 'planks',
  oak_stairs: 'wooden_stairs',
  oak_slab: 'wooden_slab',
  oak_fence: 'fence',
  oak_leaves: 'leaves',
  crimson_stairs: 'red_wool_stairs',
  warped_stairs: 'cyan_wool_stairs',
  crimson_trapdoor: 'red_wool_slab',
  warped_trapdoor: 'cyan_wool_slab',
  pale_oak_trapdoor: 'pale_oak_slab',
  bamboo_trapdoor: 'bamboo_slab',
  carrots: 'carrot',
  potatoes: 'potato',
  beetroots: 'beetroot',
  dirt_path: 'sandstone',
};

/** Items the game cannot show as blocks. */
const LEFT_OUT = new Set(['item_frame', 'stone_button']);

/** Marks a cell that is cleared to air (the pond is dug out of the ground layer). */
const DIG = -1;

/** The game block for a palette entry, or `DIG` for air. */
export function villageBlock(entry: string, d: Dirs): number {
  const [name, rest] = entry.split('|');
  const p: Record<string, string> = {};
  if (rest) for (const kv of rest.split(';')) p[kv.split('=')[0]] = kv.split('=')[1];
  const dir = (c: string): number => ({ n: d.N, e: d.E, s: d.S, w: d.W })[c] ?? d.S;
  if (name === 'air') return DIG;
  if (LEFT_OUT.has(name)) return 0;
  if (name === 'oak_log') {
    const id = idByName('log');
    if (!id) throw new Error('small village: no block named log');
    if (!p.axis || p.axis === 'y') return id;
    const a = p.axis === 'x' ? d.E : d.N;
    return pillarFor(id, a < 2 ? 1 : 0, 0, a < 2 ? 0 : 1);
  }
  if (name === 'oak_fence_gate') {
    const id = idByName('fence_gate');
    if (!id) throw new Error('small village: no block named fence_gate');
    return id + (p.open === 'true' ? 2 : 0) + (dir(p.facing ?? 's') >> 1);
  }
  if (name === 'oak_door' || name === 'oak_door_upper') {
    const kind = JOINERY.woods.find((x) => x.spec.name === 'oak')?.kind ?? 0;
    return doorId(name === 'oak_door_upper', p.open === 'true', dir(p.facing ?? 's'), kind);
  }
  const renamed = RENAMED[name];
  if (renamed) {
    const rid = idByName(renamed);
    if (!rid) throw new Error(`small village: no block named ${renamed}`);
    if (renamed.endsWith('_stairs')) return rid + (p.half === 'top' ? 4 : 0) + (dir(p.facing ?? 's') ^ 1);
    if (renamed.endsWith('_slab')) return rid + (p.type === 'top' ? 1 : 0);
    return rid;
  }
  return castleBlock(entry, d);
}

const SOLID_SHAPES = new Set(['cube', 'slab', 'stair', 'fence', 'wall', 'chest', 'table', 'cauldron', 'brewing_stand', 'cake']);
function goesLate(id: number): boolean {
  return IS_SOLID[id] !== 1 || !SOLID_SHAPES.has(BLOCKS[id].shape);
}

/** The plan cell the village is anchored on: the middle of the south gate. */
const ANCHOR_X = 24;
const ANCHOR_Z = 49;

/**
 * Sets the village down in front of you: `facing` is the way you look (0 = +x, 1 = -x, 2 = +z, 3 = -z); the village's south gate turns to
 * you and lies two blocks ahead of (x, z), the rest of the village stretches away from you. The ground layer stands on `groundY`; the ground
 * under the lot is levelled first and the air above it cleared.
 */
export function placeSmallVillage(world: HouseWorld, x: number, groundY: number, z: number, facing: number): { x0: number; z0: number; x1: number; z1: number } {
  const f = facing & 3;
  const right = [2, 3, 1, 0][f];
  const d: Dirs = { E: right, W: right ^ 1, S: f ^ 1, N: f };
  const [rx, rz] = BED_DIRS[right];
  const [fx, fz] = BED_DIRS[f];
  const toWorld = (c: number, r: number): [number, number] => [x + 2 * fx + (c - ANCHOR_X) * rx + (ANCHOR_Z - r) * fx, z + 2 * fz + (c - ANCHOR_X) * rz + (ANCHOR_Z - r) * fz];
  const ids = SMALL_VILLAGE_PALETTE.map((e) => villageBlock(e, d));
  const cells = new Map<string, { x: number; y: number; z: number; id: number }>();
  const c = SMALL_VILLAGE_CELLS;
  for (let i = 0; i < c.length; i += 4) {
    const [wx, wz] = toWorld(c[i], c[i + 2]);
    cells.set(`${wx},${c[i + 1]},${wz}`, { x: wx, y: groundY + c[i + 1] + 1, z: wz, id: ids[c[i + 3]] });
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const e = SMALL_VILLAGE_EXTENT;
  for (let r = e.z0 - 1; r <= e.z1 + 1; r++) {
    for (let cc = e.x0 - 1; cc <= e.x1 + 1; cc++) {
      const [wx, wz] = toWorld(cc, r);
      x0 = Math.min(x0, wx);
      x1 = Math.max(x1, wx);
      z0 = Math.min(z0, wz);
      z1 = Math.max(z1, wz);
      for (let y = groundY + SMALL_VILLAGE.height; y > groundY; y--) if (world.getBlock(wx, y, wz) !== B.AIR) world.setBlock(wx, y, wz, B.AIR);
      for (let y = groundY - 1; y >= groundY - 6; y--) {
        if (IS_SOLID[world.getBlock(wx, y, wz)] === 1) break;
        world.setBlock(wx, y, wz, y === groundY - 1 ? B.DIRT : B.STONE);
      }
      world.setBlock(wx, groundY, wz, B.GRASS);
    }
  }
  const all = [...cells.values()];
  for (const w of all) if (w.id === DIG) world.setBlock(w.x, w.y, w.z, B.AIR);
  for (const w of all) if (w.id > 0 && !goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  for (const w of all) if (w.id > 0 && goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  return { x0, z0, x1, z1 };
}
