import { B, BARREL, BED_DIRS, BLAST_FURNACE, BLOCKS, BREWING_STAND, CAULDRON, COMPOSTER, DRESS, GROVE, IS_SOLID, LECTERN, LOOM, SCAFFOLDING, SMITHING_TABLE, SMOKER, STONECUTTER, bedId, campfireId, chestId, doorId, idByName, lanternId, pottedOf, signId } from './blocks';
import type { HouseWorld } from './paleHouse';

/**
 * The "Simple Pale Oak House": a white pale oak house with a stepped deepslate tile roof, a south wing with a gable, a covered porch, a
 * stone chimney, planters of moss round the walls, a fenced farm behind it and a workshop and a bed inside. It follows the build the
 * wbuilds.app guide describes step by step (108 steps), every block named in the guide as a block of this game: the few the game did not
 * have were added to it (barrel, blast furnace, cauldron, brewing stand, smoker, loom, smithing table, stonecutter, composter, scaffolding
 * and lectern), and a handful of small plants stand in for ones it still lacks (see the notes at the foot of the file).
 *
 * The plan is a grid of cells: `c` runs west to east (0..9 across the walls) and `r` north to south (0..7, the porch and the wing at the
 * front, r 8 and over); `y` is the height above the ground layer (y 0 is the grass's own layer, the floor is flush with it).
 */
export const SIMPLE_PALE_HOUSE = { c0: -4, c1: 13, r0: -11, r1: 11, height: 16 } as const;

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
    if (!id) throw new Error(`simple pale oak house: no block named ${n}`);
    return id;
  };
  return {
    P,
    log: P.log,
    wood: P.wood,
    stripped: P.strippedLog,
    planks: P.planks,
    deepBricks: named('deepslate_bricks'),
    deepBrickStair: named('deepslate_bricks_stairs'),
    deepBrickWall: named('deepslate_bricks_wall'),
    tileStair: named('deepslate_tiles_stairs'),
    stoneBricks: B.STONE_BRICKS,
    brickStair: named('stone_brick_stairs'),
    brickSlab: named('stone_brick_slab'),
    polishedSlab: named('polished_andesite_slab'),
    andesiteWall: named('andesite_wall'),
    sprucePlanks: named('spruce_planks'),
    spruceStair: named('spruce_stairs'),
    spruceSlab: named('spruce_slab'),
    spruceTrap: named('spruce_trapdoor'),
    spruceGate: named('spruce_fence_gate'),
    spruceFence: named('spruce_fence'),
    peony: B.TULIP_PINK,
    rose: B.ROSE,
    fern: B.FERN,
    orchid: B.BLUE_ORCHID,
    grindstone: B.GRINDSTONE,
    moss: B.MOSS_BLOCK,
    carpetOrange: DRESS.carpet + 1,
    pottedAzalea: pottedOf(named('flowering_azalea')),
    pottedSapling: pottedOf(GROVE.paleOak.sapling),
    pottedFern: named('potted_fern'),
  };
}

type Put = (c: number, r: number, y: number, id: number) => void;

/** The house, in its own grid (see above). `d` says which way each of its sides faces in the world. */
export function simplePaleOakHouse(put: Put, d: Dirs): void {
  const n = ids();
  const { P } = n;
  const fill = (c0: number, c1: number, r0: number, r1: number, y0: number, y1: number, id: number): void => {
    for (let r = r0; r <= r1; r++) for (let y = y0; y <= y1; y++) for (let c = c0; c <= c1; c++) put(c, r, y, id);
  };
  /** Stairs (or any 8-state block) whose high side faces `dir`. */
  const stair = (base: number, dir: number, top = false): number => base + (top ? 4 : 0) + (dir & 3);
  const slab = (base: number, top = false): number => base + (top ? 1 : 0);
  const trap = (base: number, top: boolean, open: boolean, towardWall: number): number => base + (top ? 8 : 0) + (open ? 4 : 0) + (towardWall & 3);
  const gate = (open: boolean, facing: number, kind: 'spruce' | 'pale'): number => (kind === 'spruce' ? n.spruceGate : P.gate) + (open ? 2 : 0) + (facing >> 1);
  const wallSign = (wood: number, towardWall: number): number => signId(wood, towardWall, true);
  const SPRUCE_SIGN = 2;
  const PALE_SIGN = 8;

  // ---- the ground plan: the ring of walls, the floors ----------------------------------------------------------------
  const ring: [number, number][] = [];
  for (let c = 0; c <= 9; c++) ring.push([c, 0]);
  for (let r = 1; r <= 3; r++) ring.push([0, r]);
  for (let c = 0; c <= 4; c++) ring.push([c, 4]);
  for (let r = 4; r <= 6; r++) ring.push([5, r]);
  for (let c = 5; c <= 9; c++) ring.push([c, 7]);
  for (let r = 1; r <= 6; r++) ring.push([9, r]);
  const inRing = new Set(ring.map(([c, r]) => `${c},${r}`));
  const isWall = (c: number, r: number): boolean => inRing.has(`${c},${r}`);

  // Floor: spruce planks inside, deepslate bricks under the walls, a step of them at the porch.
  for (let r = 1; r <= 3; r++) for (let c = 1; c <= 8; c++) put(c, r, 0, n.sprucePlanks);
  for (let r = 4; r <= 6; r++) for (let c = 6; c <= 8; c++) put(c, r, 0, n.sprucePlanks);
  for (const [c, r] of ring) put(c, r, 0, n.deepBricks);
  // The walls: pale oak planks one block high all round, a gap in the front for the double door.
  for (const [c, r] of ring) if (!(r === 4 && (c === 2 || c === 3))) put(c, r, 1, n.planks);

  // ---- the walls, from the window sills to the beam ----------------------------------------------------------------------
  const log = (c: number, r: number, y0: number, y1: number): void => {
    for (let y = y0; y <= y1; y++) put(c, r, y, n.stripped);
  };
  // north wall (r 0): all logs, y 2..4
  for (let c = 0; c <= 9; c++) log(c, 0, 2, 4);
  // west wall (c 0): a post, a window, a post, a window, a post; logs over the windows
  log(0, 4, 2, 4);
  log(0, 2, 2, 4);
  for (const r of [1, 3]) {
    put(0, r, 2, B.PANE);
    log(0, r, 3, 4);
  }
  // front wall of the main house (r 4): the posts and the lintel; the door between
  log(1, 4, 2, 4);
  log(4, 4, 2, 4);
  log(5, 4, 2, 4);
  log(2, 4, 4, 4);
  log(3, 4, 4, 4);
  for (const c of [2, 3]) {
    put(c, 4, 1, doorId(false, false, d.S, P.kind));
    put(c, 4, 2, doorId(true, false, d.S, P.kind));
    put(c, 4, 3, stair(P.stair, d.N, true));
  }
  // the west wall of the wing (c 5, r 5..7) and the south wall (r 7)
  for (let r = 5; r <= 7; r++) log(5, r, 2, 4);
  log(7, 7, 2, 4);
  log(9, 7, 2, 4);
  for (const c of [6, 8]) {
    put(c, 7, 2, B.PANE);
    put(c, 7, 3, stair(P.stair, d.N, true));
    put(c, 7, 4, n.stripped);
  }
  // east wall (c 9): a post, two windows, a solid pier, two windows; the beam on top
  log(9, 0, 2, 4);
  for (const r of [1, 2, 5, 6]) {
    put(9, r, 2, B.PANE);
    put(9, r, 3, stair(P.stair, d.W, true));
    put(9, r, 4, n.stripped);
  }
  for (const r of [3, 4]) log(9, r, 2, 4);
  // the top course of every wall (the beam the roof sits on)
  for (const [c, r] of ring) put(c, r, 5, n.stripped);

  // ---- the roof: stairs of deepslate tile, filled under with bark -----------------------------------------------------------
  /** The distance from the ridge, and the way up, of a cell, for the house's two roofs. The ridge of the long one runs west to east at r 2. */
  const bar = (c: number, r: number): { h: number; dir: number } | null => {
    if (c < 0 || c > 11) return null;
    const dr = Math.abs(r - 2);
    const dc = Math.max(0, c - 7);
    const dist = Math.max(dr, dc);
    if (dist > 4) return null;
    const dir = dr >= dc ? (r < 2 ? d.S : d.N) : d.W;
    return { h: 8 - dist, dir };
  };
  /** The wing's ridge runs north to south at c 7 and ends in a gable over the front. */
  const wing = (c: number, r: number): { h: number; dir: number } | null => {
    if (r < 2 || r > 7 || c < 3 || c > 11) return null;
    const dist = Math.abs(c - 7);
    if (dist > 4) return null;
    return { h: 8 - dist, dir: c < 7 ? d.E : d.W };
  };
  const bark = P.wood;
  for (let r = -2; r <= 7; r++) {
    for (let c = 0; c <= 11; c++) {
      const a = bar(c, r);
      const b = wing(c, r);
      let top = -1;
      let dir = d.E;
      if (a && (!b || a.h > b.h)) {
        top = a.h;
        dir = a.dir;
      } else if (b) {
        top = b.h;
        dir = b.dir;
      }
      if (top < 0) continue;
      // The porch roof is flat at y 5 over the front steps.
      if (r === 6 && c <= 5 && top < 5) {
        top = 5;
        dir = d.N;
      }
      if (top === 8) {
        put(c, r, 8, n.deepBricks); // the ridge
      } else {
        put(c, r, top, stair(n.tileStair, dir));
      }
      for (let y = 6; y < top; y++) if (!isWall(c, r) || y > 5) put(c, r, y, bark);
    }
  }
  // fascia rows over the porch posts and the planters: the eave of the gable ends
  for (let r = 0; r <= 4; r++) put(-1, r, 4, stair(n.tileStair, d.E));
  for (const c of [5, 9]) put(c, 8, 4, stair(n.tileStair, d.N));

  // ---- the gables: stepped stripped log, the vents, the ridge caps -------------------------------------------------------
  // west gable (c 0), centred on r 2
  fill(0, 0, 1, 3, 6, 6, n.stripped);
  put(0, 2, 7, gate(false, d.W, 'pale'));
  put(0, 2, 8, n.deepBricks);
  put(0, 2, 9, stair(n.tileStair, d.N));
  // south gable (r 7), centred on c 7
  fill(6, 8, 7, 7, 6, 6, n.stripped);
  put(7, 7, 7, gate(false, d.S, 'pale'));
  put(7, 7, 8, n.deepBricks);
  put(7, 7, 9, stair(n.tileStair, d.N));

  // ---- the porch ------------------------------------------------------------------------------------------------------------
  for (let c = 1; c <= 4; c++) put(c, 5, 0, n.deepBricks);
  put(1, 6, 0, n.deepBricks);
  put(4, 6, 0, n.deepBricks);
  put(2, 6, 0, stair(n.deepBrickStair, d.N));
  put(3, 6, 0, stair(n.deepBrickStair, d.N));
  for (const c of [1, 4]) {
    put(c, 5, 1, gate(false, d.E, 'spruce'));
    put(c, 6, 1, n.deepBrickWall);
    put(c, 6, 2, n.spruceFence);
    put(c, 6, 3, n.spruceFence);
  }
  for (let c = 1; c <= 4; c++) put(c, 6, 4, gate(false, d.S, 'spruce'));
  put(0, 5, 1, n.peony);
  put(0, 6, 1, n.rose);

  // ---- the planters of moss round the house ----------------------------------------------------------------------------------
  // south: two pale oak logs with stairs and fence posts and a lantern, moss between them, a trapdoor front and three bushes
  for (const c of [5, 9]) {
    put(c, 8, 0, P.log);
    put(c, 8, 1, stair(n.spruceStair, d.N));
    put(c, 8, 2, n.spruceFence);
    put(c, 8, 3, lanternId(false, true));
  }
  for (let c = 6; c <= 8; c++) {
    put(c, 8, 0, n.moss);
    put(c, 9, 0, trap(n.spruceTrap, false, true, d.N));
    put(c, 8, 1, n.fern);
    put(c, 8, 4, wallSign(PALE_SIGN, d.N));
  }
  put(7, 8, 2, wallSign(PALE_SIGN, d.N));
  // west: logs and stairs at each end, a bench of slabs and a trapdoor, moss on it, three signs on its front
  for (const r of [0, 4]) {
    put(-1, r, 0, P.log);
    put(-1, r, 1, stair(n.spruceStair, d.E));
    put(-1, r, 2, n.spruceFence);
    put(-1, r, 3, lanternId(false, true));
  }
  for (const r of [1, 3]) put(-1, r, 0, slab(n.spruceSlab, true));
  put(-1, 2, 0, trap(n.spruceTrap, false, false, d.E));
  for (let r = 1; r <= 3; r++) {
    put(-1, r, 1, n.moss);
    put(-2, r, 1, wallSign(SPRUCE_SIGN, d.E));
  }
  // east: the same, longer, with a pot at each end
  for (const r of [1, 6]) {
    put(10, r, 0, P.log);
    put(10, r, 1, stair(n.spruceStair, d.W));
  }
  for (const r of [2, 5]) put(10, r, 0, slab(n.spruceSlab, true));
  for (const r of [3, 4]) put(10, r, 0, trap(n.spruceTrap, false, false, d.W));
  for (let r = 2; r <= 5; r++) {
    put(10, r, 1, n.moss);
    put(11, r, 1, wallSign(SPRUCE_SIGN, d.W));
  }
  put(10, 5, 2, n.pottedSapling);
  put(10, 3, 2, n.pottedFern);
  put(10, 2, 2, n.orchid);
  put(10, 4, 2, n.orchid);

  // ---- the chimney, on the north wall at its east end ---------------------------------------------------------------------------
  for (let c = 7; c <= 9; c++) put(c, -1, 0, n.stoneBricks);
  put(7, -1, 1, stair(n.brickStair, d.S));
  put(8, -1, 1, n.stoneBricks);
  put(9, -1, 1, n.stoneBricks);
  put(7, -1, 2, n.andesiteWall);
  put(8, -1, 2, n.stoneBricks);
  put(9, -1, 2, n.stoneBricks);
  put(7, -1, 3, stair(n.brickStair, d.S));
  for (const c of [8, 9]) for (let y = 3; y <= 4; y++) put(c, -1, y, n.stoneBricks);
  put(7, -1, 4, n.stoneBricks);
  for (let y = 5; y <= 10; y++) {
    for (const c of [8, 9]) for (const r of [-2, -1]) put(c, r, y, n.stoneBricks);
  }
  for (const [c, r, dir] of [[8, -2, d.N], [9, -2, d.N], [8, -1, d.S], [9, -1, d.S]] as const) put(c, r, 11, stair(n.brickStair, dir));
  for (const [c, r] of [[8, -2], [9, -2], [8, -1], [9, -1]] as const) put(c, r, 12, n.andesiteWall);
  put(8, -2, 13, n.brickSlab);
  put(9, -2, 13, n.brickSlab);
  put(8, -1, 13, n.brickSlab);
  put(9, -1, 13, n.polishedSlab);

  // ---- the water trough, the awning over it and the composters ------------------------------------------------------------------
  for (let c = 3; c <= 5; c++) {
    put(c, -1, 0, B.WATER);
    put(c, -2, 0, trap(n.spruceTrap, false, true, d.S));
  }
  put(2, -1, 1, COMPOSTER);
  put(6, -1, 1, COMPOSTER);
  put(2, -2, 0, trap(n.spruceTrap, false, false, d.S));
  put(6, -2, 0, trap(n.spruceTrap, false, false, d.S));
  for (const c of [2, 6]) {
    put(c, -2, 1, n.spruceFence);
    put(c, -2, 2, n.spruceFence);
  }
  for (let c = 2; c <= 6; c++) put(c, -2, 3, campfireId(d.S, false));
  for (let c = 3; c <= 5; c++) put(c, -1, 3, campfireId(d.S, false));

  // ---- the fenced farm behind the house: two patches of crops with a pond in the middle of each ---------------------------------
  const PEN = { c0: -3, c1: 7, r0: -10, r1: -4 };
  for (let r = PEN.r0; r <= PEN.r1; r++) {
    for (let c = PEN.c0; c <= PEN.c1; c++) {
      if (c !== PEN.c0 && c !== PEN.c1 && r !== PEN.r0 && r !== PEN.r1) continue;
      if (r === PEN.r0 && (c === 1 || c === 2)) put(c, r, 1, gate(false, d.N, 'spruce'));
      else put(c, r, 1, n.spruceFence);
    }
  }
  const patch = (cc: number, cr: number, crop: number): void => {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const m = Math.abs(dr) + Math.abs(dc);
        if (m > 2) continue;
        if (m === 0) {
          put(cc, cr, 0, B.WATER);
          put(cc, cr, 1, trap(n.spruceTrap, false, false, d.N));
          put(cc, cr, 2, lanternId(false, false));
        } else {
          put(cc + dc, cr + dr, 0, B.FARMLAND);
          put(cc + dc, cr + dr, 1, crop);
        }
      }
    }
  };
  patch(-0, -7, B.WHEAT_3);
  patch(4, -7, B.CARROT_3);

  // ---- inside ---------------------------------------------------------------------------------------------------------------------
  // the sleeping corner: an orange rug, a yellow bed with its head to the west wall
  for (let r = 1; r <= 3; r++) for (let c = 2; c <= 4; c++) if (!(r === 2 && (c === 2 || c === 3))) put(c, r, 1, n.carpetOrange);
  put(2, 2, 1, bedId(true, d.W, 4));
  put(3, 2, 1, bedId(false, d.W, 4));
  // the work bench under the west windows
  put(1, 1, 1, SCAFFOLDING);
  put(1, 2, 1, B.CRAFTING_TABLE);
  put(1, 3, 1, SMOKER);
  put(1, 1, 2, lanternId(false, false));
  put(1, 3, 2, n.pottedAzalea);
  // a shelf of trapdoors above, carrying two chests and a stonecutter
  for (let r = 1; r <= 3; r++) put(1, r, 4, trap(n.spruceTrap, false, false, d.E));
  put(1, 1, 5, chestId(d.E, 1));
  put(1, 2, 5, chestId(d.E, 2));
  put(1, 3, 5, STONECUTTER);
  // the row of workstations along the east wall, under a frame of trapdoors
  const row = [CAULDRON, SMITHING_TABLE, LOOM, B.FURNACE, BLAST_FURNACE, BARREL];
  row.forEach((id, k) => put(8, 1 + k, 1, id));
  put(8, 3, 2, LECTERN);
  put(8, 4, 2, n.grindstone);
  put(8, 1, 2, BREWING_STAND);
  put(8, 6, 2, BREWING_STAND);
  put(8, 2, 2, lanternId(false, false));
  put(8, 5, 2, n.pottedAzalea);
  for (let r = 1; r <= 6; r++) put(8, r, 4, trap(n.spruceTrap, false, true, d.E));
  for (const r of [1, 6]) put(8, r, 3, trap(n.spruceTrap, false, true, d.E));
  void BLOCKS;
}

/** What the plan names that the game builds with a stand-in: a firefly bush is a fern, an open eyeblossom a blue orchid, a peony a pink tulip. */
export const SIMPLE_PALE_HOUSE_STAND_INS = ['firefly bush -> fern', 'eyeblossom -> blue orchid (potted: fern)', 'peony -> pink tulip', 'rose bush -> rose', 'armor stand -> left out'] as const;

const SOLID_SHAPES = new Set(['cube', 'slab', 'stair', 'fence', 'wall', 'chest', 'table', 'cauldron', 'brewing_stand', 'cake']);
function goesLate(id: number): boolean {
  return IS_SOLID[id] !== 1 || !SOLID_SHAPES.has(BLOCKS[id].shape);
}

/**
 * Sets the house down in front of you: `facing` is the way you look (0 = +x, 1 = -x, 2 = +z, 3 = -z). Its front (the porch and the
 * wing) turns to you; the middle of the front lies two blocks ahead of (x, z), on the ground layer `groundY`. The ground under the
 * lot is levelled first (filled down to something solid, at most six deep) and the air above it cleared.
 */
export function placeSimplePaleOakHouse(world: HouseWorld, x: number, groundY: number, z: number, facing: number): { x0: number; z0: number; x1: number; z1: number } {
  const f = facing & 3;
  const right = [2, 3, 1, 0][f];
  const d: Dirs = { E: right, W: right ^ 1, S: f ^ 1, N: f };
  const [rx, rz] = BED_DIRS[right];
  const [fx, fz] = BED_DIRS[f];
  // r grows towards you, c to your right. The middle of the front (c 5, r 10) is two blocks ahead.
  const toWorld = (c: number, r: number): [number, number] => [x + 2 * fx + (c - 5) * rx + (10 - r) * fx, z + 2 * fz + (c - 5) * rz + (10 - r) * fz];
  const cells = new Map<string, { x: number; y: number; z: number; id: number }>();
  const put: Put = (c, r, y, id) => {
    const [wx, wz] = toWorld(c, r);
    cells.set(`${wx},${y},${wz}`, { x: wx, y: groundY + y, z: wz, id });
  };
  simplePaleOakHouse(put, d);

  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const { c0, c1, r0, r1, height } = SIMPLE_PALE_HOUSE;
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
