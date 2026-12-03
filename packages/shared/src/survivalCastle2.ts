import { B, BED_DIRS, BLOCKS, bedId, chestId, DRESS, IS_SOLID, JOINERY, doorId, idByName, ladderId, lanternId, pillarFor, signId, trapdoorId } from './blocks';
import type { HouseWorld } from './paleHouse';
import { SURVIVAL_CASTLE_2_CELLS, SURVIVAL_CASTLE_2_EXTENT, SURVIVAL_CASTLE_2_PALETTE } from './survivalCastle2Cells';

/**
 * "Survival Castle 2": the castle of the wbuilds.app guide of that name (713 steps): a round spired tower with a flower-box window on
 * every storey, an entrance porch, the stone and spruce hall, and the curtain wall round a courtyard. The block list in
 * `survivalCastle2Cells.ts` is read off the guide's pictures step by step (the scripts that wrote it check, step range by step range, that
 * every block of the guide's own material list is used exactly as often) and is turned into game blocks here.
 *
 * The plan: x runs west to east, z north to south and y is the height above the floor layer (y 0), which is one block above the grass.
 */
export const SURVIVAL_CASTLE_2 = { ...SURVIVAL_CASTLE_2_EXTENT, height: SURVIVAL_CASTLE_2_EXTENT.y1 + 3 } as const;

/** The directions of the castle's own four sides (indices into BED_DIRS), given how it is turned in the world. */
interface Dirs {
  E: number;
  W: number;
  S: number;
  N: number;
}

/** What the guide names that the game builds with a different block (or leaves out: items, mobs, hanging berries are only decoration). */
export const SURVIVAL_CASTLE_2_STAND_INS = [
  'spruce shelf -> an open spruce trapdoor lying flat against the wall (the window shutters)',
  'iron chain -> chain, deepslate tiles -> deepslate tiles, white wool -> white wool',
] as const;

const PLAIN: Record<string, string> = {
  white_wool: 'wool',
  deepslate_tile_wall: 'deepslate_tiles_wall',
  deepslate_tile_stairs: 'deepslate_tiles_stairs',
  deepslate_tile_slab: 'deepslate_tiles_slab',
  iron_chain: 'chain',
  sweet_berries: 'sweet_berry_bush',
  lilac: 'lavender',
  grass_block: 'grass',
  dirt_path: 'coarse_dirt',
  hay_block: 'golden_grass_block',
  oak_sapling: 'sapling',
};

/** Items, mobs and the few blocks the game does not have: they are left out of the build. */
const LEFT_OUT = new Set([
  'armor_stand', 'bell', 'bone_meal', 'decorated_pot', 'chiseled_bookshelf', 'item_frame', 'sea_pickle', 'cartography_table', 'ender_chest',
  'nether_wart', 'pig_spawn_egg', 'horse_spawn_egg', 'sheep_spawn_egg', 'zombie_head', 'diamond_sword', 'mace', 'netherite_axe',
  'flint_and_steel', 'water_bucket', 'potion', 'golden_boots', 'golden_chestplate', 'golden_helmet', 'golden_leggings', 'iron_boots',
  'iron_chestplate', 'iron_helmet', 'iron_leggings', 'glow_berries',
]);

const nameCache = new Map<string, number>();
function named(n: string): number {
  let id = nameCache.get(n);
  if (id === undefined) {
    id = idByName(PLAIN[n] ?? n);
    nameCache.set(n, id);
  }
  return id;
}

function parse(entry: string): { name: string; p: Record<string, string> } {
  const [name, rest] = entry.split('|');
  const p: Record<string, string> = {};
  if (rest) for (const kv of rest.split(';')) p[kv.split('=')[0]] = kv.split('=')[1];
  return { name, p };
}

/** The game block for a palette entry. `dir` turns the plan's compass letters (n, e, s, w) into BED_DIRS indices. */
export function castleBlock(entry: string, d: Dirs): number {
  const { name, p } = parse(entry);
  const dir = (c: string): number => ({ n: d.N, e: d.E, s: d.S, w: d.W })[c] ?? d.S;
  const wallSide = (c: string): number => dir(c) ^ 1; // a block that faces `c` is fixed to the wall on the other side
  if (LEFT_OUT.has(name)) return 0;
  if (name === 'wheat') return B.WHEAT_3;
  if (name === 'red_bed' || name === 'red_bed_upper') return bedId(name === 'red_bed_upper', dir(p.facing ?? 's'));
  if (name === 'chest') return chestId(dir(p.facing ?? 's'), 0);
  const id = name === 'spruce_door_upper' ? 1 : named(name);
  if (name.endsWith('_stairs')) return id + (p.half === 'top' ? 4 : 0) + wallSide(p.facing ?? 's');
  if (name.endsWith('_slab')) return id + (p.type === 'top' ? 1 : 0);
  if (name === 'ladder') return ladderId(wallSide(p.facing ?? 's'));
  if (name === 'spruce_sign') {
    const wood = DRESS.signs.findIndex((s) => s.name === 'spruce');
    return signId(wood < 0 ? 0 : wood, wallSide(p.facing ?? 's'), true);
  }
  if (name === 'spruce_shelf') return named('spruce_trapdoor') + 4 + wallSide(p.facing ?? 's');
  if (name === 'oak_trapdoor' || name === 'spruce_trapdoor') {
    const base = name === 'oak_trapdoor' ? trapdoorId(false, false, 0) : named('spruce_trapdoor');
    return base + (p.half === 'top' ? 8 : 0) + (p.open === 'true' ? 4 : 0) + wallSide(p.facing ?? 's');
  }
  if (name === 'spruce_door' || name === 'spruce_door_upper') {
    const kind = JOINERY.woods.find((x) => x.spec.name === 'spruce')?.kind ?? 0;
    return doorId(name === 'spruce_door_upper', p.open === 'true', dir(p.facing ?? 's'), kind);
  }
  if (name === 'spruce_fence_gate') return id + (p.open === 'true' ? 2 : 0) + (dir(p.facing ?? 's') >> 1);
  if (name === 'lantern') return lanternId(false, p.hanging === 'true');
  if (name.endsWith('_log') && p.axis && p.axis !== 'y') {
    const a = p.axis === 'x' ? d.E : d.N;
    return pillarFor(id, a < 2 ? 1 : 0, 0, a < 2 ? 0 : 1);
  }
  if (!id) throw new Error(`survival castle 2: no block named ${name}`);
  return id;
}

const SOLID_SHAPES = new Set(['cube', 'slab', 'stair', 'fence', 'wall', 'chest', 'table', 'cauldron', 'brewing_stand', 'cake']);
function goesLate(id: number): boolean {
  return IS_SOLID[id] !== 1 || !SOLID_SHAPES.has(BLOCKS[id].shape);
}

/** Where the castle's front gate is: the plan cell the castle is anchored on (the middle of the porch front), and how far it stands ahead. */
const ANCHOR_X = 19;
const ANCHOR_Z = 24;

/**
 * Sets the castle down in front of you: `facing` is the way you look (0 = +x, 1 = -x, 2 = +z, 3 = -z); its front turns to you and the
 * middle of the porch steps lies two blocks ahead of (x, z). The floor stands on the ground layer `groundY` plus one; the ground under
 * the lot is levelled first and the air above it cleared.
 */
export function placeSurvivalCastle2(world: HouseWorld, x: number, groundY: number, z: number, facing: number): { x0: number; z0: number; x1: number; z1: number } {
  const f = facing & 3;
  const right = [2, 3, 1, 0][f];
  const d: Dirs = { E: right, W: right ^ 1, S: f ^ 1, N: f };
  const [rx, rz] = BED_DIRS[right];
  const [fx, fz] = BED_DIRS[f];
  const toWorld = (c: number, r: number): [number, number] => [x + 2 * fx + (c - ANCHOR_X) * rx + (ANCHOR_Z - r) * fx, z + 2 * fz + (c - ANCHOR_X) * rz + (ANCHOR_Z - r) * fz];
  const ids = SURVIVAL_CASTLE_2_PALETTE.map((e) => castleBlock(e, d));
  const cells = new Map<string, { x: number; y: number; z: number; id: number }>();
  const c = SURVIVAL_CASTLE_2_CELLS;
  for (let i = 0; i < c.length; i += 4) {
    const [wx, wz] = toWorld(c[i], c[i + 2]);
    cells.set(`${wx},${c[i + 1]},${wz}`, { x: wx, y: groundY + c[i + 1] + 1, z: wz, id: ids[c[i + 3]] });
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const e = SURVIVAL_CASTLE_2_EXTENT;
  for (let r = e.z0 - 1; r <= e.z1 + 3; r++) {
    for (let cc = e.x0 - 1; cc <= e.x1 + 1; cc++) {
      const [wx, wz] = toWorld(cc, r);
      x0 = Math.min(x0, wx);
      x1 = Math.max(x1, wx);
      z0 = Math.min(z0, wz);
      z1 = Math.max(z1, wz);
      for (let y = groundY + SURVIVAL_CASTLE_2.height; y > groundY; y--) if (world.getBlock(wx, y, wz) !== B.AIR) world.setBlock(wx, y, wz, B.AIR);
      for (let y = groundY - 1; y >= groundY - 6; y--) {
        if (IS_SOLID[world.getBlock(wx, y, wz)] === 1) break;
        world.setBlock(wx, y, wz, y === groundY - 1 ? B.DIRT : B.STONE);
      }
      world.setBlock(wx, groundY, wz, B.GRASS);
    }
  }
  const all = [...cells.values()];
  for (const w of all) if (w.id && !goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  for (const w of all) if (w.id && goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  return { x0, z0, x1, z1 };
}
