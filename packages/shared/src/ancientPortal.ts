import { B, BED_DIRS, BLOCKS, IS_SOLID, idByName } from './blocks';
import type { HouseWorld } from './paleHouse';
import { castleBlock } from './survivalCastle2';
import { villageBlock } from './smallVillage';
import { ANCIENT_PORTAL_CELLS, ANCIENT_PORTAL_EXTENT, ANCIENT_PORTAL_PALETTE } from './ancientPortalCells';

/**
 * "Ancient Portal": the gate to the Hollow King's dungeon, dressed after the wbuilds.app guide "Ancient Nether Portal" (b30, 39 steps): an
 * obsidian frame 4 wide and 6 high that is hidden under a dark wooden arch: stripped oak log pillars standing on stepped spruce feet with
 * slatted trapdoor collars, a lantern on a chain at the front of each, a stepped, overhanging spruce roof with a garden of leaves on top, and
 * glow berry vines hanging down its sides and over the front. The two blocks in the frame are the dungeon's own portal blocks (`B.PORTAL`):
 * whoever walks into them is taken to the dungeon exactly as at the old chapel (see `Realm.usePortal`).
 *
 * The plan: x runs west to east, z north to south and y is the height above the grass layer (y -1 is the grass layer itself, y 0 the first
 * layer above it). The portal faces south (+z) and can be walked through along z.
 */
export const ANCIENT_PORTAL = { ...ANCIENT_PORTAL_EXTENT, height: ANCIENT_PORTAL_EXTENT.y1 + 3 } as const;

/** What the guide builds with a block the game does not have, and what it is built with here. */
export const ANCIENT_PORTAL_STAND_INS = [
  'nether portal -> the dungeon portal (B.PORTAL), which takes you to the Hollow King\'s dungeon',
  'glow berries -> glow berry vines, spruce signs and the spruce shelf -> trapdoors and slabs',
] as const;

interface Dirs {
  E: number;
  W: number;
  S: number;
  N: number;
}

function portalBlock(entry: string, d: Dirs): number {
  const name = entry.split('|')[0];
  if (name === 'glow_berry_vines' || name === 'cave_vines' || name === 'portal') {
    const id = idByName(name);
    if (!id) throw new Error(`ancient portal: no block named ${name}`);
    return id;
  }
  try {
    return villageBlock(entry, d);
  } catch {
    return castleBlock(entry, d);
  }
}

const SOLID_SHAPES = new Set(['cube', 'slab', 'stair', 'fence', 'wall', 'chest', 'table', 'cauldron', 'brewing_stand', 'cake']);
function goesLate(id: number): boolean {
  return IS_SOLID[id] !== 1 || !SOLID_SHAPES.has(BLOCKS[id].shape);
}

/** The plan cell the portal is anchored on: the middle of the front foot. */
const ANCHOR_X = 1;
const ANCHOR_Z = 3;

/**
 * Sets the portal down in front of you: `facing` is the way you look (0 = +x, 1 = -x, 2 = +z, 3 = -z); the portal's front turns to you and
 * its front foot lies two blocks ahead of (x, z). The ground under the lot is levelled first and the air above it cleared.
 */
export function placeAncientPortal(world: HouseWorld, x: number, groundY: number, z: number, facing: number): { x0: number; z0: number; x1: number; z1: number } {
  const f = facing & 3;
  const right = [2, 3, 1, 0][f];
  const d: Dirs = { E: right, W: right ^ 1, S: f ^ 1, N: f };
  const [rx, rz] = BED_DIRS[right];
  const [fx, fz] = BED_DIRS[f];
  const toWorld = (c: number, r: number): [number, number] => [x + 2 * fx + (c - ANCHOR_X) * rx + (ANCHOR_Z - r) * fx, z + 2 * fz + (c - ANCHOR_X) * rz + (ANCHOR_Z - r) * fz];
  const ids = ANCIENT_PORTAL_PALETTE.map((e) => portalBlock(e, d));
  const cells = new Map<string, { x: number; y: number; z: number; id: number }>();
  const c = ANCIENT_PORTAL_CELLS;
  for (let i = 0; i < c.length; i += 4) {
    const [wx, wz] = toWorld(c[i], c[i + 2]);
    cells.set(`${wx},${c[i + 1]},${wz}`, { x: wx, y: groundY + c[i + 1] + 1, z: wz, id: ids[c[i + 3]] });
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const e = ANCIENT_PORTAL_EXTENT;
  for (let r = e.z0 - 1; r <= e.z1 + 1; r++) {
    for (let cc = e.x0 - 1; cc <= e.x1 + 1; cc++) {
      const [wx, wz] = toWorld(cc, r);
      x0 = Math.min(x0, wx);
      x1 = Math.max(x1, wx);
      z0 = Math.min(z0, wz);
      z1 = Math.max(z1, wz);
      for (let y = groundY + ANCIENT_PORTAL.height; y > groundY; y--) if (world.getBlock(wx, y, wz) !== B.AIR) world.setBlock(wx, y, wz, B.AIR);
      for (let y = groundY - 1; y >= groundY - 6; y--) {
        if (IS_SOLID[world.getBlock(wx, y, wz)] === 1) break;
        world.setBlock(wx, y, wz, y === groundY - 1 ? B.DIRT : B.STONE);
      }
      world.setBlock(wx, groundY, wz, B.GRASS);
    }
  }
  const all = [...cells.values()];
  for (const w of all) if (w.id > 0 && !goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  for (const w of all) if (w.id > 0 && goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  return { x0, z0, x1, z1 };
}
