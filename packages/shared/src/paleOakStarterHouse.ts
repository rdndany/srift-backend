import { B, BARREL, BED_DIRS, BLAST_FURNACE, BLOCKS, BREWING_STAND, CAULDRON, DYE_NAMES, GROVE, IS_SOLID, SCAFFOLDING, SMITHING_TABLE, SMOKER, STONECUTTER, bedId, campfireId, chestId, doorId, idByName, lanternId } from './blocks';
import type { HouseWorld } from './paleHouse';

/**
 * The "Pale Oak Starter House": a small cottage of dark pale oak logs with white stripped posts, a stepped deepslate tile roof edged with
 * pale oak stairs, a stone chimney with four campfires, on a wide pale oak deck with a railing, a row of workstations outside the east
 * wall and a bedroom and workshop inside. It follows the build the wbuilds.app guide describes step by step (92 steps), with every block
 * it names being a block of this game (see the notes at the foot of the file for the few that stand in for others).
 *
 * The plan is a grid of cells: `c` runs west to east (the cottage's body is c 1..7), `r` north to south (the cottage is r 2..7, the
 * deck's front edge is r 9) and `y` is the height above the deck's floor (the guide's own y 0). The deck stands one block above the
 * ground, so the grass is at y -1.
 */
export const PALE_OAK_STARTER_HOUSE = { c0: -2, c1: 16, r0: -1, r1: 11, height: 14 } as const;

/** The directions (indices into BED_DIRS) of the house's own four sides, given how it is turned in the world. */
interface Dirs {
  E: number;
  W: number;
  S: number;
  N: number;
}

function ids() {
  const P = GROVE.paleOak;
  const named = (n: string): number => {
    const id = idByName(n);
    if (!id) throw new Error(`pale oak starter house: no block named ${n}`);
    return id;
  };
  return {
    P,
    log: P.log,
    stripped: P.strippedLog,
    planks: P.planks,
    tileStair: named('deepslate_tiles_stairs'),
    tileSlab: named('deepslate_tiles_slab'),
    andesite: named('andesite'),
    dioriteWall: named('diorite_wall'),
    andesiteWall: named('andesite_wall'),
    spruceSlab: named('spruce_slab'),
    spruceTrap: named('spruce_trapdoor'),
    ironTrap: named('iron_trapdoor'),
    glass: named('white_stained_glass_pane'),
    bluet: named('azure_bluet'),
    blackCarpet: named('black_carpet'),
    pottedOrchid: named('potted_blue_orchid'),
    anvil: B.ANVIL,
    grindstone: B.GRINDSTONE,
  };
}

type Put = (c: number, r: number, y: number, id: number) => void;

/** The house, in its own grid (see above). `d` says which way each of its sides faces in the world. */
export function paleOakStarterHouse(put: Put, d: Dirs): void {
  const n = ids();
  const { P } = n;
  const fill = (c0: number, c1: number, r0: number, r1: number, y0: number, y1: number, id: number): void => {
    for (let r = r0; r <= r1; r++) for (let y = y0; y <= y1; y++) for (let c = c0; c <= c1; c++) put(c, r, y, id);
  };
  const stair = (base: number, dir: number, top = false): number => base + (top ? 4 : 0) + (dir & 3);
  const slab = (base: number, top = false): number => base + (top ? 1 : 0);
  const trap = (base: number, top: boolean, open: boolean, towardWall: number): number => base + (top ? 8 : 0) + (open ? 4 : 0) + (towardWall & 3);
  const gate = (open: boolean, facing: number): number => P.gate + (open ? 2 : 0) + (facing >> 1);

  // ---- the deck: pale oak planks, 15 across and 8 deep, ringed by a bar of planks (the corners are left out) ------------------------
  fill(0, 14, 1, 8, 0, 0, n.planks);
  for (let c = 0; c <= 14; c++) {
    put(c, 0, 0, n.planks);
    put(c, 9, 0, n.planks);
  }
  for (let r = 1; r <= 8; r++) {
    put(-1, r, 0, n.planks);
    put(15, r, 0, n.planks);
  }

  // ---- the cottage: four white posts, walls of dark logs --------------------------------------------------------------------------
  for (const [c, r] of [[1, 2], [7, 2], [1, 7], [7, 7]] as const) fill(c, c, r, r, 1, 4, n.stripped);
  // back wall (r 2) and west wall (c 1) are solid
  fill(2, 6, 2, 2, 1, 4, n.log);
  fill(1, 1, 3, 6, 1, 4, n.log);
  // front wall (r 7): a door, a window, posts between
  for (const c of [2, 3, 4, 6]) put(c, 7, 1, n.log);
  for (const c of [2, 4, 6]) put(c, 7, 2, n.log);
  for (const c of [2, 4, 5, 6]) put(c, 7, 3, n.log);
  for (let c = 2; c <= 6; c++) put(c, 7, 4, n.log);
  put(5, 7, 1, doorId(false, false, d.S, P.kind));
  put(5, 7, 2, doorId(true, false, d.S, P.kind));
  put(3, 7, 2, n.glass);
  put(3, 7, 3, n.glass);
  put(5, 8, 3, slab(P.slab)); // the little awnings over the door and the window
  put(3, 8, 4, slab(P.slab));
  // east wall (c 7): logs at the ends, two windows between, the beam on top; open trapdoor shutters outside
  for (const r of [3, 6]) fill(7, 7, r, r, 1, 3, n.log);
  for (const r of [4, 5]) {
    put(7, r, 1, n.log);
    put(7, r, 2, n.glass);
    put(7, r, 3, n.glass);
  }
  for (let r = 3; r <= 6; r++) put(7, r, 4, n.log);
  for (const r of [3, 6]) for (const y of [2, 3]) put(8, r, y, trap(P.trapdoor, false, true, d.W));

  // ---- the roof: the ridge runs north to south over c 4; rows of deepslate tile edged with pale oak stairs at r 1 and r 8 -----------
  for (let r = 1; r <= 8; r++) {
    const rim = r === 1 || r === 8;
    const stairBase = rim ? P.stair : n.tileStair;
    for (let k = 0; k <= 3; k++) {
      put(k, r, 4 + k, stair(stairBase, d.E)); // west slope
      put(8 - k, r, 4 + k, k === 0 ? (rim ? stair(P.stair, d.W) : slab(n.tileSlab, true)) : stair(stairBase, d.W)); // east slope
    }
    put(4, r, 8, rim ? slab(P.slab) : slab(n.tileSlab));
  }
  // the gables: stepped dark logs at the front and the back wall
  for (const r of [2, 7]) {
    fill(2, 6, r, r, 5, 5, n.log);
    fill(3, 5, r, r, 6, 6, n.log);
    put(4, r, 7, n.log);
  }
  // a hanging lantern under the front ridge end
  put(4, 8, 7, B.CHAIN);
  put(4, 8, 6, lanternId(false, true));

  // ---- the awning over the east deck: slabs of deepslate tile, the pale oak rim and a lip of trapdoors, held up by two posts ---------
  for (let r = 2; r <= 7; r++) for (let c = 9; c <= 12; c++) put(c, r, 4, slab(n.tileSlab, true));
  for (const r of [1, 8]) for (let c = 9; c <= 13; c++) put(c, r, 4, slab(P.slab, true));
  for (const r of [1, 8]) put(14, r, 4, trap(P.trapdoor, true, false, d.W));
  for (let r = 2; r <= 7; r++) put(13, r, 4, trap(P.trapdoor, true, false, d.W));
  for (const r of [2, 7]) {
    put(13, r, 1, n.dioriteWall);
    put(13, r, 2, P.fence);
    put(13, r, 3, P.fence);
  }
  // the railing: fence gates between the posts, fence along the sides and the front
  for (let r = 3; r <= 6; r++) put(13, r, 1, gate(false, d.E));
  for (const r of [1, 8]) put(13, r, 1, P.fence);
  for (let c = 9; c <= 13; c++) {
    put(c, 0, 1, P.fence);
    put(c, 9, 1, P.fence);
  }
  for (let c = 0; c <= 8; c++) if (c !== 5) put(c, 9, 1, P.fence);
  put(5, 10, 0, stair(P.stair, d.N));

  // ---- the front planters and the back corners --------------------------------------------------------------------------------------
  for (const c of [2, 3, 4, 6, 7]) put(c, 8, 0, B.GRASS);
  put(2, 8, 1, B.ROSE);
  put(6, 8, 1, B.ROSE);
  put(3, 8, 1, n.bluet);
  put(7, 8, 1, n.bluet);
  put(4, 8, 1, B.FERN);
  for (const c of [3, 6]) {
    put(c, 1, 0, B.GRASS);
    put(c, 1, 1, B.FERN);
  }
  for (const [c, y] of [[1, 1], [2, 1], [1, 2], [7, 1], [8, 1]] as const) put(c, 1, y, P.leaves);

  // ---- the chimney: andesite, topped by four campfires in a ring of spruce trapdoors -------------------------------------------------
  fill(4, 5, 0, 1, 1, 10, n.andesite);
  for (const [c, r] of [[4, 0], [5, 0], [4, 1], [5, 1]] as const) put(c, r, 11, campfireId(d.S, true));
  for (const r of [0, 1]) {
    put(3, r, 11, trap(n.spruceTrap, false, true, d.E));
    put(6, r, 11, trap(n.spruceTrap, false, true, d.W));
  }
  for (const c of [4, 5]) {
    put(c, -1, 11, trap(n.spruceTrap, false, true, d.S));
    put(c, 2, 11, trap(n.spruceTrap, false, true, d.N));
  }

  // ---- the workstations outside the east wall, under the awning, and the smithy beside them ------------------------------------------
  put(8, 6, 1, B.CRAFTING_TABLE);
  put(8, 5, 1, B.FURNACE);
  put(8, 4, 1, CAULDRON);
  put(8, 3, 1, chestId(d.E, 0));
  put(8, 2, 1, SCAFFOLDING);
  put(8, 2, 2, chestId(d.E, 0));
  put(8, 7, 3, lanternId(false, true));
  put(10, 3, 1, SMITHING_TABLE);
  put(10, 2, 1, slab(n.spruceSlab, true));
  put(11, 2, 1, trap(n.spruceTrap, false, true, d.W));
  put(10, 6, 1, n.anvil);
  put(11, 6, 1, n.grindstone);

  // ---- inside: the bedroom along the north wall ---------------------------------------------------------------------------------------
  put(3, 3, 1, BARREL);
  put(3, 3, 2, BREWING_STAND);
  put(4, 3, 1, B.CRAFTING_TABLE);
  put(4, 3, 2, n.pottedOrchid);
  put(5, 3, 1, bedId(false, d.E, DYE_NAMES.indexOf('black')));
  put(6, 3, 1, bedId(true, d.E));
  put(4, 4, 1, n.blackCarpet);
  put(5, 4, 1, n.blackCarpet);
  put(6, 4, 1, trap(P.trapdoor, false, true, d.E));
  // a shelf of trapdoors on the north wall, carrying a lantern and a double chest
  for (let c = 3; c <= 5; c++) put(c, 3, 3, trap(P.trapdoor, true, false, d.N));
  put(3, 3, 4, lanternId(false, false));
  put(4, 3, 4, chestId(d.S, 2));
  put(5, 3, 4, chestId(d.S, 1));
  // the workshop along the west wall: furnaces, a grindstone and a stonecutter, a hood of andesite wall, barrels
  const furnaces = [BLAST_FURNACE, SMOKER, SMOKER, BLAST_FURNACE];
  furnaces.forEach((id, k) => put(2, 3 + k, 1, id));
  put(2, 6, 2, n.grindstone);
  put(2, 3, 2, STONECUTTER);
  for (const r of [4, 5]) {
    put(2, r, 2, trap(n.ironTrap, true, false, d.W));
    for (let y = 3; y <= 5; y++) put(2, r, y, n.andesiteWall);
  }
  for (const r of [3, 6]) for (let y = 3; y <= 5; y++) put(2, r, y, BARREL);
  void BLOCKS;
}

/** What the plan names that the game builds with a stand-in or leaves out: a large fern is a fern, a rose bush a rose; the armor stand, the item frame and the sword are entities the game has no block for. */
export const PALE_OAK_STARTER_HOUSE_STAND_INS = ['large fern -> fern', 'rose bush -> rose', 'armor stand -> left out', 'item frame and iron sword -> left out'] as const;

const SOLID_SHAPES = new Set(['cube', 'slab', 'stair', 'fence', 'wall', 'chest', 'table', 'cauldron', 'brewing_stand', 'cake']);
function goesLate(id: number): boolean {
  return IS_SOLID[id] !== 1 || !SOLID_SHAPES.has(BLOCKS[id].shape);
}

/**
 * Sets the house down in front of you: `facing` is the way you look (0 = +x, 1 = -x, 2 = +z, 3 = -z). Its front turns to you; the
 * foot of the front step lies two blocks ahead of (x, z). The deck stands on the ground layer `groundY` plus one. The ground under the
 * lot is levelled first (filled down to something solid, at most six deep) and the air above it cleared.
 */
export function placePaleOakStarterHouse(world: HouseWorld, x: number, groundY: number, z: number, facing: number): { x0: number; z0: number; x1: number; z1: number } {
  const f = facing & 3;
  const right = [2, 3, 1, 0][f];
  const d: Dirs = { E: right, W: right ^ 1, S: f ^ 1, N: f };
  const [rx, rz] = BED_DIRS[right];
  const [fx, fz] = BED_DIRS[f];
  // r grows towards you, c to your right. The front step (c 5, r 10) is two blocks ahead.
  const toWorld = (c: number, r: number): [number, number] => [x + 2 * fx + (c - 5) * rx + (10 - r) * fx, z + 2 * fz + (c - 5) * rz + (10 - r) * fz];
  const cells = new Map<string, { x: number; y: number; z: number; id: number }>();
  const put: Put = (c, r, y, id) => {
    const [wx, wz] = toWorld(c, r);
    cells.set(`${wx},${y + 1},${wz}`, { x: wx, y: groundY + y + 1, z: wz, id });
  };
  paleOakStarterHouse(put, d);

  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const { c0, c1, r0, r1, height } = PALE_OAK_STARTER_HOUSE;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const [wx, wz] = toWorld(c, r);
      x0 = Math.min(x0, wx);
      x1 = Math.max(x1, wx);
      z0 = Math.min(z0, wz);
      z1 = Math.max(z1, wz);
      for (let y = groundY + height; y > groundY; y--) if (world.getBlock(wx, y, wz) !== B.AIR) world.setBlock(wx, y, wz, B.AIR);
      for (let y = groundY - 1; y >= groundY - 6; y--) {
        const below = world.getBlock(wx, y, wz);
        if (IS_SOLID[below] === 1) break;
        world.setBlock(wx, y, wz, y === groundY - 1 ? B.DIRT : B.STONE);
      }
      world.setBlock(wx, groundY, wz, B.GRASS);
    }
  }
  const all = [...cells.values()];
  for (const w of all) if (!goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  for (const w of all) if (goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  return { x0, z0, x1, z1 };
}
