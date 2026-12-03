import { B, BARREL, CAULDRON, END_ROD, doorId, idByName, ladderId, lanternId, woolId } from './blocks';
import type { Town } from './paleTown';

/**
 * Decorations for Pale Town, drawn from the Decoration section of wbuilds.app: street lamps, the town bell, the clock tower, two fountains,
 * a rose garden, planter beds, a garden gate, hanging plants, a flower shop, a windmill, a stable, a town gate and a village wall.
 * Each follows the build in the guide (its materials and its overall shape) in the town's own pale oak, spruce and deepslate tile.
 * The game has no bell, hopper or clock block, so those are stood in for with gold, deepslate and sandstone.
 */

const nm = (n: string): number => {
  const id = idByName(n);
  if (!id) throw new Error(`pale decor: no block named ${n}`);
  return id;
};

interface Dec {
  sprucePlanks: number;
  spruceSlab: number;
  spruceStair: number;
  spruceFence: number;
  spruceTrap: number;
  spruceLog: number;
  smoothStone: number;
  deepWall: number;
  deepBlock: number;
  deepPolished: number;
  brickWall: number;
  cobbleWall: number;
  gold: number;
  smoothSandstone: number;
  glass: number;
  azalea: number;
  floweringAzalea: number;
  coarse: number;
  pots: number[];
  cobbleStair: number;
  cobbleSlab: number;
  mossyBricks: number;
}

let cache: Dec | null = null;
function dec(): Dec {
  if (cache) return cache;
  cache = {
    sprucePlanks: nm('spruce_planks'),
    spruceSlab: nm('spruce_slab'),
    spruceStair: nm('spruce_stairs'),
    spruceFence: nm('spruce_fence'),
    spruceTrap: nm('spruce_trapdoor'),
    spruceLog: nm('stripped_spruce_log'),
    smoothStone: nm('smooth_stone'),
    deepWall: nm('polished_deepslate_wall'),
    deepBlock: nm('cobbled_deepslate'),
    deepPolished: nm('polished_deepslate'),
    brickWall: nm('stone_brick_wall'),
    cobbleWall: nm('cobblestone_wall'),
    gold: nm('gold_block'),
    smoothSandstone: nm('smooth_sandstone'),
    glass: nm('light_blue_stained_glass'),
    azalea: nm('azalea_leaves'),
    floweringAzalea: nm('flowering_azalea_leaves'),
    coarse: B.COARSE_DIRT,
    pots: ['potted_fern', 'potted_rose', 'potted_azalea', 'potted_allium', 'potted_cornflower', 'potted_tulip_red', 'potted_flowering_azalea', 'potted_azure_bluet'].map(nm),
    cobbleStair: nm('cobblestone_stairs'),
    cobbleSlab: nm('cobblestone_slab'),
    mossyBricks: nm('mossy_stone_bricks'),
  };
  return cache;
}

const ROT_IDX = [2, 3, 1, 0] as const;
const rotIdx = (i: number, k: number): number => {
  let r = i;
  for (let n = 0; n < k; n++) r = ROT_IDX[r];
  return r;
};
const stairOf = (base: number, dir: number, top = false): number => base + (top ? 4 : 0) + (dir & 3);
const slabOf = (base: number, top = false): number => base + (top ? 1 : 0);
const trapOf = (base: number, open: boolean, towardWall: number, top = false): number => base + (top ? 8 : 0) + (open ? 4 : 0) + (towardWall & 3);

// ---- lamp posts ------------------------------------------------------------------------------------------------------------------------

/** The Medieval Lamp Post: a smooth stone foot, a polished deepslate post, spruce fence, an anvil with a lantern on it and an arm each side with a lantern hanging. */
export function medievalLamp(t: Town, x: number, z: number, armsAlongX: boolean): void {
  const d = dec();
  t.set(x, 1, z, d.smoothStone);
  t.set(x, 2, z, d.deepWall);
  t.set(x, 3, z, d.deepWall);
  t.set(x, 4, z, d.spruceFence);
  t.set(x, 5, z, d.spruceFence);
  t.set(x, 6, z, B.ANVIL);
  t.set(x, 7, z, lanternId(false, false));
  for (const s of [-1, 1]) {
    const ax = x + (armsAlongX ? s : 0);
    const az = z + (armsAlongX ? 0 : s);
    t.set(ax, 6, az, d.deepBlock);
    t.set(ax, 5, az, lanternId(false, true));
    t.claim(ax, az);
  }
  t.claim(x, z);
}

/** The Old Fashioned Lamp Post: a lantern held in four open spruce trapdoors under a little roof. */
export function oldLamp(t: Town, x: number, z: number): void {
  const d = dec();
  t.set(x, 1, z, d.smoothStone);
  t.set(x, 2, z, d.deepWall);
  t.set(x, 3, z, d.spruceFence);
  t.set(x, 4, z, d.spruceFence);
  t.set(x, 5, z, d.deepPolished);
  t.set(x, 6, z, lanternId(false, false));
  t.set(x, 7, z, slabOf(d.spruceSlab));
  // a neighbour in plan direction i (0 = +x, 1 = -x, 2 = +z, 3 = -z) has its trapdoor against the lantern: the wall it hangs on is the opposite way
  const around: [number, number, number][] = [[1, 0, 1], [-1, 0, 0], [0, 1, 3], [0, -1, 2]];
  for (const [dx, dz, toward] of around) {
    t.set(x + dx, 6, z + dz, trapOf(d.spruceTrap, true, rotIdx(toward, t.k)));
    t.claim(x + dx, z + dz);
  }
  t.claim(x, z);
}

// ---- the town bell and the clock tower -----------------------------------------------------------------------------------------------------

/** The Town Bell: two stone footed posts with spruce arms and a crossbar, the bell hanging from a chain in the middle. Five wide, stands across a lane. */
export function townBell(t: Town, fx: number, fz: number, facing: number): void {
  const d = dec();
  const n = t.m;
  const f = t.frame(fx, fz, facing, 5, 1);
  const { put } = f;
  for (const c of [0, 4]) {
    put(c, 0, 0, n.stoneBricks);
    put(c, 0, 1, d.brickWall);
    for (let y = 2; y <= 4; y++) put(c, 0, y, d.spruceFence);
  }
  for (let c = 0; c <= 4; c++) put(c, 0, 5, d.sprucePlanks);
  put(-1, 0, 5, stairOf(d.spruceStair, f.d.E));
  put(5, 0, 5, stairOf(d.spruceStair, f.d.W));
  for (let c = 0; c <= 4; c++) put(c, 0, 6, slabOf(d.spruceSlab));
  put(2, 0, 4, B.CHAIN);
  put(2, 0, 3, d.gold);
  t.claimFrame(fx, fz, facing, 5, 1, 1);
}

/** The Medieval Clocktower: a stone tower with a door and slit windows, spruce balconies, a clock chamber with a clock on each face and a deepslate tile spire. */
export function clockTower(t: Town, fx: number, fz: number, facing: number): void {
  const d = dec();
  const n = t.m;
  const f = t.frame(fx, fz, facing, 7, 7);
  const { put, fill } = f;
  const D = f.d;
  const body = (c: number, r: number, y: number): number => (t.rand(91, c * 7 + y, r) < 0.18 ? d.mossyBricks : n.stoneBricks);
  const edge = (c: number, r: number): boolean => c === 0 || c === 6 || r === 0 || r === 6;

  // the floor, the ground storey and the shaft of stone
  fill(1, 5, 1, 5, 0, 0, n.planks);
  for (let y = 0; y <= 11; y++) for (let r = 0; r <= 6; r++) for (let c = 0; c <= 6; c++) if (edge(c, r)) put(c, r, y, y === 0 ? n.cobble : body(c, r, y));
  // a plinth of brick slabs round the foot, stairs at the door
  for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) if (c === -1 || c === 7 || r === -1 || r === 7) put(c, r, 0, slabOf(n.brickSlab));
  for (const c of [2, 3, 4]) put(c, 7, 0, stairOf(n.brickStair, D.N));
  // the door, a window above it and a slit window on every other side
  put(3, 6, 1, doorId(false, false, D.S, n.P.kind));
  put(3, 6, 2, doorId(true, false, D.S, n.P.kind));
  put(3, 6, 6, B.PANE);
  put(3, 6, 7, B.PANE);
  for (const y of [5, 6]) {
    put(3, 0, y, B.PANE);
    put(0, 3, y, B.PANE);
    put(6, 3, y, B.PANE);
  }
  for (const c of [2, 4]) {
    put(c, 7, 1, d.spruceFence);
    put(c, 7, 2, lanternId(false, false));
  }
  // the stair inside: a ladder up the back wall to the clock chamber, with the floor of the chamber open over it
  for (let y = 1; y <= 19; y++) put(3, 1, y, ladderId(D.N));
  // the first balcony: a ring of planks, held by upside-down stairs
  for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) if (!(c === 3 && r === 1)) put(c, r, 12, d.sprucePlanks);
  const corbel = (y: number): void => {
    for (let k = -1; k <= 7; k++) {
      put(k, 7, y, stairOf(d.spruceStair, D.N, true));
      put(k, -1, y, stairOf(d.spruceStair, D.S, true));
      put(-1, k, y, stairOf(d.spruceStair, D.E, true));
      put(7, k, y, stairOf(d.spruceStair, D.W, true));
    }
    for (const [c, r] of [[-1, -1], [7, -1], [-1, 7], [7, 7]] as const) put(c, r, y, d.sprucePlanks);
  };
  corbel(11);
  // the clock chamber: spruce walls with stripped log corners, and a clock face on each side
  for (let y = 13; y <= 19; y++) {
    for (let r = 0; r <= 6; r++) {
      for (let c = 0; c <= 6; c++) {
        if (!edge(c, r)) continue;
        const corner = (c === 0 || c === 6) && (r === 0 || r === 6);
        put(c, r, y, corner ? d.spruceLog : d.sprucePlanks);
      }
    }
  }
  // the clock faces: a disc of sandstone with the hours and the hands in dark deepslate
  const faces: ((k: number) => [number, number])[] = [(k) => [k, 6], (k) => [k, 0], (k) => [0, k], (k) => [6, k]];
  for (const at of faces) {
    for (let k = 1; k <= 5; k++) {
      for (let y = 14; y <= 18; y++) {
        if ((k === 1 || k === 5) && (y === 14 || y === 18)) continue;
        const [c, r] = at(k);
        const hour = (k === 1 || k === 5) && y === 16 ? true : k === 3 && (y === 14 || y === 18);
        const hand = k === 3 && (y === 16 || y === 17) ? true : k === 4 && y === 16;
        put(c, r, y, hour || hand ? n.tile : d.smoothSandstone);
      }
    }
  }
  put(3, 3, 19, lanternId(false, true));
  // the second balcony, under the roof
  for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) put(c, r, 20, d.sprucePlanks);
  corbel(19);
  // the roof: a pyramid of deepslate tile
  const ring = (lo: number, hi: number, y: number): void => {
    for (let k = lo; k <= hi; k++) {
      put(k, hi, y, stairOf(n.tileStair, D.N));
      put(k, lo, y, stairOf(n.tileStair, D.S));
      put(lo, k, y, stairOf(n.tileStair, D.E));
      put(hi, k, y, stairOf(n.tileStair, D.W));
    }
    for (const [c, r] of [[lo, lo], [hi, lo], [lo, hi], [hi, hi]] as const) put(c, r, y, n.tile);
  };
  ring(-1, 7, 21);
  fill(0, 6, 0, 6, 21, 21, n.tile);
  ring(0, 6, 22);
  fill(1, 5, 1, 5, 22, 22, n.tile);
  ring(1, 5, 23);
  fill(2, 4, 2, 4, 23, 23, n.tile);
  ring(2, 4, 24);
  fill(3, 3, 3, 3, 24, 25, n.tile);
  put(3, 3, 26, d.spruceLog);
  put(3, 3, 27, d.spruceFence);
  put(3, 3, 28, d.spruceFence);
  put(3, 3, 29, END_ROD);
  t.claimFrame(fx, fz, facing, 7, 7, 2);
}

// ---- fountains ---------------------------------------------------------------------------------------------------------------------------

/** The Cobblestone Fountain: a paved square, a basin of cobblestone with water in it, and a stepped column with a lantern on top. Seven wide, centred on (cx, cz). */
export function cobbleFountain(t: Town, cx: number, cz: number): void {
  const d = dec();
  const n = t.m;
  for (let dz = -3; dz <= 3; dz++) {
    for (let dx = -3; dx <= 3; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      const x = cx + dx;
      const z = cz + dz;
      t.claim(x, z);
      if (ring === 3) {
        if (Math.abs(dx) === Math.abs(dz)) t.set(x, 1, z, B.LEAVES);
        else t.set(x, 0, z, t.rand(95, x, z) < 0.5 ? n.stoneBricks : n.mossy);
        continue;
      }
      t.set(x, 0, z, ((dx + dz) & 1) === 0 ? n.stoneBricks : n.cobble);
      if (ring === 2) {
        const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
        t.set(x, 1, z, t.rand(96, x, z) < 0.25 ? n.mossy : n.cobble);
        if (corner) t.set(x, 2, z, lanternId(false, false));
        else t.set(x, 2, z, n.cobble);
      }
    }
  }
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      t.set(cx + dx, 1, cz + dz, B.WATER);
      t.set(cx + dx, 2, cz + dz, B.WATER);
    }
  }
  for (let y = 1; y <= 3; y++) t.set(cx, y, cz, y === 3 ? n.stoneBricks : n.cobble);
  const arms: [number, number, number][] = [[1, 0, 1], [-1, 0, 0], [0, 1, 3], [0, -1, 2]];
  for (const [dx, dz, towardPillar] of arms) t.set(cx + dx, 3, cz + dz, stairOf(d.cobbleStair, rotIdx(towardPillar, t.k)));
  t.set(cx, 4, cz, d.cobbleWall);
  t.set(cx, 5, cz, lanternId(false, false));
}

/** The Garden Fountain: a tall stone brick tower in a stone basin, a curtain of falling water round it, a small spruce roof on top, flowers and barrels at its feet. */
export function gardenFountain(t: Town, cx: number, cz: number): void {
  const d = dec();
  const n = t.m;
  for (let dz = -4; dz <= 4; dz++) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx;
      const z = cz + dz;
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      if (ring === 4 && t.rand(97, x, z) < 0.45) continue;
      if (Math.abs(dx) + Math.abs(dz) >= 7) continue;
      t.claim(x, z);
      t.set(x, 0, z, t.rand(98, x, z) < 0.8 ? d.coarse : n.cobble);
      if (ring === 3) t.set(x, 0, z, n.stoneBricks);
    }
  }
  const potted = [nm('potted_rose'), nm('potted_allium')];
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      const x = cx + dx;
      const z = cz + dz;
      if (ring === 2) {
        const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
        if (corner) {
          t.set(x, 1, z, dz > 0 ? BARREL : n.stoneBricks);
          t.set(x, 2, z, potted[(dx > 0 ? 1 : 0)]);
        } else t.set(x, 1, z, n.stoneBricks);
      } else if (ring === 1) t.set(x, 1, z, B.WATER);
    }
  }
  for (let y = 1; y <= 8; y++) t.set(cx, y, cz, n.stoneBricks);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      for (let y = 2; y <= 6; y++) t.set(cx + dx, y, cz + dz, d.glass);
    }
  }
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    t.set(cx + dx, 7, cz + dz, d.spruceFence);
    t.set(cx + dx, 8, cz + dz, d.spruceFence);
  }
  const inward = (dx: number, dz: number): number => rotIdx(Math.abs(dx) >= Math.abs(dz) ? (dx < 0 ? 0 : 1) : dz < 0 ? 2 : 3, t.k);
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      if (ring === 2) {
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2) t.set(cx + dx, 9, cz + dz, d.sprucePlanks);
        else t.set(cx + dx, 9, cz + dz, stairOf(d.spruceStair, inward(dx, dz)));
      } else t.set(cx + dx, 9, cz + dz, d.sprucePlanks);
    }
  }
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) t.set(cx + dx, 10, cz + dz, Math.abs(dx) === 1 && Math.abs(dz) === 1 ? slabOf(d.spruceSlab) : d.sprucePlanks);
  t.set(cx, 11, cz, d.sprucePlanks);
  t.set(cx, 12, cz, d.spruceFence);
  t.set(cx, 13, cz, d.spruceFence);
}

// ---- gardens ---------------------------------------------------------------------------------------------------------------------------

const roseKinds = (): number[] => [B.ROSE, B.TULIP_RED, B.ROSE, B.TULIP_PINK, B.ROSE, B.TULIP_WHITE, B.ALLIUM];

/** The Rose Garden: a square of hedges round a paved cross with a raised rose bed in the middle, lawns with flowers and two benches. 21 wide, centred on (cx, cz). */
export function roseGarden(t: Town, cx: number, cz: number): void {
  const d = dec();
  const n = t.m;
  const roses = roseKinds();
  const hedge = (x: number, z: number): void => {
    t.set(x, 1, z, B.LEAVES);
    t.set(x, 2, z, B.LEAVES);
  };
  for (let dz = -10; dz <= 10; dz++) {
    for (let dx = -10; dx <= 10; dx++) {
      const x = cx + dx;
      const z = cz + dz;
      t.claim(x, z);
      const adx = Math.abs(dx);
      const adz = Math.abs(dz);
      const diamond = adx + adz;
      const r = t.rand(101, x, z);
      const path = adx <= 1 || adz <= 1;
      if (diamond === 3 && adx <= 2 && adz <= 2) {
        // the rim of the rose bed
        t.set(x, 0, z, n.stoneBricks);
        t.set(x, 1, z, slabOf(n.brickSlab));
        continue;
      }
      if (diamond <= 2) {
        t.set(x, 0, z, B.GRASS);
        t.set(x, 1, z, roses[Math.floor(t.rand(102, x, z) * roses.length)]);
        continue;
      }
      if (diamond <= 6 || path) {
        t.set(x, 0, z, r < 0.4 ? n.stoneBricks : r < 0.75 ? n.cobble : n.mossy);
        if (adx === 10 || adz === 10) t.set(x, 0, z, B.GRAVEL);
        continue;
      }
      const edge = Math.max(adx, adz);
      if (edge === 9) {
        hedge(x, z);
        continue;
      }
      if (edge === 10) continue;
      // the lawns
      if (r < 0.42) t.set(x, 1, z, roses[Math.floor(t.rand(103, x, z) * roses.length)]);
      else if (r < 0.5) t.set(x, 1, z, B.TALL_GRASS);
    }
  }
  // lanterns in the corners, on posts
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const x = cx + sx * 9;
    const z = cz + sz * 9;
    t.set(x, 1, z, d.spruceFence);
    t.set(x, 2, z, d.spruceFence);
    t.set(x, 3, z, lanternId(false, false));
  }
  // an L-shaped bench in two opposite lawns
  const benchDir = (plan: number): number => rotIdx(plan, t.k);
  for (const [sx, sz] of [[-1, -1], [1, 1]] as const) {
    for (const o of [5, 6, 7]) {
      t.set(cx + sx * o, 1, cz + sz * 7, stairOf(d.spruceStair, benchDir(sz > 0 ? 2 : 3)));
      if (o !== 7) t.set(cx + sx * 7, 1, cz + sz * o, stairOf(d.spruceStair, benchDir(sx > 0 ? 0 : 1)));
    }
    t.set(cx + sx * 7, 1, cz + sz * 7, d.sprucePlanks);
  }
}

/** A Planter Garden: a raised bed in a ring of stone brick, full of roses, bluets, bushes and tall grass. Five wide, centred on (cx, cz). */
export function planterGarden(t: Town, cx: number, cz: number): void {
  const n = t.m;
  const flowers = [B.ROSE, B.ROSE, B.TULIP_RED, nm('azure_bluet'), B.ROSE, B.TALL_GRASS];
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = cx + dx;
      const z = cz + dz;
      t.claim(x, z);
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      if (ring === 2) {
        const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
        if (corner) t.set(x, 1, z, slabOf(n.brickSlab));
        else {
          t.set(x, 1, z, n.stoneBricks);
          if (t.rand(104, x, z) < 0.5) t.set(x, 2, z, slabOf(n.brickSlab));
        }
      } else {
        t.set(x, 0, z, B.GRASS);
        t.set(x, 1, z, dx === 0 && dz === 0 ? B.LEAVES : flowers[Math.floor(t.rand(105, x, z) * flowers.length)]);
        if (dx === 0 && dz === 0) t.set(x, 2, z, B.LEAVES);
      }
    }
  }
}

/** The Garden Gate: two fence posts hung with trapdoor ladders, a stepped spruce top and a basket of azalea hanging at each end. Nine wide, the gap between the posts is three. */
export function gardenGate(t: Town, fx: number, fz: number, facing: number): void {
  const d = dec();
  const f = t.frame(fx, fz, facing, 9, 1);
  const { put, d: D } = f;
  for (const c of [2, 6]) {
    for (let y = 0; y <= 4; y++) put(c, 0, y, d.spruceFence);
    for (let y = 1; y <= 4; y++) {
      put(c, 1, y, trapOf(d.spruceTrap, true, D.N));
      put(c, -1, y, trapOf(d.spruceTrap, true, D.S));
    }
  }
  for (let c = 2; c <= 6; c++) put(c, 0, 5, d.sprucePlanks);
  put(3, 0, 4, stairOf(d.spruceStair, D.W, true));
  put(5, 0, 4, stairOf(d.spruceStair, D.E, true));
  for (let c = 1; c <= 7; c++) put(c, 0, 6, slabOf(d.spruceSlab));
  for (let c = 3; c <= 5; c++) put(c, 0, 7, slabOf(d.spruceSlab));
  put(4, 0, 8, slabOf(d.spruceSlab));
  for (const c of [1, 7]) {
    put(c, 0, 5, B.CHAIN);
    put(c, 0, 4, d.azalea);
    put(c, 0, 3, d.floweringAzalea);
  }
  t.claimFrame(fx, fz, facing, 9, 1, 1);
}

/** The Hanging Plants: a spruce pergola with a dark counter of potted plants and five chains hanging over it. Seven wide. */
export function hangingPlants(t: Town, fx: number, fz: number, facing: number): void {
  const d = dec();
  const f = t.frame(fx, fz, facing, 7, 1);
  const { put } = f;
  for (const c of [0, 6]) {
    for (let y = 0; y <= 3; y++) put(c, 0, y, d.spruceFence);
    put(c, 0, 4, d.sprucePlanks);
  }
  for (let c = -1; c <= 7; c++) put(c, 0, 5, slabOf(d.spruceSlab));
  // a dark counter with the pots on it, and a chain over each pot
  for (let c = 1; c <= 5; c++) {
    put(c, 0, 0, d.deepBlock);
    put(c, 0, 1, d.pots[(c * 3) % d.pots.length]);
    put(c, 0, 4, B.CHAIN);
    put(c, 0, 3, B.CHAIN);
  }
  t.claimFrame(fx, fz, facing, 7, 1, 1);
}

// ---- shops -----------------------------------------------------------------------------------------------------------------------------

/** The Flower Shop: a low spruce stall of stepped shelves with pots of flowers on them, under a lattice of spruce on four posts, a lantern at each corner. */
export function flowerShop(t: Town, fx: number, fz: number, facing: number): void {
  const d = dec();
  const n = t.m;
  const f = t.frame(fx, fz, facing, 7, 4);
  const { put, fill } = f;
  // posts and stone feet
  for (const c of [0, 6]) {
    for (const r of [0, 3]) {
      put(c, r, 0, n.stoneBricks);
      fill(c, c, r, r, 1, 4, d.spruceFence);
    }
  }
  // the stepped shelves: three rows, each higher than the one in front, with pots on top
  fill(1, 5, 1, 3, 0, 0, d.sprucePlanks);
  fill(1, 5, 1, 2, 1, 1, d.sprucePlanks);
  fill(1, 5, 1, 1, 2, 2, d.sprucePlanks);
  for (let c = 1; c <= 5; c++) {
    put(c, 3, 1, d.pots[(c + 1) % d.pots.length]);
    put(c, 2, 2, d.pots[(c + 3) % d.pots.length]);
    put(c, 1, 3, d.pots[(c + 5) % d.pots.length]);
  }
  // the lattice roof
  for (let c = -1; c <= 7; c++) {
    put(c, 0, 5, f.log(d.spruceLog, true));
    put(c, 3, 5, f.log(d.spruceLog, true));
    for (const r of [1, 2]) if ((c + r) % 2 === 0) put(c, r, 5, slabOf(d.spruceSlab));
  }
  for (const c of [-1, 7]) put(c, 3, 4, lanternId(false, true));
  t.claimFrame(fx, fz, facing, 7, 4, 1);
}

// ---- the windmill and the stable -----------------------------------------------------------------------------------------------------

/** The Small Windmill: a stone foot, a spruce tower with stripped log corners, a tile cap, and four sails on a shaft out of the front. Seven wide. */
export function windmill(t: Town, fx: number, fz: number, facing: number): void {
  const d = dec();
  const n = t.m;
  const f = t.frame(fx, fz, facing, 7, 7);
  const { put, fill, d: D } = f;
  const edge7 = (c: number, r: number): boolean => c === 0 || c === 6 || r === 0 || r === 6;
  const edge5 = (c: number, r: number): boolean => c === 1 || c === 5 || r === 1 || r === 5;
  // the stone foot: seven wide, four high, with a step and a door
  fill(1, 5, 1, 5, 0, 0, n.planks);
  for (let y = 0; y <= 3; y++) for (let r = 0; r <= 6; r++) for (let c = 0; c <= 6; c++) if (edge7(c, r)) put(c, r, y, y === 0 ? n.cobble : t.rand(106, c + y * 7, r) < 0.3 ? n.mossy : n.stoneBricks);
  put(3, 6, 1, doorId(false, false, D.S, n.P.kind));
  put(3, 6, 2, doorId(true, false, D.S, n.P.kind));
  put(3, 7, 0, stairOf(n.brickStair, D.N));
  put(2, 7, 1, d.spruceFence);
  put(2, 7, 2, lanternId(false, false));
  // the ledge between the stone and the wood
  for (let r = 0; r <= 6; r++) for (let c = 0; c <= 6; c++) put(c, r, 4, edge7(c, r) ? (c % 6 === 0 && r % 6 === 0 ? d.sprucePlanks : slabOf(d.spruceSlab, true)) : n.planks);
  // the wooden tower: five wide, stripped log corners, planks between, windows
  for (let y = 5; y <= 11; y++) {
    for (let r = 1; r <= 5; r++) {
      for (let c = 1; c <= 5; c++) {
        if (!edge5(c, r)) continue;
        const corner = (c === 1 || c === 5) && (r === 1 || r === 5);
        put(c, r, y, corner ? d.spruceLog : n.planks);
      }
    }
  }
  for (const y of [7, 10]) {
    put(3, 5, y, B.PANE);
    put(3, 1, y, B.PANE);
    put(1, 3, y, B.PANE);
    put(5, 3, y, B.PANE);
  }
  put(3, 3, 11, lanternId(false, true));
  // the cap: a tile pyramid
  const cap = (lo: number, hi: number, y: number): void => {
    for (let k = lo; k <= hi; k++) {
      put(k, hi, y, stairOf(n.tileStair, D.N));
      put(k, lo, y, stairOf(n.tileStair, D.S));
      put(lo, k, y, stairOf(n.tileStair, D.E));
      put(hi, k, y, stairOf(n.tileStair, D.W));
    }
    for (const [c, r] of [[lo, lo], [hi, lo], [lo, hi], [hi, hi]] as const) put(c, r, y, n.tile);
  };
  cap(0, 6, 12);
  fill(1, 5, 1, 5, 12, 12, n.tile);
  cap(1, 5, 13);
  fill(2, 4, 2, 4, 13, 13, n.tile);
  cap(2, 4, 14);
  fill(3, 3, 3, 3, 14, 14, n.tile);
  put(3, 3, 15, slabOf(n.tileSlab));
  // the shaft and the four sails: a cross of fence with a strip of white wool on one side of each arm
  put(3, 6, 10, f.log(d.spruceLog, false));
  put(3, 7, 10, f.log(d.spruceLog, false));
  put(3, 8, 10, d.sprucePlanks);
  for (let k = 1; k <= 5; k++) {
    put(3, 8, 10 + k, d.spruceFence);
    put(3, 8, 10 - k, d.spruceFence);
    put(3 + k, 8, 10, d.spruceFence);
    put(3 - k, 8, 10, d.spruceFence);
  }
  for (let k = 2; k <= 5; k++) {
    put(4, 8, 10 + k, woolId(0));
    put(3 + k, 8, 9, woolId(0));
    put(2, 8, 10 - k, woolId(0));
    put(3 - k, 8, 11, woolId(0));
  }
  t.claimFrame(fx, fz, facing, 7, 7, 3);
}

/** The Horse Stable: a long timber shed with a tile roof, open to the front, with three stalls divided by fences, hay and a lantern in each. Thirteen wide. */
export function stable(t: Town, fx: number, fz: number, facing: number): void {
  const d = dec();
  const n = t.m;
  const w = 13;
  const depth = 8;
  const f = t.frame(fx, fz, facing, w, depth);
  const { put, fill, d: D } = f;
  // the floor of packed earth, a course of stone under the walls
  fill(0, w - 1, 0, depth - 1, 0, 0, d.coarse);
  for (let c = 0; c < w; c++) put(c, 0, 0, n.stoneBricks);
  for (let r = 0; r < depth; r++) for (const c of [0, w - 1]) put(c, r, 0, n.stoneBricks);
  // the back wall and the two ends: planks, with stripped log posts
  fill(0, w - 1, 0, 0, 1, 3, n.planks);
  for (const c of [0, w - 1]) fill(c, c, 0, depth - 1, 1, 3, n.planks);
  for (const c of [0, 4, 8, 12]) {
    fill(c, c, 0, 0, 1, 4, d.spruceLog);
    fill(c, c, depth - 1, depth - 1, 1, 4, d.spruceLog);
  }
  for (const r of [3, 6]) {
    fill(0, 0, r, r, 1, 4, d.spruceLog);
    fill(w - 1, w - 1, r, r, 1, 4, d.spruceLog);
  }
  for (const c of [2, 6, 10]) put(c, 0, 2, B.PANE);
  for (const r of [1, 5]) {
    put(0, r, 2, B.PANE);
    put(w - 1, r, 2, B.PANE);
  }
  // beams along the top of the walls
  for (let c = 0; c < w; c++) {
    put(c, 0, 4, f.log(d.spruceLog, true));
    put(c, depth - 1, 4, f.log(d.spruceLog, true));
  }
  for (let r = 1; r < depth - 1; r++) for (const c of [0, w - 1]) put(c, r, 4, f.log(d.spruceLog, false));
  // the front: a low rail between the posts, with an opening to each stall
  for (const c of [1, 2, 3, 5, 6, 7, 9, 10, 11]) put(c, depth - 1, 1, d.spruceFence);
  for (const c of [2, 6, 10]) put(c, depth - 1, 1, trapOf(d.spruceTrap, true, D.N));
  // the stalls: fences between them, hay, a water trough and a lantern
  for (const c of [4, 8]) for (let r = 2; r <= depth - 2; r++) put(c, r, 1, d.spruceFence);
  for (const c of [2, 6, 10]) {
    put(c - 1, 1, 1, woolId(4));
    put(c + 1, 1, 1, woolId(4));
    put(c, 1, 1, CAULDRON);
    put(c, 2, 3, lanternId(false, true));
  }
  // the roof: two slopes of tile stairs with a flat ridge, a little overhang all round
  const roofY = [5, 6, 7, 7, 7, 7, 6, 5];
  for (let c = -1; c <= w; c++) {
    put(c, -1, 4, stairOf(n.tileStair, D.S));
    put(c, depth, 4, stairOf(n.tileStair, D.N));
    for (let r = 0; r < depth; r++) {
      const y = roofY[r];
      if (r === 3 || r === 4) put(c, r, y, n.tile);
      else put(c, r, y, stairOf(n.tileStair, r < 3 ? D.S : D.N));
    }
  }
  // the gable ends are planks up to the roof
  for (const c of [0, w - 1]) for (let r = 0; r < depth; r++) fill(c, c, r, r, 5, roofY[r] - 1, n.planks);
  // a hay loft: a floor of planks over the back half, with a bale and a lantern
  fill(1, w - 2, 1, 2, 4, 4, n.planks);
  for (let c = 2; c <= w - 3; c += 2) put(c, 1, 5, woolId(4));
  put(w >> 1, 2, 5, lanternId(false, false));
  t.claimFrame(fx, fz, facing, w, depth, 2);
}

// ---- the town gate and the village wall ---------------------------------------------------------------------------------------------------

/** The world direction a roof stair at plan offset `dx` from the ridge faces its high side: towards the ridge (plan x = 0). */
function roofIn(t: Town, dx: number): number {
  return rotIdx(dx < 0 ? 0 : 1, t.k);
}

/** The Medieval Entrance, as the gate of the town: two white posts on stone feet, tie beams, a tile roof with a ridge, lanterns hanging inside. Spans the street at `x`. */
export function townGate(t: Town, x: number): void {
  const d = dec();
  const n = t.m;
  for (const z of [-5, 5]) {
    t.set(x, 1, z, n.stoneBricks);
    t.set(x, 2, z, n.stoneBricks);
    for (let y = 3; y <= 8; y++) t.set(x, y, z, n.stripped);
    t.claim(x, z);
  }
  for (let z = -5; z <= 5; z++) {
    t.set(x, 6, z, t.logAlong('z'));
    t.set(x, 8, z, t.logAlong('z'));
  }
  // the roof: a thick course of tile on the upper beam, stairs along both edges, a ridge on top, the beam ends curving up a little
  for (let z = -7; z <= 7; z++) {
    if (Math.abs(z) >= 6) t.set(x, 8, z, n.planks);
    t.set(x, 9, z, n.tile);
    t.set(x - 1, 9, z, stairOf(n.tileStair, roofIn(t, -1)));
    t.set(x + 1, 9, z, stairOf(n.tileStair, roofIn(t, 1)));
  }
  for (let z = -6; z <= 6; z++) t.set(x, 10, z, slabOf(n.tileSlab));
  for (const z of [-8, 8]) {
    t.set(x, 9, z, slabOf(n.tileSlab));
    t.set(x, 8, z, stairOf(n.stair, rotIdx(z < 0 ? 2 : 3, t.k)));
  }
  for (const z of [-3, 3]) t.set(x, 5, z, lanternId(false, true));
  for (const z of [-4, 4]) {
    t.set(x, 7, z, n.planks);
  }
  t.claimRect(x - 1, x + 1, -8, 8);
}

/** The Village Wall: a stone brick base under pale oak posts capped with deepslate tile, a fence rail between them and a pale plank beam on top, with lanterns hanging under it. Runs `len` blocks. */
export function villageWall(t: Town, fx: number, fz: number, facing: number, len: number): void {
  const n = t.m;
  const f = t.frame(fx, fz, facing, len, 1);
  const { put } = f;
  for (let c = 0; c < len; c++) {
    const post = c % 4 === 0 || c === len - 1;
    put(c, 0, 0, n.stoneBricks);
    if (post) {
      put(c, 0, 1, n.stoneBricks);
      put(c, 0, 2, n.stripped);
      put(c, 0, 3, n.stripped);
      put(c, 0, 4, n.tile);
      put(c, 0, 5, slabOf(n.tileSlab));
    } else {
      put(c, 0, 1, dec().brickWall);
      put(c, 0, 2, n.fence);
      put(c, 0, 3, c % 4 === 2 ? lanternId(false, true) : n.fence);
      put(c, 0, 4, n.planks);
    }
  }
  t.claimFrame(fx, fz, facing, len, 1, 1);
}

/** A corner tower for the village wall, centred on plan (cx, cz): stone base, pale oak shaft with arrow slits, a deepslate tile pyramid roof. */
export function wallTower(t: Town, cx: number, cz: number): void {
  const n = t.m;
  const S = (x: number, y: number, z: number, id: number): void => t.set(x, y + 1, z, id);
  const toward = (dx: number, dz: number): number => {
    // plan direction (0 +x, 1 -x, 2 +z, 3 -z) of the high edge, which faces the centre
    if (Math.abs(dx) >= Math.abs(dz)) return rotIdx(dx > 0 ? 1 : 0, t.k);
    return rotIdx(dz > 0 ? 3 : 2, t.k);
  };
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const corner = dx !== 0 && dz !== 0;
      const x = cx + dx;
      const z = cz + dz;
      S(x, 0, z, n.stoneBricks);
      S(x, 1, z, n.stoneBricks);
      for (let y = 2; y <= 6; y++) S(x, y, z, corner ? n.stripped : n.planks);
      // arrow slits and a lantern band
      if (!corner && !(dx === 0 && dz === 0)) S(x, 4, z, dec().deepPolished);
    }
  }
  S(cx, 4, cz, n.planks);
  // roof: a 5x5 skirt of tile stairs, a 3x3 course, then the point
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const r = Math.max(Math.abs(dx), Math.abs(dz));
      if (r === 2) S(cx + dx, 7, cz + dz, stairOf(n.tileStair, toward(dx, dz)));
      else S(cx + dx, 7, cz + dz, n.tile);
    }
  }
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) S(cx, 8, cz, n.tile);
      else S(cx + dx, 8, cz + dz, stairOf(n.tileStair, toward(dx, dz)));
    }
  }
  S(cx, 9, cz, n.tile);
  S(cx, 10, cz, slabOf(n.tileSlab));
  t.claimRect(cx - 2, cx + 2, cz - 2, cz + 2);
}

/** Leaves of potted-plant pots for the stall in `paleTown`. */
export function potKinds(): number[] {
  return dec().pots;
}

