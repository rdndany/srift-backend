import { idByName, lanternId } from './blocks';
import type { HouseWorld } from './paleHouse';

/**
 * The gatehouse over the way down into a vault: two stout towers with a stepped arch between them, a roofed tunnel over the top of the
 * ramp, and a paved forecourt with lamp posts in front. It stands over the top of the ramp (see `AdventureWorldGenerator.buildVault`),
 * facing north, and is dressed after the vault below it: mossy and hung with glow berry vines over the flooded grotto, sandstone with a
 * red cap and cobwebs over the crypt, snow and packed ice over the frozen vault.
 *
 * Local frame: `u` is east of the middle of the ramp, `w` runs south, from the front of the forecourt (negative) down the ramp (positive),
 * and `n` is the height above the ground layer (n 0 is the ground layer itself). The tunnel's mouth is w = 0, u -1..1, and the ramp's own
 * walls (u = -2 and 2, up to the ground) and its air are made by the generator, which comes after this and has the last word.
 */
export const VAULT_GATE = { u0: -7, u1: 7, w0: -7, w1: 5, height: 11 } as const;

export type VaultTheme = 'flooded' | 'crypt' | 'frozen';

interface Kit {
  /** The plain wall, a weathered one that is mixed in, and a band that runs round the towers. */
  wall: string;
  worn: string;
  band: string;
  /** The corner pillars of the towers. */
  pillar: string;
  /** The keystone and the crown of the arch. */
  key: string;
  /** What caps the towers and the roof. */
  cap: string;
  stair: string;
  capStair: string;
  slab: string;
  post: string;
  soul: boolean;
}

const KITS: Record<VaultTheme, Kit> = {
  flooded: { wall: 'stone_bricks', worn: 'mossy_stone_bricks', band: 'cracked_stone_bricks', pillar: 'mossy_cobblestone', key: 'chiseled_stone_bricks', cap: 'moss_block', stair: 'stone_brick_stairs', capStair: 'mossy_stone_bricks_stairs', slab: 'stone_brick_slab', post: 'stone_brick_wall', soul: false },
  crypt: { wall: 'sandstone', worn: 'cut_sandstone', band: 'chiseled_sandstone', pillar: 'cut_sandstone', key: 'chiseled_sandstone', cap: 'red_sandstone', stair: 'sandstone_stairs', capStair: 'red_sandstone_stairs', slab: 'sandstone_slab', post: 'sandstone_wall', soul: true },
  frozen: { wall: 'stone_bricks', worn: 'cracked_stone_bricks', band: 'packed_ice', pillar: 'cracked_stone_bricks', key: 'chiseled_stone_bricks', cap: 'snow_block', stair: 'stone_brick_stairs', capStair: 'stone_brick_stairs', slab: 'stone_brick_slab', post: 'stone_brick_wall', soul: true },
};

const idOf = (name: string): number => {
  const id = idByName(name);
  if (!id) throw new Error(`vault gate: no block named ${name}`);
  return id;
};

/** A steady roll in [0, 1) for a block of the plan (the same every time, so a saved world and a new one agree). */
function roll(x: number, z: number, salt: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(salt | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Sets the gatehouse down over a ramp whose top (the first, level step) is at (x, groundY, z), the ramp running away to the south (+z).
 * The ground under it is the vault's levelled square; this only writes what stands on it.
 */
export function placeVaultGate(world: HouseWorld, x: number, groundY: number, z: number, theme: VaultTheme): void {
  const kit = KITS[theme];
  const wall = idOf(kit.wall);
  const worn = idOf(kit.worn);
  const band = idOf(kit.band);
  const pillar = idOf(kit.pillar);
  const key = idOf(kit.key);
  const cap = idOf(kit.cap);
  const post = idOf(kit.post);
  const lantern = lanternId(kit.soul, false);
  const hanging = lanternId(kit.soul, true);
  const bars = idOf('iron_bars');
  /** A stair whose tall side is `high` (0 = +x, 1 = -x, 2 = +z, 3 = -z), upside down when `top`. */
  const stair = (name: string, high: number, top = false): number => idOf(name) + (top ? 4 : 0) + high;
  const put = (u: number, n: number, w: number, id: number): void => {
    world.setBlock(x + u, groundY + n, z + w, id);
  };
  const air = (u: number, n: number, w: number): void => {
    put(u, n, w, 0);
  };
  /** A block of the wall: mostly plain, some weathered. */
  const bricks = (u: number, n: number, w: number): number => (roll(x + u, z + w, n) < 0.2 ? worn : wall);

  // The forecourt: paved, with a path of the weathered stone up the middle, and a low wall along its front with a gap for the way in.
  for (let w = VAULT_GATE.w0; w <= -1; w++) {
    for (let u = VAULT_GATE.u0; u <= VAULT_GATE.u1; u++) {
      const edge = Math.abs(u) === 7 || w === VAULT_GATE.w0;
      const path = Math.abs(u) <= 1;
      put(u, 0, w, path ? ((u + w) & 1 ? worn : band) : edge ? band : bricks(u, 0, w));
      for (let n = 1; n <= 10; n++) air(u, n, w);
    }
  }
  for (let u = -6; u <= 6; u++) {
    if (Math.abs(u) <= 2) continue;
    put(u, 1, VAULT_GATE.w0, post);
  }
  // Lamp posts at the four corners of the forecourt and on each side of the way in.
  for (const [u, w] of [[-7, -7], [7, -7], [-7, -4], [7, -4], [-3, -7], [3, -7]]) {
    put(u, 1, w, post);
    put(u, 2, w, post);
    put(u, 3, w, lantern);
  }
  // The dressing of the ground in front of the towers.
  for (let w = -6; w <= -4; w++) {
    for (const u of [-6, -5, 5, 6]) {
      const r = roll(x + u, z + w, 91);
      if (theme === 'flooded' && r < 0.55) {
        put(u, 0, w, idOf('moss_block'));
        if (r < 0.25) put(u, 1, w, idOf(r < 0.1 ? 'flowering_azalea' : 'fern'));
      } else if (theme === 'frozen' && r < 0.4) {
        put(u, 0, w, idOf('snow_block'));
      } else if (theme === 'crypt' && r < 0.4) {
        put(u, 0, w, idOf('smooth_sandstone'));
      }
    }
  }

  // The two towers: solid, with a pillar up each corner, a band at the middle and at the top, a slit window in front, and a crenelled top.
  for (const side of [-1, 1] as const) {
    const lo = side < 0 ? -6 : 3;
    const hi = side < 0 ? -3 : 6;
    for (let w = -3; w <= 2; w++) {
      for (let u = lo; u <= hi; u++) {
        const rim = u === lo || u === hi || w === -3 || w === 2;
        const corner = (u === lo || u === hi) && (w === -3 || w === 2);
        put(u, 0, w, wall);
        for (let n = 1; n <= 7; n++) {
          const id = corner ? pillar : rim && (n === 4) ? band : bricks(u, n, w);
          put(u, n, w, id);
        }
        // The top: a rim of the band, a deck of the cap inside it, and a crenel on every second block of the rim.
        put(u, 8, w, rim ? (corner ? pillar : band) : cap);
        if (rim && ((u + w) & 1) === 0) put(u, 9, w, corner ? pillar : post);
      }
    }
    // A slit window high in the front of each tower, and a lantern on its deck.
    put(side * 5, 5, -3, bars);
    put(side * 5, 6, -3, bars);
    put(side * 4, 9, -1, lantern);
  }

  // The arch between the towers: the opening is five wide and three high at the front and closes up to the ramp's three, with a keystone
  // over it and a stepped front above.
  for (let w = -3; w <= -1; w++) {
    for (let u = -2; u <= 2; u++) for (let n = 1; n <= 4; n++) air(u, n, w);
    put(-2, 0, w, band);
    put(2, 0, w, band);
  }
  for (const w of [-3, -2]) {
    put(-2, 4, w, stair(kit.stair, 1, true));
    put(2, 4, w, stair(kit.stair, 0, true));
    for (let u = -1; u <= 1; u++) put(u, 4, w, u === 0 ? key : band);
    for (let u = -2; u <= 2; u++) {
      put(u, 5, w, u === 0 ? key : bricks(u, 5, w));
      put(u, 6, w, bricks(u, 6, w));
      put(u, 7, w, bricks(u, 7, w));
    }
    for (let u = -1; u <= 1; u++) put(u, 8, w, bricks(u, 8, w));
    put(0, 9, w, key);
  }
  put(0, 10, -3, lantern);
  put(0, 10, -2, lantern);
  // The face of the arch gets a cap of stairs along its stepped shoulders.
  for (const w of [-3, -2]) {
    put(-2, 8, w, stair(kit.capStair, 0));
    put(2, 8, w, stair(kit.capStair, 1));
    put(-1, 9, w, stair(kit.capStair, 0));
    put(1, 9, w, stair(kit.capStair, 1));
  }

  // The tunnel over the top of the ramp: walls two thick on each side, a flat roof with eaves, a back wall, lanterns hanging from it.
  for (let w = -1; w <= 4; w++) {
    for (let n = 1; n <= 4 && w >= 0; n++) {
      for (const u of [-3, -2, 2, 3]) if (w > 2 || Math.abs(u) === 2) put(u, n, w, bricks(u, n, w));
    }
    for (let u = -2; u <= 2; u++) put(u, 5, w, w === 2 ? band : bricks(u, 5, w));
    for (let u = -2; u <= 2; u++) put(u, 6, w, cap);
    if (w > 2) {
      put(-3, 5, w, stair(kit.stair, 0));
      put(3, 5, w, stair(kit.stair, 1));
    }
  }
  for (let u = -3; u <= 3; u++) for (let n = 1; n <= 6; n++) put(u, n, 5, n === 5 && Math.abs(u) === 3 ? stair(kit.stair, 2) : bricks(u, n, 5));
  put(0, 7, 5, key);
  put(-1, 7, 5, stair(kit.capStair, 0));
  put(1, 7, 5, stair(kit.capStair, 1));
  for (const w of [1, 3]) put(0, 4, w, hanging);

  // What each of the three has of its own.
  if (theme === 'flooded') {
    const vine = idOf('glow_berry_vines');
    for (const [u, n, w, len] of [[-1, 3, -3, 2], [1, 3, -3, 3], [-1, 4, -1, 2], [1, 4, -1, 1]] as const) for (let k = 0; k < len; k++) put(u, n - k, w, vine);
    for (const u of [-6, -4, 4, 6]) put(u, 9, -3, idOf(u % 4 === 0 ? 'fern' : 'flowering_azalea'));
  } else if (theme === 'crypt') {
    const web = idOf('cobweb');
    put(-1, 3, 3, web);
    put(1, 3, 4, web);
    put(-1, 4, -1, web);
    put(1, 4, -1, web);
  } else {
    const ice = idOf('blue_ice');
    for (const side of [-1, 1] as const) {
      put(side * 5, 9, 0, ice);
      put(side * 5, 10, 0, idOf('packed_ice'));
      put(side * 4, 9, 1, ice);
    }
  }
}
