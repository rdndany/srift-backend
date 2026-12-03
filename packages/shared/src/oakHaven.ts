import { B, BARREL, BED_DIRS, BEEHIVE, BLOCKS, BREWING_STAND, CAULDRON, END_ROD, FLETCHING_TABLE, GROVE, IS_SOLID, JOINERY, LOOM, SMITHING_TABLE, STONECUTTER, bedId, chestId, doorId, idByName, lanternId, pillarFor } from './blocks';
import type { HouseWorld } from './paleHouse';

/**
 * "Oak Haven": a cottage of pale oak planks and white stripped pale oak posts under a steep deepslate tile roof (the same walls and roof as the
 * two pale oak houses, so the three stand together as one village; the guide's own oak and deepslate brick were swapped for them), with a lean-to porch wrapped round the
 * west and front of it, a recessed roof terrace, a workshop wall, a wall of chests and a loft bed up under the roof, in a garden of
 * oak fence and leaf hedges. It follows the build the wbuilds.app guide describes step by step (133 steps), with every block it names
 * being a block of this game (see the notes at the foot of the file for what stands in for what, and what is only an approximation).
 *
 * The plan is a grid of cells: `c` runs west to east, `r` north to south and `y` is the height above the floor (the guide's own y 0). The
 * floor stands one block above the ground, so the grass is at y -1. The cottage proper is c 2..14 and r 0..10; the porch is the strip
 * c 0..1 on the west and r 11..12 along the south; the garden fence is c 16 and r 13.
 */
export const OAK_HAVEN = { c0: -1, c1: 16, r0: -1, r1: 13, height: 18 } as const;

/** The directions (indices into BED_DIRS) of the house's own four sides, given how it is turned in the world. */
interface Dirs {
  E: number;
  W: number;
  S: number;
  N: number;
}

function ids() {
  const named = (n: string): number => {
    const id = idByName(n);
    if (!id) throw new Error(`oak haven: no block named ${n}`);
    return id;
  };
  const wood = (n: string) => {
    const w = JOINERY.woods.find((x) => x.spec.name === n);
    if (!w) throw new Error(`oak haven: no wood named ${n}`);
    return w;
  };
  const P = GROVE.paleOak;
  return {
    P,
    planks: P.planks,
    leaves: B.LEAVES,
    fence: P.fence,
    stripped: P.strippedLog,
    spruceKind: wood('spruce').kind,
    spruceSlab: named('spruce_slab'),
    spruceTrap: named('spruce_trapdoor'),
    spruceFence: named('spruce_fence'),
    brickStair: named('deepslate_tiles_stairs'),
    brickSlab: named('deepslate_tiles_slab'),
    quartzStair: named('quartz_stairs'),
    pinkCarpet: named('pink_carpet'),
    pottedCornflower: named('potted_cornflower'),
    pottedBluet: named('potted_azure_bluet'),
    glass: B.PANE,
    grindstone: B.GRINDSTONE,
  };
}

type Put = (c: number, r: number, y: number, id: number) => void;

/** The house, in its own grid (see above). `d` says which way each of its sides faces in the world. */
export function oakHaven(put: Put, d: Dirs): void {
  const n = ids();
  const fill = (c0: number, c1: number, r0: number, r1: number, y0: number, y1: number, id: number): void => {
    for (let r = r0; r <= r1; r++) for (let y = y0; y <= y1; y++) for (let c = c0; c <= c1; c++) put(c, r, y, id);
  };
  const stair = (base: number, dir: number, top = false): number => base + (top ? 4 : 0) + (dir & 3);
  const slab = (base: number, top = false): number => base + (top ? 1 : 0);
  const trap = (base: number, top: boolean, open: boolean, towardWall: number): number => base + (top ? 8 : 0) + (open ? 4 : 0) + (towardWall & 3);
  const oakStair = (dir: number, top = false): number => stair(n.P.stair, dir, top);
  const oakSlab = (top = false): number => slab(n.P.slab, top);
  // a stripped log lying along the plan's c axis or along its r axis (whichever way the house is turned in the world)
  const beam = (alongC: boolean): number => {
    const along = alongC ? d.E : d.N;
    return pillarFor(n.stripped, along < 2 ? 1 : 0, 0, along < 2 ? 0 : 1);
  };
  const gate = (facing: number): number => n.P.gate + (facing >> 1);

  // ---- the floor and the foundation: oak planks under the cottage and under the porch ------------------------------------------------
  fill(2, 14, 0, 10, 0, 0, n.planks);
  fill(0, 1, 2, 12, 0, 0, n.planks);
  fill(2, 6, 11, 12, 0, 0, n.planks);

  // ---- the cottage walls: planks five high, white stripped posts, a ring of stripped logs on top ---------------------------------------
  for (let c = 2; c <= 14; c++) for (const r of [0, 10]) fill(c, c, r, r, 1, 5, n.planks);
  for (let r = 1; r <= 9; r++) for (const c of [2, 14]) fill(c, c, r, r, 1, 5, n.planks);
  for (const [c, r] of [[2, 0], [10, 0], [14, 0], [2, 10], [10, 10], [14, 10]] as const) fill(c, c, r, r, 1, 5, n.stripped);
  for (let c = 2; c <= 14; c++) for (const r of [0, 10]) put(c, r, 6, beam(true));
  for (let r = 1; r <= 9; r++) for (const c of [2, 14]) put(c, r, 6, beam(false));
  // the loft floor: planks over the whole house, with a well for the stair
  for (let r = 1; r <= 9; r++) {
    for (let c = 3; c <= 13; c++) {
      const well = c <= 4 && r >= 4;
      if (!well) put(c, r, 6, n.planks);
    }
  }

  // ---- windows: tall single panes ---------------------------------------------------------------------------------------------------
  for (const r of [2, 5, 8]) fill(14, 14, r, r, 2, 4, n.glass); // the east wall: three
  put(12, 0, 2, n.glass);
  put(12, 0, 3, n.glass);
  put(12, 0, 4, n.glass); // the back wall
  fill(2, 2, 6, 6, 2, 4, n.glass); // the west wall, looking into the porch
  fill(8, 8, 10, 10, 2, 4, n.glass); // the front wall
  put(12, 10, 3, n.glass);
  // the front door of the cottage, with a step up to it
  put(12, 10, 1, doorId(false, false, d.S, n.spruceKind));
  put(12, 10, 2, doorId(true, false, d.S, n.spruceKind));
  put(12, 11, 0, oakStair(d.N));
  // a doorway through to the porch
  put(5, 10, 1, B.AIR);
  put(5, 10, 2, B.AIR);

  // ---- the porch: a lean-to of planks three high wrapped round the west and the front -----------------------------------------------
  for (let r = 2; r <= 12; r++) fill(0, 0, r, r, 1, 3, n.planks);
  for (const c of [0, 1]) fill(c, c, 2, 2, 1, 3, n.planks);
  for (let c = 1; c <= 6; c++) fill(c, c, 12, 12, 1, 3, n.planks);
  fill(6, 6, 11, 11, 1, 3, n.planks);
  for (const r of [2, 12]) fill(0, 0, r, r, 1, 3, n.stripped);
  fill(6, 6, 12, 12, 1, 3, n.stripped);
  for (let r = 2; r <= 12; r++) put(0, r, 4, beam(false));
  for (let c = 1; c <= 6; c++) put(c, 12, 4, beam(true));
  for (const r of [5, 8]) fill(0, 0, r, r, 2, 3, n.glass); // windows on the west
  for (const c of [2, 4]) fill(c, c, 12, 12, 2, 3, n.glass); // windows on the front
  // the porch door
  put(3, 12, 1, doorId(false, false, d.S, n.spruceKind));
  put(3, 12, 2, doorId(true, false, d.S, n.spruceKind));
  put(3, 13, 0, oakStair(d.N));
  // a shed roof of deepslate brick rising to the cottage wall
  for (let r = 2; r <= 12; r++) {
    put(-1, r, 4, stair(n.brickStair, d.E));
    put(0, r, 5, stair(n.brickStair, d.E));
    put(1, r, 6, stair(n.brickStair, d.E));
  }
  put(-1, 13, 4, stair(n.brickStair, d.E));
  for (const c of [0, 1]) put(c, 13, 4, stair(n.brickStair, d.N));
  for (let c = 2; c <= 6; c++) {
    put(c, 13, 4, stair(n.brickStair, d.N));
    put(c, 12, 5, stair(n.brickStair, d.N));
    put(c, 11, 6, stair(n.brickStair, d.N));
  }
  // the stair roof's end against the cottage roof is left plain; a lantern lights each door
  put(2, 13, 3, lanternId(false, true));
  put(4, 13, 3, lanternId(false, true));

  // ---- the roof: the ridge runs north to south over c 8; stairs of deepslate brick, a slab along the ridge -------------------------
  const roofY = (c: number): number => (c <= 8 ? Math.min(6 + c, 13) : 6 + (16 - c)); // c 1 and 15 are the eaves (y 7), c 8 the ridge
  for (let r = -1; r <= 11; r++) {
    for (let k = 0; k <= 6; k++) {
      put(1 + k, r, 7 + k, stair(n.brickStair, d.E));
      put(15 - k, r, 7 + k, stair(n.brickStair, d.W));
    }
    put(8, r, 13, slab(n.brickSlab, true));
  }
  // the gables: planks up to the roof, with a window of glass and spruce fence in each peak
  for (const r of [0, 10]) {
    for (let c = 2; c <= 14; c++) fill(c, c, r, r, 7, roofY(c) - 1, n.planks);
    for (const c of [7, 9]) fill(c, c, r, r, 9, 10, n.glass);
    fill(8, 8, r, r, 9, 10, n.spruceFence);
    put(8, r, 13, n.planks); // close the ridge slot where the ridge slab meets the gable
  }
  put(8, 11, 12, lanternId(false, true));
  put(8, -1, 12, lanternId(false, true));
  // the recessed terrace in the east slope: a shallow notch cut out of the roof (the slope climbs on behind it), a floor of planks, posts and a rail
  for (let r = 3; r <= 7; r++) {
    for (let k = 0; k <= 2; k++) {
      for (let y = 7 + k; y <= 13; y++) put(15 - k, r, y, B.AIR);
    }
  }
  for (let r = 3; r <= 7; r++) put(15, r, 6, n.planks);
  for (const r of [3, 7]) fill(15, 15, r, r, 7, 8, n.stripped);
  for (let r = 4; r <= 6; r++) fill(15, 15, r, r, 7, 8, n.fence);

  // ---- inside: the loft bed under the north gable ---------------------------------------------------------------------------------------
  put(8, 2, 7, bedId(false, d.N));
  put(8, 1, 7, bedId(true, d.N));
  for (const c of [7, 8, 9]) put(c, 0, 7, stair(n.quartzStair, d.N)); // the headboard
  for (const c of [7, 8, 9]) put(c, 1, 8, stair(n.quartzStair, d.S, true)); // the canopy
  for (const c of [7, 9]) put(c, 1, 7, END_ROD);
  for (const [c, r] of [[7, 2], [9, 2], [7, 3], [8, 3], [9, 3], [7, 4], [9, 4]] as const) put(c, r, 7, n.pinkCarpet);
  // the stair up: two wide, climbing north along the west wall
  for (let r = 9; r >= 4; r--) {
    for (const c of [3, 4]) put(c, r, 1 + (9 - r), oakStair(d.N));
  }

  // ---- inside: the wall of chests along the north wall, and the workshop along the east wall ---------------------------------------------
  for (const r of [1, 2]) for (let c = 3; c <= 9; c++) fill(c, c, r, r, 1, 3, chestId(d.S, 0));
  for (const c of [3, 9]) put(c, 2, 4, lanternId(false, false));
  const bench = [BEEHIVE, CAULDRON, B.CRAFTING_TABLE, FLETCHING_TABLE, LOOM, SMITHING_TABLE, n.planks];
  bench.forEach((id, k) => put(13, 3 + k, 1, id));
  put(13, 3, 2, lanternId(false, false));
  put(13, 4, 2, n.pottedCornflower);
  put(13, 5, 2, BREWING_STAND);
  put(13, 6, 2, n.grindstone);
  put(13, 7, 2, n.pottedBluet);
  put(13, 8, 2, lanternId(false, false));
  put(13, 9, 2, STONECUTTER);
  // a counter of barrels under the front window, and a step beside it
  for (const c of [7, 8, 9]) {
    put(c, 9, 1, BARREL);
    put(c, 9, 2, n.planks);
  }
  put(6, 9, 1, oakStair(d.E));

  // ---- the front: hedges, lanterns on slab ledges, small awnings over the windows -------------------------------------------------------
  for (const c of [7, 8, 9, 10, 14]) {
    put(c, 11, 0, n.leaves);
    if (c !== 10) put(c, 11, 1, n.leaves);
  }
  for (const c of [11, 13]) {
    put(c, 11, 0, oakSlab());
    put(c, 11, 1, lanternId(false, false));
  }
  put(8, 11, 5, slab(n.spruceSlab));
  put(8, 11, 4, trap(n.spruceTrap, true, true, d.N));
  for (const c of [1, 2, 4, 5]) put(c, 13, 0, n.leaves);
  // the east side: a hedge under the three windows, with the slabs of an awning over each
  for (let r = 1; r <= 9; r++) put(15, r, 0, n.leaves);
  for (const r of [2, 5, 8]) {
    put(15, r, 1, n.leaves);
    put(15, r, 5, slab(n.spruceSlab));
  }
  // the west side: a hedge under the two porch windows
  for (const r of [5, 8]) {
    put(-1, r, 0, n.leaves);
    put(-1, r, 1, n.leaves);
  }
  for (const r of [4, 6, 7, 9]) put(-1, r, 0, n.leaves);
  // ivy at the back and front corners
  for (const [c, r] of [[15, -1], [15, 11], [1, -1]] as const) fill(c, r, r, r, 0, 2, n.leaves);
  for (const c of [4, 5, 6, 11, 12, 13]) put(c, -1, 0, n.leaves);

  // ---- the garden fence: along the front and up the east side, with a gate in front of the door ------------------------------------------
  for (let c = 7; c <= 16; c++) put(c, 13, 0, c === 12 ? gate(d.S) : n.fence);
  for (let r = -1; r <= 12; r++) put(16, r, 0, n.fence);
  void BLOCKS;
}

/** What the plan names that the game builds with a stand-in or approximates: the trapped chests are plain chests, and the exact shape of
 * the guide's roof, porch and terrace is read off the pictures and only approximated. */
export const OAK_HAVEN_STAND_INS = ['trapped chest -> chest', 'roof, porch and terrace -> approximated from the guide pictures', 'beehive, fletching table, end rod -> new blocks'] as const;

const SOLID_SHAPES = new Set(['cube', 'slab', 'stair', 'fence', 'wall', 'chest', 'table', 'cauldron', 'brewing_stand', 'cake']);
function goesLate(id: number): boolean {
  return IS_SOLID[id] !== 1 || !SOLID_SHAPES.has(BLOCKS[id].shape);
}

/**
 * Sets the house down in front of you: `facing` is the way you look (0 = +x, 1 = -x, 2 = +z, 3 = -z). Its front turns to you; the gate
 * in the garden fence lies two blocks ahead of (x, z). The floor stands on the ground layer `groundY` plus one. The ground under the lot
 * is levelled first (filled down to something solid, at most six deep) and the air above it cleared.
 */
export function placeOakHaven(world: HouseWorld, x: number, groundY: number, z: number, facing: number): { x0: number; z0: number; x1: number; z1: number } {
  const f = facing & 3;
  const right = [2, 3, 1, 0][f];
  const d: Dirs = { E: right, W: right ^ 1, S: f ^ 1, N: f };
  const [rx, rz] = BED_DIRS[right];
  const [fx, fz] = BED_DIRS[f];
  // r grows towards you, c to your right. The garden gate (c 12, r 13) is two blocks ahead.
  const toWorld = (c: number, r: number): [number, number] => [x + 2 * fx + (c - 12) * rx + (13 - r) * fx, z + 2 * fz + (c - 12) * rz + (13 - r) * fz];
  const cells = new Map<string, { x: number; y: number; z: number; id: number }>();
  const put: Put = (c, r, y, id) => {
    const [wx, wz] = toWorld(c, r);
    cells.set(`${wx},${y + 1},${wz}`, { x: wx, y: groundY + y + 1, z: wz, id });
  };
  oakHaven(put, d);

  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const { c0, c1, r0, r1, height } = OAK_HAVEN;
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
  void [LOOM, SMITHING_TABLE, CAULDRON];
  return { x0, z0, x1, z1 };
}
