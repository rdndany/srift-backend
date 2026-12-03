import { B, BARREL, BLAST_FURNACE, LECTERN, SMOKER, bedId, chestId, doorId, idByName, lanternId } from './blocks';
import type { Town } from './paleTown';

/**
 * The Undercroft of Pale Town: a cave under the north-west of the town where newcomers wake up. A small stone-and-pale-oak cellar house
 * stands beside the north lane; a stair from its floor goes fourteen blocks down to a timbered hall (cots, a healer's bookshelves and
 * enchanting table, workbenches, chests, lanterns on chains), and a short tunnel leads from the hall to a natural cavern with a pool,
 * moss, dripstone and a little ore. The hall takes its look from the "Underground Starter Base" guide on wbuilds.app: a dug-in room
 * of spruce and oak planks, red carpet, bookshelves, an enchanting table, barrels and chests.
 *
 * Everything below ground is boxed in by blocks of its own (stone brick, planks, rock), so it stays a sealed room whatever the natural
 * ground round it is made of.
 */

const nm = (n: string): number => {
  const id = idByName(n);
  if (!id) throw new Error(`pale cave: no block named ${n}`);
  return id;
};

const ROT_IDX = [2, 3, 1, 0] as const;
const rotIdx = (i: number, k: number): number => {
  let r = i;
  for (let n = 0; n < k; n++) r = ROT_IDX[r];
  return r;
};
const stairOf = (base: number, dir: number): number => base + (dir & 3);
const slabOf = (base: number): number => base;

/** The cellar house, the stair and the hall, in plan coordinates (x east, z south, the plaza at 0, 0). */
export const CAVE_SITE = {
  /** The cellar house: front-middle cell (its door faces east, onto the path to the north lane). */
  doorX: -30,
  midZ: -27,
  /** How far under the grass the floor of the hall lies (dy of the floor blocks). */
  floor: -14,
  /** x of the first hall column (lx = 0), the hall growing west from it; z of its north row. */
  hallX: -50,
  hallZ: -33,
  /** The cave and the stair lie inside this box (x and z, inclusive, in plan coordinates): below the ground there it is the Undercroft. */
  box: { x0: -70, x1: -28, z0: -54, z1: -18 },
} as const;

/** Twelve places to wake up on (plan coordinates of the middle of a block), in the hall, in front of the healer. */
export const CAVE_SPAWNS: readonly { x: number; z: number }[] = [-62.5, -60.5, -58.5, -56.5].flatMap((x) => [-29.5, -27.5, -25.5].map((z) => ({ x, z })));

const HALL_W = 16;
const HALL_D = 13;
const HALL_TOP = 5;
const F = CAVE_SITE.floor;
const px = (lx: number): number => CAVE_SITE.hallX - lx;
const pz = (lz: number): number => CAVE_SITE.hallZ + lz;

/** Height of the timbered rooms over a hall cell (lx runs west from the stair, lz south from the north wall): the hall, the passage from the stair, the tunnel to the cavern. */
function timberTop(lx: number, lz: number): number {
  if (lx >= 0 && lx < HALL_W && lz >= 0 && lz < HALL_D) return HALL_TOP;
  if (lx >= -3 && lx <= -1 && lz >= 5 && lz <= 7) return 4;
  if (lx >= 7 && lx <= 9 && lz >= -6 && lz <= -1) return 4;
  return 0;
}

const CAVERN = { x: -58, z: -45, rx: 9, rz: 7 };

export function cavernTop(t: Town, x: number, z: number): number {
  const dx = (x + 0.5 - CAVERN.x) / CAVERN.rx;
  const dz = (z + 0.5 - CAVERN.z) / CAVERN.rz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= 1) return 0;
  return 3 + Math.floor(3.5 * (1 - d2) + t.rand(80, x, z) * 0.9);
}

/** The small house over the stair. */
function cellarHouse(t: Town): void {
  const n = t.m;
  const W = 9;
  const D = 9;
  const f = t.frame(CAVE_SITE.doorX, CAVE_SITE.midZ, 1, W, D);
  const { put, fill, d } = f;
  const pane = B.PANE;
  // floor and the stone-brick course under the walls
  fill(0, W - 1, 0, D - 1, 0, 0, n.planks);
  for (let c = 0; c < W; c++) for (const r of [0, D - 1]) put(c, r, 0, n.stoneBricks);
  for (let r = 1; r <= D - 2; r++) for (const c of [0, W - 1]) put(c, r, 0, n.stoneBricks);
  // walls, white corner posts, the ring beam and the ceiling
  for (let c = 0; c < W; c++) for (const r of [0, D - 1]) fill(c, c, r, r, 1, 3, n.planks);
  for (let r = 1; r <= D - 2; r++) for (const c of [0, W - 1]) fill(c, c, r, r, 1, 3, n.planks);
  for (const c of [0, W - 1]) for (const r of [0, D - 1]) fill(c, c, r, r, 1, 3, n.stripped);
  for (let c = 0; c < W; c++) for (const r of [0, D - 1]) put(c, r, 4, f.beam(true));
  for (let r = 1; r <= D - 2; r++) for (const c of [0, W - 1]) put(c, r, 4, f.beam(false));
  fill(1, W - 2, 1, D - 2, 4, 4, n.planks);
  // windows, the door with its step, a lantern on a post each side
  for (const c of [2, 6]) put(c, 0, 2, pane);
  for (const r of [2, 6]) {
    put(0, r, 2, pane);
    put(W - 1, r, 2, pane);
  }
  for (const c of [1, 7]) put(c, D - 1, 2, pane);
  put(4, D - 1, 1, doorId(false, false, d.S, n.P.kind));
  put(4, D - 1, 2, doorId(true, false, d.S, n.P.kind));
  put(4, D, 0, stairOf(n.stair, d.N));
  for (const c of [3, 5]) {
    put(c, D, 1, n.fence);
    put(c, D, 2, lanternId(false, false));
  }
  // the roof: a hip of tile stairs, five layers up to one block
  for (let i = 0; i <= 4; i++) {
    const c0 = -1 + i;
    const c1 = W - i;
    const r0 = -1 + i;
    const r1 = D - i;
    for (let c = c0; c <= c1; c++) {
      put(c, r1, 4 + i, stairOf(n.tileStair, d.N));
      put(c, r0, 4 + i, stairOf(n.tileStair, d.S));
    }
    for (let r = r0 + 1; r <= r1 - 1; r++) {
      put(c1, r, 4 + i, stairOf(n.tileStair, d.W));
      put(c0, r, 4 + i, stairOf(n.tileStair, d.E));
    }
  }
  put(4, 4, 8, n.tile);
  put(4, 4, 9, slabOf(n.tileSlab));
  // inside: books along the back wall, a chest and a barrel, lanterns from the ceiling
  for (const c of [1, 2]) for (const y of [1, 2]) put(c, 1, y, B.BOOKSHELF);
  put(7, 1, 1, chestId(d.S, 0));
  put(7, 2, 1, BARREL);
  put(1, 7, 1, BARREL);
  for (const [c, r] of [[2, 2], [6, 2], [2, 6], [6, 6]] as const) put(c, r, 3, lanternId(false, true));
  t.claimRect(CAVE_SITE.doorX - D - 1, CAVE_SITE.doorX + 2, CAVE_SITE.midZ - 6, CAVE_SITE.midZ + 6);
}

/** The path from the house to the north lane, three wide. */
function cellarPath(t: Town): void {
  for (let x = CAVE_SITE.doorX + 1; x <= -3; x++) {
    for (let z = CAVE_SITE.midZ - 1; z <= CAVE_SITE.midZ + 1; z++) {
      t.set(x, 0, z, t.rand(15, x, z) < 0.7 ? B.GRAVEL : t.m.cobble);
      t.claim(x, z);
    }
  }
  for (let x = CAVE_SITE.doorX + 2; x <= -6; x += 8) {
    t.set(x, 1, CAVE_SITE.midZ - 2, nm('spruce_fence'));
    t.set(x, 2, CAVE_SITE.midZ - 2, lanternId(false, false));
    t.claim(x, CAVE_SITE.midZ - 2);
  }
}

/** The stair from the house floor down to the hall, three wide, a stone-brick step for every block, with a passage at its foot. */
function cellarStair(t: Town): void {
  const n = t.m;
  const z0 = CAVE_SITE.midZ - 1;
  const z1 = CAVE_SITE.midZ + 1;
  const step = stairOf(n.brickStair, rotIdx(0, t.k));
  const steps = 15;
  for (let k = 0; k < steps; k++) {
    const x = CAVE_SITE.doorX - 2 - k;
    const y = 1 - k;
    const topAir = k <= 5 ? 4 : y + 4;
    for (let z = z0 - 1; z <= z1 + 1; z++) {
      const wall = z === z0 - 1 || z === z1 + 1;
      // the rock round the cut: walls up to the roof (inside the house only up to its floor), and the floor under each step
      t.set(x, y - 1, z, n.stoneBricks);
      if (wall) for (let dy = y; dy <= (k >= 6 ? y + 5 : 0); dy++) t.set(x, dy, z, n.stoneBricks);
      else {
        for (let dy = y + 1; dy <= topAir; dy++) t.set(x, dy, z, B.AIR);
        t.set(x, y, z, step);
        if (k >= 6) t.set(x, y + 5, z, n.stoneBricks);
      }
    }
    if (k >= 6 && k % 4 === 3) t.set(x, y + 4, k % 8 === 3 ? z0 : z1, lanternId(false, true));
  }
}

/** The hall: its floor, walls, roof, lights, cots, books and benches. */
function hall(t: Town): void {
  const n = t.m;
  const planks = nm('spruce_planks');
  const dark = nm('dark_oak_planks');
  const log = nm('stripped_spruce_log');
  const red = nm('red_wool');
  const candle = nm('red_candle');
  const fern = nm('potted_fern');
  const azalea = nm('potted_azalea');
  const logAlong = (axis: 'x' | 'z'): number => t.logOf(log, axis);
  const set = (lx: number, dy: number, lz: number, id: number): void => t.set(px(lx), dy, pz(lz), id);
  const top = timberTop;

  // air, floor and roof
  const cells: [number, number][] = [];
  for (let lz = -6; lz < HALL_D; lz++) for (let lx = -3; lx < HALL_W; lx++) if (top(lx, lz) > 0) cells.push([lx, lz]);
  for (const [lx, lz] of cells) {
    const h = top(lx, lz);
    const rim = lx === 0 || lx === HALL_W - 1 || lz === 0 || lz === HALL_D - 1;
    const runway = lz >= 5 && lz <= 7 && lx >= -3 && lx <= 14;
    set(lx, F - 1, lz, n.stoneBricks);
    set(lx, F, lz, runway ? red : lz < 0 ? dark : rim ? dark : planks);
    for (let dy = F + 1; dy <= F + h; dy++) set(lx, dy, lz, B.AIR);
    set(lx, F + h + 1, lz, lx >= 0 && lx % 4 === 0 && lz >= 0 && lz < HALL_D ? logAlong('z') : planks);
    t.claim(px(lx), pz(lz));
  }

  // walls: stone brick course, spruce above, log pillars at the corners, the doorways and every fourth block
  for (let lz = -7; lz <= HALL_D; lz++) {
    for (let lx = -4; lx <= HALL_W; lx++) {
      if (top(lx, lz) > 0 || cavernTop(t, px(lx), pz(lz)) > 0) continue;
      let h = 0;
      let sideX = false;
      let sideZ = false;
      let straight = 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const th = top(lx + dx, lz + dz);
          if (th === 0) continue;
          h = Math.max(h, th);
          if (dx === 0 || dz === 0) {
            straight++;
            if (dx !== 0) sideX = true;
            else sideZ = true;
          }
        }
      }
      if (h === 0) continue;
      const jamb = lx === 6 || lx === 10 || (lx < 0 && (lz === 4 || lz === 8));
      const pillar = straight === 0 || (sideX && sideZ) || jamb || (sideX && lz % 4 === 0) || (sideZ && lx % 4 === 0);
      for (let dy = F; dy <= F + h + 1; dy++) {
        if (dy === F) set(lx, dy, lz, dark);
        else if (dy === F + h + 1) set(lx, dy, lz, planks);
        else set(lx, dy, lz, pillar ? log : dy === F + 1 ? n.stoneBricks : planks);
      }
    }
  }

  // lanterns on chains from the beams, and one in the passage
  for (const lx of [2, 6, 10, 14]) {
    for (const lz of [2, 6, 10]) {
      set(lx, F + HALL_TOP, lz, B.CHAIN);
      set(lx, F + HALL_TOP - 1, lz, lanternId(false, true));
    }
  }
  set(-2, F + 4, 6, lanternId(false, true));

  // cots under the north wall, their heads to it, with a barrel and a lantern beside each
  const north = rotIdx(3, t.k);
  for (const lx of [1, 4, 11, 14]) {
    set(lx, F + 1, 0, bedId(true, north));
    set(lx, F + 1, 1, bedId(false, north));
    set(lx + 1, F + 1, 0, BARREL);
    set(lx + 1, F + 2, 0, lanternId(false, false));
  }

  // the healer's side, along the south wall: shelves, the enchanting table with candles, then the workbenches
  for (const lx of [0, 1, 2, 3, 4]) for (let dy = 1; dy <= 3; dy++) set(lx, F + dy, HALL_D - 1, B.BOOKSHELF);
  set(0, F + 4, HALL_D - 1, fern);
  set(4, F + 4, HALL_D - 1, azalea);
  set(2, F + 1, HALL_D - 2, B.ENCHANTING_TABLE);
  set(1, F + 1, HALL_D - 2, candle);
  set(3, F + 1, HALL_D - 2, candle);
  set(6, F + 1, HALL_D - 1, LECTERN);
  set(7, F + 1, HALL_D - 1, B.CRAFTING_TABLE);
  set(8, F + 1, HALL_D - 1, B.FURNACE);
  set(9, F + 1, HALL_D - 1, BLAST_FURNACE);
  set(10, F + 1, HALL_D - 1, SMOKER);
  set(11, F + 1, HALL_D - 1, BARREL);
  set(11, F + 2, HALL_D - 1, BARREL);

  // stores at the far end: chests with barrels between, facing the room
  const east = rotIdx(0, t.k);
  for (const lz of [3, 4, 8, 9]) set(HALL_W - 1, F + 1, lz, chestId(east, 0));
  for (const lz of [2, 10]) {
    set(HALL_W - 1, F + 1, lz, BARREL);
    set(HALL_W - 1, F + 2, lz, lanternId(false, false));
  }
}

/** The cavern beyond the tunnel: rough rock, a floor of stone, moss and gravel, a pool, dripstone, a little amethyst and ore, and lanterns on posts. */
function cavern(t: Town): void {
  const stone = B.STONE;
  const ores = ['coal_ore', 'iron_ore', 'copper_ore'].map(idByName).filter((id) => id > 0);
  const x0 = CAVERN.x - CAVERN.rx - 2;
  const x1 = CAVERN.x + CAVERN.rx + 2;
  const z0 = CAVERN.z - CAVERN.rz - 2;
  const z1 = CAVERN.z + CAVERN.rz + 2;
  const top = (x: number, z: number): number => cavernTop(t, x, z);
  const pool = (x: number, z: number): boolean => ((x - (CAVERN.x + 3)) / 2.6) ** 2 + ((z - (CAVERN.z + 2)) / 1.8) ** 2 < 1;
  const entrance = (x: number, z: number): boolean => Math.abs(x - CAVERN.x) <= 3 && z >= CAVERN.z + CAVERN.rz - 3;
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const h = top(x, z);
      if (h > 0) {
        const roll = t.rand(82, x, z);
        const damp = roll < 0.22 ? B.MOSS_BLOCK : roll < 0.4 ? B.GRAVEL : roll < 0.6 ? B.MOSSY_COBBLE : roll < 0.75 ? B.COBBLE : stone;
        t.set(x, F - 1, z, stone);
        t.set(x, F, z, pool(x, z) ? B.WATER : damp);
        for (let dy = F + 1; dy <= F + h; dy++) t.set(x, dy, z, B.AIR);
        t.set(x, F + h + 1, z, t.rand(83, x, z) < 0.02 ? B.GLOWSTONE : stone);
        t.claim(x, z);
        continue;
      }
      let near = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) near = Math.max(near, top(x + dx, z + dz));
      if (near === 0) continue;
      for (let dy = F; dy <= F + near + 1; dy++) {
        const r = t.rand(84, x + dy * 7, z);
        t.set(x, dy, z, r < 0.05 && ores.length > 0 && dy > F ? ores[Math.floor(t.rand(85, x, z) * ores.length)] : r < 0.12 ? B.MOSSY_COBBLE : stone);
      }
      t.claim(x, z);
    }
  }
  // dripstone, lanterns on cobblestone posts and a small amethyst cluster
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const h = top(x, z);
      if (h < 4 || pool(x, z) || entrance(x, z)) continue;
      if (t.rand(86, x, z) < 0.04) for (let dy = 1; dy <= 1 + Math.floor(t.rand(87, x, z) * 2); dy++) t.set(x, F + dy, z, B.DRIPSTONE_BLOCK);
    }
  }
  for (const [dx, dz] of [[-7, 1], [-4, 5], [5, 4], [7, -2], [-2, -5], [2, -4]] as const) {
    const x = CAVERN.x + dx;
    const z = CAVERN.z + dz;
    if (top(x, z) >= 3 && !pool(x, z)) {
      t.set(x, F + 1, z, B.COBBLE);
      t.set(x, F + 2, z, lanternId(false, false));
    }
  }
  for (const [dx, dz] of [[-8, -1], [-8, 0], [-7, -1], [-8, -2]] as const) {
    const x = CAVERN.x + dx;
    const z = CAVERN.z + dz;
    if (top(x, z) >= 3) t.set(x, F + 1 + (dz === -1 && dx === -8 ? 1 : 0), z, B.AMETHYST_BLOCK);
  }
}

/** The whole Undercroft: the house over the stair, the path to the lane, the stair, the hall and the cavern. */
export function townCave(t: Town): void {
  cavern(t);
  hall(t);
  cellarPath(t);
  cellarHouse(t);
  cellarStair(t);
}
