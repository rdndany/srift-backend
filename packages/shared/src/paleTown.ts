import { B, BARREL, BED_DIRS, BLOCKS, GROVE, IS_SOLID, bedId, chestId, doorId, idByName, lanternId, pillarFor, woolId } from './blocks';
import { goesLate, placeBlueprint } from './blueprint';
import { OAK_HAVEN_BLUEPRINT, PALE_OAK_STARTER_HOUSE_BLUEPRINT, SIMPLE_PALE_OAK_HOUSE_BLUEPRINT } from './blueprints';
import { hash2 } from './noise';
import { townCave } from './paleCave';
import { clockTower, cobbleFountain, flowerShop, gardenFountain, gardenGate, hangingPlants, medievalLamp, wallTower, oldLamp, planterGarden, potKinds, roseGarden, stable, townBell, townGate, villageWall, windmill } from './paleDecor';
import type { HouseWorld } from './paleHouse';

/**
 * "Pale Town": a small Minecraft-style town built round the three finished houses (the Simple Pale Oak House, the Pale Oak Starter House and
 * Oak Haven) and a handful of smaller buildings in the same pale oak and deepslate tile. A gravel main street runs east to west with a
 * lane crossing it at a round paved plaza and its well; a row of houses stands on each side of the street, with market stalls by the plaza,
 * a fenced farm with crops and water channels, an orchard with a pond, lamp posts, gate arches at both ends of the street, and a lot of
 * trees, hedges, grass and wild flowers between and round everything.
 *
 * The town is drawn on a plan of its own: `x` runs east and `z` south, the plaza is (0, 0) and the north row of houses faces south onto
 * the street. `placePaleTown` turns that plan to suit the way you look, so the main street runs left to right in front of you and the
 * first row of houses faces you.
 */
export const PALE_TOWN = { halfX: 80, halfZ: 62, height: 36 } as const;
/** The village wall runs round the town at these plan coordinates (x = ±WALL_X, z = ±WALL_Z); the two gates are in its short sides, on the main street. */
const WALL_X = 69;
const WALL_Z = 51;

const ROT_IDX = [2, 3, 1, 0] as const;
/** Quarter turns (clockwise seen from above) of a direction index: 0 = +x, 1 = -x, 2 = +z, 3 = -z. */
const rotIdx = (i: number, k: number): number => {
  let r = i;
  for (let n = 0; n < k; n++) r = ROT_IDX[r];
  return r;
};
const rotPt = (x: number, z: number, k: number): [number, number] => (k === 0 ? [x, z] : k === 1 ? [-z, x] : k === 2 ? [-x, -z] : [z, -x]);

export interface Mat {
  P: typeof GROVE.paleOak;
  planks: number;
  stripped: number;
  fence: number;
  stair: number;
  slab: number;
  tileStair: number;
  tileSlab: number;
  tile: number;
  stoneBricks: number;
  brickSlab: number;
  brickStair: number;
  cobble: number;
  mossy: number;
}

function mats(): Mat {
  const P = GROVE.paleOak;
  const named = (n: string): number => {
    const id = idByName(n);
    if (!id) throw new Error(`pale town: no block named ${n}`);
    return id;
  };
  return {
    P,
    planks: P.planks,
    stripped: P.strippedLog,
    fence: P.fence,
    stair: P.stair,
    slab: P.slab,
    tileStair: named('deepslate_tiles_stairs'),
    tileSlab: named('deepslate_tiles_slab'),
    tile: named('deepslate_tiles'),
    stoneBricks: B.STONE_BRICKS,
    brickSlab: named('stone_brick_slab'),
    brickStair: named('stone_brick_stairs'),
    cobble: B.COBBLE,
    mossy: B.MOSSY_COBBLE,
  };
}

const MOSSY_BRICKS = idByName('mossy_stone_bricks') || B.STONE_BRICKS;
const stairOf = (base: number, dir: number, top = false): number => base + (top ? 4 : 0) + (dir & 3);
const slabOf = (base: number, top = false): number => base + (top ? 1 : 0);

/** A house-sized thing's own frame: `c` runs to its right and `r` towards its front (the street), `y` is the height above its floor. */
export interface Frame {
  put(c: number, r: number, y: number, id: number): void;
  fill(c0: number, c1: number, r0: number, r1: number, y0: number, y1: number, id: number): void;
  /** Directions in the world: east, west, front (south) and back (north) of the thing. */
  d: { E: number; W: number; S: number; N: number };
  /** The along-c and along-r axes as the axis a log lies on (see `Town.beam`). */
  beam(alongC: boolean): number;
  /** A stripped log of the given kind lying along the c axis (`true`) or the r axis (`false`). */
  log(block: number, alongC: boolean): number;
}

export class Town {
  readonly cells = new Map<string, { x: number; y: number; z: number; id: number }>();
  readonly claimed = new Set<string>();
  readonly m = mats();

  constructor(
    readonly world: HouseWorld,
    /** World position of the plaza (plan 0, 0). */
    readonly ox: number,
    readonly oz: number,
    readonly g: number,
    /** Quarter turns of the plan. */
    readonly k: number,
    readonly seed: number,
  ) {}

  /** The world x and z of a plan cell. */
  w(px: number, pz: number): [number, number] {
    const [rx, rz] = rotPt(px, pz, this.k);
    return [this.ox + rx, this.oz + rz];
  }

  /** Sets a block at a plan cell, `dy` over the ground layer (0 is the grass itself). */
  set(px: number, dy: number, pz: number, id: number): void {
    const [x, z] = this.w(px, pz);
    this.cells.set(`${x},${dy},${z}`, { x, y: this.g + dy, z, id });
  }

  get(px: number, dy: number, pz: number): number | undefined {
    const [x, z] = this.w(px, pz);
    return this.cells.get(`${x},${dy},${z}`)?.id;
  }

  claim(px: number, pz: number): void {
    const [x, z] = this.w(px, pz);
    this.claimed.add(`${x},${z}`);
  }

  isClaimed(px: number, pz: number): boolean {
    const [x, z] = this.w(px, pz);
    return this.claimed.has(`${x},${z}`);
  }

  claimRect(x0: number, x1: number, z0: number, z1: number): void {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.claim(x, z);
  }

  rand(salt: number, x: number, z: number): number {
    return hash2(this.seed + salt, x, z);
  }

  /** A log lying along a plan axis. */
  logAlong(axis: 'x' | 'z'): number {
    return this.logOf(this.m.stripped, axis);
  }

  /** Any log or stripped log lying along a plan axis. */
  logOf(block: number, axis: 'x' | 'z'): number {
    const worldX = (axis === 'x') !== (this.k % 2 === 1);
    return pillarFor(block, worldX ? 1 : 0, 0, worldX ? 0 : 1) || block;
  }

  /** Writes the batch into the world: what stands on its own first, then what needs a support. */
  flush(): void {
    const all = [...this.cells.values()];
    for (const late of [false, true]) for (const c of all) if (goesLate(c.id) === late) this.world.setBlock(c.x, c.y, c.z, c.id);
    this.cells.clear();
  }

  /**
   * A frame whose front-middle cell stands on plan (fx, fz), for a thing `w` wide and `depth` deep that faces plan direction `facing`
   * (the way you would look at it from the street: 3 = a thing on the north side of the street, whose front faces south).
   */
  frame(fx: number, fz: number, facing: number, w: number, depth: number): Frame {
    const right = [2, 3, 1, 0][facing & 3];
    const [rx, rz] = BED_DIRS[right];
    const [vx, vz] = BED_DIRS[facing & 3];
    const cm = (w - 1) >> 1;
    const ax = fx - cm * rx + (depth - 1) * vx;
    const az = fz - cm * rz + (depth - 1) * vz;
    const put = (c: number, r: number, y: number, id: number): void => this.set(ax + c * rx - r * vx, y + 1, az + c * rz - r * vz, id);
    const d = { E: rotIdx(right, this.k), W: rotIdx(right ^ 1, this.k), S: rotIdx(facing ^ 1, this.k), N: rotIdx(facing, this.k) };
    const alongX = (right < 2) as boolean; // does the frame's c axis run along plan x?
    return {
      put,
      fill: (c0, c1, r0, r1, y0, y1, id) => {
        for (let r = r0; r <= r1; r++) for (let y = y0; y <= y1; y++) for (let c = c0; c <= c1; c++) put(c, r, y, id);
      },
      d,
      beam: (alongC) => this.logAlong(alongC === alongX ? 'x' : 'z'),
      log: (block, alongC) => this.logOf(block, alongC === alongX ? 'x' : 'z'),
    };
  }

  /** Claims the ground a frame covers, with a margin. */
  claimFrame(fx: number, fz: number, facing: number, w: number, depth: number, margin = 1): void {
    const right = [2, 3, 1, 0][facing & 3];
    const [rx, rz] = BED_DIRS[right];
    const [vx, vz] = BED_DIRS[facing & 3];
    const cm = (w - 1) >> 1;
    const ax = fx - cm * rx + (depth - 1) * vx;
    const az = fz - cm * rz + (depth - 1) * vz;
    for (let r = -margin; r < depth + margin + 1; r++) for (let c = -margin; c < w + margin; c++) this.claim(ax + c * rx - r * vx, az + c * rz - r * vz);
  }
}

// ---- the small buildings -------------------------------------------------------------------------------------------------------

/** A cottage of pale oak with a gabled deepslate tile roof, a stone chimney, shutters and a bed, a chest and a bench inside. `w` is 7 or 9. */
function cottage(t: Town, fx: number, fz: number, facing: number, w: number, chimneyLeft: boolean): void {
  const n = t.m;
  const f = t.frame(fx, fz, facing, w, 6);
  const { put, fill, d } = f;
  const mid = w >> 1;
  const trap = (open: boolean, towardWall: number): number => n.P.trapdoor + (open ? 4 : 0) + (towardWall & 3);

  // floor, with a course of stone brick under the walls
  fill(0, w - 1, 0, 5, 0, 0, n.planks);
  for (let c = 0; c < w; c++) for (const r of [0, 5]) put(c, r, 0, n.stoneBricks);
  for (let r = 1; r <= 4; r++) for (const c of [0, w - 1]) put(c, r, 0, n.stoneBricks);
  // walls and white posts
  for (let c = 0; c < w; c++) for (const r of [0, 5]) fill(c, c, r, r, 1, 3, n.planks);
  for (let r = 1; r <= 4; r++) for (const c of [0, w - 1]) fill(c, c, r, r, 1, 3, n.planks);
  for (const c of [0, w - 1]) for (const r of [0, 5]) fill(c, c, r, r, 1, 3, n.stripped);
  // the ring beam, and a ceiling under the loft
  for (let c = 0; c < w; c++) for (const r of [0, 5]) put(c, r, 4, f.beam(true));
  for (let r = 1; r <= 4; r++) for (const c of [0, w - 1]) put(c, r, 4, f.beam(false));
  fill(1, w - 2, 1, 4, 4, 4, n.planks);
  // the front door with a step, two windows with open shutters
  put(mid, 5, 1, doorId(false, false, d.S, n.P.kind));
  put(mid, 5, 2, doorId(true, false, d.S, n.P.kind));
  put(mid, 6, 0, stairOf(n.stair, d.N));
  for (const c of [1, w - 2]) {
    put(c, 5, 2, B.PANE);
    put(c - 1, 6, 2, trap(true, d.N));
    put(c + 1, 6, 2, trap(true, d.N));
  }
  for (const r of [2, 3]) {
    put(0, r, 2, B.PANE);
    put(w - 1, r, 2, B.PANE);
  }
  put(mid, 0, 2, B.PANE);
  // the roof: tile stairs up to a flat ridge two wide, with a rake of stairs one block past each gable
  for (let c = -1; c <= w; c++) {
    put(c, 6, 4, stairOf(n.tileStair, d.N));
    put(c, 5, 5, stairOf(n.tileStair, d.N));
    put(c, 4, 6, stairOf(n.tileStair, d.N));
    put(c, -1, 4, stairOf(n.tileStair, d.S));
    put(c, 0, 5, stairOf(n.tileStair, d.S));
    put(c, 1, 6, stairOf(n.tileStair, d.S));
    put(c, 2, 6, n.tile);
    put(c, 3, 6, n.tile);
  }
  // the gable ends: planks up to the roof, with a small window
  for (const c of [0, w - 1]) fill(c, c, 1, 4, 5, 5, n.planks);
  for (const c of [0, w - 1]) put(c, 2, 5, B.PANE);
  // the chimney of stone brick, through the roof
  const chim = chimneyLeft ? 1 : w - 2;
  fill(chim, chim, 1, 1, 1, 8, n.stoneBricks);
  put(chim, 1, 9, slabOf(n.brickSlab));
  // inside: a bed in the back corner, a chest and a crafting table by the door, a lantern from the ceiling
  const bedC = chimneyLeft ? w - 2 : 1;
  put(bedC, 2, 1, bedId(false, d.N));
  put(bedC, 1, 1, bedId(true, d.N));
  put(chimneyLeft ? 1 : w - 2, 4, 1, chestId(d.S, 0));
  put(chimneyLeft ? 2 : w - 3, 4, 1, B.CRAFTING_TABLE);
  put(mid, 3, 3, lanternId(false, true));
  // a lantern on a post either side of the door
  for (const c of [mid - 1, mid + 1]) {
    put(c, 6, 1, n.fence);
    put(c, 6, 2, lanternId(false, false));
  }
  t.claimFrame(fx, fz, facing, w, 6, 1);
}

/** A market stall: four posts, a striped awning, a counter with produce on it and barrels behind. */
function stall(t: Town, fx: number, fz: number, facing: number, colour: number, goods: readonly number[]): void {
  const n = t.m;
  const f = t.frame(fx, fz, facing, 5, 3);
  const { put, fill, d } = f;
  for (const c of [0, 4]) for (const r of [0, 2]) fill(c, c, r, r, 1, 2, n.fence);
  fill(1, 3, 0, 0, 1, 2, n.planks);
  for (let r = -1; r <= 3; r++) for (let c = -1; c <= 5; c++) put(c, r, 3, woolId(c % 2 === 0 ? colour : 0));
  for (let c = 1; c <= 3; c++) {
    put(c, 2, 1, n.planks);
    put(c, 2, 2, goods[(c - 1) % goods.length]);
  }
  put(1, 1, 1, BARREL);
  put(3, 1, 1, BARREL);
  put(2, 1, 1, n.planks);
  put(2, 1, 2, lanternId(false, true));
  void d;
  t.claimFrame(fx, fz, facing, 5, 3, 1);
}

/** The well: a stone ring with water in it, four pale oak posts and a little tile roof. Centred on the plan cell (0, 0). */
function well(t: Town): void {
  const n = t.m;
  const at = (x: number, dy: number, z: number, id: number): void => t.set(x, dy, z, id);
  for (let z = -1; z <= 1; z++) {
    for (let x = -1; x <= 1; x++) {
      if (x === 0 && z === 0) {
        at(x, -1, z, B.WATER);
        at(x, 0, z, B.WATER);
        continue;
      }
      at(x, 0, z, n.cobble);
      const corner = x !== 0 && z !== 0;
      if (corner) {
        at(x, 1, z, n.cobble);
        at(x, 2, z, n.fence);
        at(x, 3, z, n.fence);
      } else {
        at(x, 1, z, slabOf(n.brickSlab));
      }
    }
  }
  const inward = (x: number, z: number): number => {
    const dir = Math.abs(x) >= Math.abs(z) ? (x < 0 ? 0 : 1) : z < 0 ? 2 : 3;
    return rotIdx(dir, t.k);
  };
  for (let z = -2; z <= 2; z++) {
    for (let x = -2; x <= 2; x++) {
      const ring = Math.max(Math.abs(x), Math.abs(z)) === 2;
      at(x, 4, z, ring ? stairOf(n.tileStair, inward(x, z)) : n.tile);
    }
  }
  at(0, 5, 0, n.tile);
  at(0, 6, 0, slabOf(n.tileSlab));
}

// ---- the land: paths, trees, plants -------------------------------------------------------------------------------------------

type Flower = number;

function flowerKinds(): Flower[] {
  const named = (s: string): number => idByName(s) || B.DANDELION;
  return [B.DANDELION, B.ROSE, B.CORNFLOWER, B.ALLIUM, B.TULIP_RED, B.TULIP_PINK, B.TULIP_WHITE, B.BLUE_ORCHID, named('azure_bluet'), named('oxeye_daisy')];
}

const inTown = (x: number, z: number): boolean => Math.abs(x) <= PALE_TOWN.halfX - 1 && Math.abs(z) <= PALE_TOWN.halfZ - 1;

/** What the plan lays on the ground here (gravel streets, the plaza, the curbs), or 0 for plain grass. */
function pavingAt(t: Town, x: number, z: number): number {
  const n = t.m;
  const r = t.rand(11, x, z);
  const d2 = x * x + z * z;
  if (d2 <= 81) {
    if (d2 <= 16) return r < 0.7 ? n.stoneBricks : MOSSY_BRICKS;
    if (d2 <= 49) return ((x + z) & 1) === 0 ? n.stoneBricks : r < 0.6 ? n.cobble : n.stoneBricks;
    return r < 0.5 ? n.cobble : r < 0.8 ? n.mossy : B.GRAVEL;
  }
  const gravel = r < 0.55 ? B.GRAVEL : r < 0.72 ? B.COARSE_DIRT : r < 0.9 ? n.cobble : n.mossy;
  if (Math.abs(z) <= 2 && Math.abs(x) <= PALE_TOWN.halfX - 2) return gravel;
  if (Math.abs(z) === 3 && Math.abs(x) <= PALE_TOWN.halfX - 2) return r < 0.7 ? n.cobble : n.mossy;
  if (Math.abs(x) <= 1 && z >= -46 && z <= 46) return gravel;
  return 0;
}

function tree(t: Town, x: number, z: number, kind: 'oak' | 'birch' | 'cherry'): void {
  const log = kind === 'oak' ? B.LOG : kind === 'birch' ? B.BIRCH_LOG : B.CHERRY_LOG;
  const leaf = kind === 'oak' ? B.LEAVES : kind === 'birch' ? B.BIRCH_LEAVES : B.CHERRY_LEAVES;
  const h = 4 + Math.floor(t.rand(31, x, z) * 3);
  const layers: [number, number][] = [
    [h - 1, 2],
    [h, 2],
    [h + 1, 1],
    [h + 2, 1],
  ];
  layers.forEach(([dy, rad], i) => {
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const corner = Math.abs(dx) === rad && Math.abs(dz) === rad;
        if (corner && (i === 3 || t.rand(32 + i, x + dx, z + dz) < 0.5)) continue;
        if (dx === 0 && dz === 0 && dy <= h) continue;
        t.set(x + dx, dy + 1, z + dz, leaf);
      }
    }
  });
  for (let y = 1; y <= h; y++) t.set(x, y, z, log);
  t.claimRect(x - 2, x + 2, z - 2, z + 2);
}

/** The fenced farm: beds of crops between channels of water, a gate, a scarecrow and hay. */
function farm(t: Town, x0: number, z0: number, x1: number, z1: number): void {
  const n = t.m;
  const crops = [[B.WHEAT_2, B.WHEAT_3], [B.CARROT_2, B.CARROT_3], [B.POTATO_2, B.POTATO_3]];
  const gateX = (x0 + x1) >> 1;
  const gateDir = rotIdx(3, t.k);
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      t.claim(x, z);
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      if (edge) {
        t.set(x, 1, z, z === z0 && x === gateX ? n.P.gate + (gateDir >> 1) : n.fence);
        continue;
      }
      const row = z - z0 - 1;
      if (row === 0 && Math.abs(x - gateX) <= 1) {
        t.set(x, 0, z, B.GRAVEL); // the path in from the gate
        continue;
      }
      if (row % 5 === 2) {
        t.set(x, 0, z, B.WATER);
        continue;
      }
      t.set(x, 0, z, B.FARMLAND);
      const kind = crops[(Math.floor((row - 0) / 5) + ((x - x0) >> 3)) % 3];
      t.set(x, 1, z, t.rand(41, x, z) < 0.5 ? kind[0] : kind[1]);
    }
  }
  // a scarecrow in the middle of the first bed, and hay at the corners
  const sx = x0 + 6;
  const sz = z0 + 2;
  t.set(sx, 1, sz, n.fence);
  t.set(sx, 2, sz, n.fence);
  t.set(sx, 3, sz, B.PUMPKIN);
  t.set(sx - 1, 2, sz, woolId(4));
  t.set(sx + 1, 2, sz, woolId(4));
  for (const [hx, hz] of [[x1 + 1, z0], [x1 + 1, z0 + 1], [x0 - 1, z1], [x0 - 1, z1 - 1]] as const) {
    t.set(hx, 1, hz, woolId(4));
    t.claim(hx, hz);
  }
}

/** A pond with a rim of stones and reeds of tall grass. */
function pond(t: Town, cx: number, cz: number, rx: number, rz: number): void {
  for (let z = cz - rz - 2; z <= cz + rz + 2; z++) {
    for (let x = cx - rx - 2; x <= cx + rx + 2; x++) {
      const e = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2;
      const wobble = t.rand(51, x, z) * 0.25;
      if (e <= 1 - wobble) {
        t.set(x, 0, z, B.WATER);
        t.claim(x, z);
      } else if (e <= 1.7) {
        if (t.rand(52, x, z) < 0.45) t.set(x, 0, z, t.rand(53, x, z) < 0.5 ? t.m.mossy : B.COARSE_DIRT);
        t.claim(x, z);
      }
    }
  }
}

/** Sets the whole town down: `facing` is the way you look; the plaza lies 60 blocks ahead of (x, z) so the town starts in front of you. */
export function placePaleTown(world: HouseWorld, x: number, groundY: number, z: number, facing: number): { x0: number; z0: number; x1: number; z1: number } {
  const f = facing & 3;
  // the plan's north (-z) must point the way you look
  const k = [1, 3, 2, 0][f];
  const [fx, fz] = BED_DIRS[f];
  const ox = x + 70 * fx;
  const oz = z + 70 * fz;
  const t = new Town(world, ox, oz, groundY, k, 2036);
  const g = groundY;

  // ---- the ground: levelled, cleared and grassed over the whole plan -------------------------------------------------------------
  let wx0 = Infinity;
  let wx1 = -Infinity;
  let wz0 = Infinity;
  let wz1 = -Infinity;
  for (let pz = -PALE_TOWN.halfZ; pz < PALE_TOWN.halfZ; pz++) {
    for (let px = -PALE_TOWN.halfX; px < PALE_TOWN.halfX; px++) {
      const [wx, wz] = t.w(px, pz);
      wx0 = Math.min(wx0, wx);
      wx1 = Math.max(wx1, wx);
      wz0 = Math.min(wz0, wz);
      wz1 = Math.max(wz1, wz);
      for (let y = g + PALE_TOWN.height; y > g; y--) if (world.getBlock(wx, y, wz) !== B.AIR) world.setBlock(wx, y, wz, B.AIR);
      for (let y = g - 1; y >= g - 6; y--) {
        if (IS_SOLID[world.getBlock(wx, y, wz)] === 1) break;
        world.setBlock(wx, y, wz, y === g - 1 ? B.DIRT : B.STONE);
      }
      world.setBlock(wx, g, wz, B.GRASS);
    }
  }

  // ---- paving: the streets, the plaza, the curbs -------------------------------------------------------------------------------------
  for (let pz = -PALE_TOWN.halfZ + 1; pz < PALE_TOWN.halfZ - 1; pz++) {
    for (let px = -PALE_TOWN.halfX + 1; px < PALE_TOWN.halfX - 1; px++) {
      const id = pavingAt(t, px, pz);
      if (id) {
        t.set(px, 0, pz, id);
        t.claim(px, pz);
      }
    }
  }
  // the paths from the doors to the street (drawn before the houses, which draw over what they cover)
  const path = (px: number, pzA: number, pzB: number): void => {
    for (let pz = Math.min(pzA, pzB); pz <= Math.max(pzA, pzB); pz++) {
      for (let dx = -1; dx <= 1; dx++) {
        t.set(px + dx, 0, pz, t.rand(12, px + dx, pz) < 0.7 ? B.GRAVEL : t.m.cobble);
        t.claim(px + dx, pz);
      }
    }
  };
  t.flush();

  // ---- the three finished houses -----------------------------------------------------------------------------------------------------
  const blue = (data: typeof OAK_HAVEN_BLUEPRINT, fxp: number, fzp: number, planFacing: number): void => {
    const wf = rotIdx(planFacing, k);
    const v = data.facings[wf];
    const [wxp, wzp] = t.w(fxp, fzp);
    // anchor so the middle of the house's front edge lands on the plan point
    const midX = Math.round((v.x0 + v.x1) / 2);
    const midZ = Math.round((v.z0 + v.z1) / 2);
    const ax = wf === 0 ? wxp - v.x0 : wf === 1 ? wxp - v.x1 : wxp - midX;
    const az = wf === 2 ? wzp - v.z0 : wf === 3 ? wzp - v.z1 : wzp - midZ;
    const b = placeBlueprint(world, data, ax, g, az, wf);
    for (let zz = b.z0 - 1; zz <= b.z1 + 1; zz++) for (let xx = b.x0 - 1; xx <= b.x1 + 1; xx++) t.claimed.add(`${xx},${zz}`);
  };
  // north row: the houses face south onto the street (you look north at them), south row: they face north
  path(-47, -5, -4);
  path(-27, -5, -4);
  path(49, -5, -4);
  t.flush();
  blue(SIMPLE_PALE_OAK_HOUSE_BLUEPRINT, -47, -6, 3);
  blue(PALE_OAK_STARTER_HOUSE_BLUEPRINT, -27, -6, 3);
  blue(OAK_HAVEN_BLUEPRINT, 49, -6, 3);

  // ---- the plaza, the well and what stands round it ----------------------------------------------------------------------------------------
  well(t);
  const benchDir = (dir: number): number => rotIdx(dir, k);
  for (const [bx, bz, dir] of [[5, 5, 0], [5, 6, 0], [-5, 5, 1], [-5, 6, 1], [5, -5, 0], [5, -6, 0], [-5, -5, 1], [-5, -6, 1]] as const) {
    t.set(bx, 1, bz, stairOf(t.m.stair, benchDir(dir)));
  }
  for (const [lx, lz] of [[-4, -8], [4, -8], [-4, 8], [4, 8]] as const) medievalLamp(t, lx, lz, true);
  const pots = potKinds();
  stall(t, -11, 6, 2, 11, [B.MELON, B.PUMPKIN, B.MELON]);
  stall(t, 11, 6, 2, 4, [B.PUMPKIN, B.MELON, B.PUMPKIN]);
  flowerShop(t, -12, -6, 3); // the Flower Shop, on the north side of the plaza
  stall(t, 11, -6, 3, 5, [pots[0], pots[1], pots[2], pots[3]]); // the Plant Market Stall: a green awning, pots of plants on the counter
  stall(t, -22, 6, 2, 14, [B.PUMPKIN, B.PUMPKIN, B.MELON]); // a butcher's stall in red and white

  // ---- the smaller houses: three on the north side, three on the south -------------------------------------------------------------------
  cottage(t, -63, -6, 3, 7, true);
  cottage(t, 21, -6, 3, 7, false);
  cottage(t, 33, -6, 3, 9, true);
  cottage(t, -56, 6, 2, 9, false);
  cottage(t, -36, 6, 2, 7, true);
  cottage(t, 22, 6, 2, 9, false);
  for (const cx of [-63, 21, 33]) path(cx, -5, -4);
  for (const cx of [-56, -36, 22]) path(cx, 4, 5);

  // ---- the farm, the orchard and the pond ----------------------------------------------------------------------------------------------------
  farm(t, 30, 16, 64, 36);
  pond(t, -10, 33, 6, 4);
  t.flush();

  // ---- lamp posts along the street and the lanes, and the gate arches ------------------------------------------------------------------------
  for (const lx of [-60, -30, 30, 60]) {
    medievalLamp(t, lx, -3, true);
    medievalLamp(t, lx, 3, true);
  }
  for (const lz of [-30, 16, 30, 42]) {
    oldLamp(t, -2, lz);
    oldLamp(t, 2, lz);
  }
  townGate(t, -69);
  townGate(t, 69);
  // the village wall runs all the way round the town, its two long sides in one piece and its short sides in two pieces with the gate between, and a tower in every corner
  const lenX = WALL_X * 2 + 1;
  villageWall(t, 0, -WALL_Z, 3, lenX);
  villageWall(t, 0, WALL_Z, 2, lenX);
  const lenZ = WALL_Z - 5; // from the gate pillar to the corner
  const midZ = (WALL_Z + 6) / 2;
  villageWall(t, WALL_X, Math.floor(midZ), 0, lenZ);
  villageWall(t, WALL_X, -Math.ceil(midZ), 0, lenZ);
  villageWall(t, -WALL_X, Math.ceil(midZ), 1, lenZ);
  villageWall(t, -WALL_X, -Math.floor(midZ), 1, lenZ);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) wallTower(t, sx * WALL_X, sz * WALL_Z);
  // keep the way in to each gate clear outside the wall
  t.claimRect(WALL_X + 1, PALE_TOWN.halfX - 1, -9, 9);
  t.claimRect(-PALE_TOWN.halfX + 1, -WALL_X - 1, -9, 9);

  // ---- the decorations: the bell and the clock tower on the north lane, two fountains, the rose garden, planters, gates, the windmill and the stable
  townBell(t, 0, -15, 3);
  clockTower(t, 0, -34, 3);
  gardenGate(t, 0, -24, 3);
  gardenGate(t, 0, 24, 2);
  cobbleFountain(t, 45, 10);
  gardenFountain(t, -14, 19);
  roseGarden(t, 13, 27);
  hangingPlants(t, -24, 17, 2);
  for (const [px, pz] of [[-45, 10], [-29, 10], [60, 10]] as const) planterGarden(t, px, pz);
  windmill(t, 47, 40, 2);
  stable(t, 60, 40, 2);
  // the Undercroft: a cellar house in the north-west, with a stair down to a timbered hall and a cavern, where newcomers wake up
  townCave(t);
  t.flush();

  // ---- trees: a belt round the edge, a few between the houses, the orchard in the south-west ------------------------------------------------
  const free = (x: number, zc: number, r = 2): boolean => {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (t.isClaimed(x + dx, zc + dz)) return false;
    return true;
  };
  const kindAt = (x: number, zc: number, salt: number, cherry: number): 'oak' | 'birch' | 'cherry' => {
    const r = t.rand(salt, x, zc);
    return r < cherry ? 'cherry' : r < cherry + (1 - cherry) * 0.45 ? 'birch' : 'oak';
  };
  // the orchard: rows of trees, ringed by flowers later
  for (let oz2 = 22; oz2 <= 48; oz2 += 6) {
    for (let ox2 = -68; ox2 <= -22; ox2 += 6) {
      const jx = Math.floor(t.rand(61, ox2, oz2) * 3) - 1;
      const jz = Math.floor(t.rand(62, ox2, oz2) * 3) - 1;
      const tx = ox2 + jx;
      const tz = oz2 + jz;
      if (inTown(tx, tz) && free(tx, tz)) tree(t, tx, tz, kindAt(tx, tz, 63, 0.4));
    }
  }
  // the end of the north lane: a big cherry tree and a bench
  if (free(0, -48)) tree(t, 0, -48, 'cherry');
  // the belt and the scatter
  for (let pz = -PALE_TOWN.halfZ + 3; pz < PALE_TOWN.halfZ - 3; pz++) {
    for (let px = -PALE_TOWN.halfX + 3; px < PALE_TOWN.halfX - 3; px++) {
      const edge = Math.min(PALE_TOWN.halfX - Math.abs(px), PALE_TOWN.halfZ - Math.abs(pz));
      const chance = edge < 9 ? 0.07 : edge < 14 ? 0.025 : 0.006;
      if (t.rand(71, px, pz) < chance && free(px, pz)) tree(t, px, pz, kindAt(px, pz, 72, 0.25));
    }
  }
  t.flush();

  // ---- the green: tall grass, ferns, bushes and patches of wild flowers on every free cell -----------------------------------------------------
  const flowers = flowerKinds();
  for (let pz = -PALE_TOWN.halfZ + 1; pz < PALE_TOWN.halfZ - 1; pz++) {
    for (let px = -PALE_TOWN.halfX + 1; px < PALE_TOWN.halfX - 1; px++) {
      if (t.isClaimed(px, pz)) continue;
      const [wx, wz] = t.w(px, pz);
      if (world.getBlock(wx, g + 1, wz) !== B.AIR || world.getBlock(wx, g, wz) !== B.GRASS) continue;
      if (t.cells.has(`${wx},1,${wz}`)) continue;
      const r = t.rand(81, px, pz);
      const patch = t.rand(82, Math.floor(px / 5), Math.floor(pz / 5));
      const nearStreet = Math.abs(pz) <= 5 && Math.abs(px) <= PALE_TOWN.halfX - 2;
      const outside = Math.abs(px) > WALL_X + 1 || Math.abs(pz) > WALL_Z + 1;
      if (outside) {
        // outside the wall: bushes right against it, then flowers and long grass, thinning out into the trees
        const gap = Math.min(Math.abs(px) - WALL_X, Math.abs(pz) - WALL_Z);
        if (r < (gap <= 3 ? 0.4 : 0.14)) {
          t.set(px, 1, pz, B.LEAVES);
          if (t.rand(84, px, pz) < 0.5) t.set(px, 2, pz, B.LEAVES);
        } else if (patch < 0.45 && r < 0.62) t.set(px, 1, pz, flowers[Math.floor(patch * 100) % flowers.length]);
        else if (r < 0.75) t.set(px, 1, pz, t.rand(85, px, pz) < 0.15 ? B.FERN : B.TALL_GRASS);
        continue;
      }
      if (patch < 0.3 && r < 0.45) {
        t.set(px, 1, pz, flowers[Math.floor(patch * 100) % flowers.length]);
      } else if (nearStreet && r < 0.1) {
        t.set(px, 1, pz, B.LEAVES);
        if (t.rand(83, px, pz) < 0.5) t.set(px, 2, pz, B.LEAVES);
      } else if (r < 0.14) {
        t.set(px, 1, pz, B.TALL_GRASS);
      } else if (r < 0.155) {
        t.set(px, 1, pz, B.FERN);
      } else if (r < 0.165) {
        t.set(px, 1, pz, B.LEAVES);
      }
    }
  }
  t.flush();
  void BLOCKS;
  return { x0: wx0, z0: wz0, x1: wx1, z1: wz1 };
}
