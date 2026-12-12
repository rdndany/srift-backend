import { B, DYE_NAMES, woolId } from './blocks';
import { CHUNK_SIZE, blockIndex } from './chunk';
import { I } from './items';
import type { LootTableName } from './loot';
import type { MobKind } from './mobs';
import { mobTier } from './mobTier';
import { RIFT_GRADES, type RiftGrade, type RiftSpawn } from './rift';

/**
 * The Rift Gauntlet: a private rift, opened with a key.
 *
 * Monsters leave a Rift Key now and then (the stronger the monster, the better the key). Right-click one in the bags and a gate stands up a few
 * steps in front of you (a tall obsidian frame, in the colour of its grade, between two pillars, on a platform of stone bricks). It is yours and your party's: whoever walks into it is taken to a sealed
 * arena of their own, where waves of monsters come out of the floor one after the other and the last is a warden. Seal it and everybody
 * who fought is paid, two or three chests of treasure appear, and a portal back is already open at the south wall. The key is used up when the gate opens.
 *
 * The grades are the rifts' (faint, unstable, raging; see rift.ts), and so are the monsters, but the waves are the arena's own. A gate may also
 * be rolled with a twist (a modifier) that makes the gauntlet harder and pays more.
 *
 * Like the dungeon, the arenas are copies far from the land (see `AdventureWorldGenerator.instanceAt`). This file knows only the rules and the
 * shape of an arena; the realm builds the gate, hands out the copies, sends the waves and pays.
 */

/** How many arenas the world has room for (at most this many gauntlets at once). */
export const GAUNTLET_SLOTS = 12;

/** The key of each grade. */
export const RIFT_KEYS: Record<RiftGrade, number> = {
  uncommon: I.FAINT_RIFT_KEY,
  rare: I.UNSTABLE_RIFT_KEY,
  epic: I.RAGING_RIFT_KEY,
};

/** The grade a key opens, or null for anything that is not one. */
export function riftKeyGrade(id: number): RiftGrade | null {
  for (const g of RIFT_GRADES) if (RIFT_KEYS[g] === id) return g;
  return null;
}

// ---- the gate ----

/** The shimmer in the gate of each grade (the arena's own way out stays the dungeon's violet `B.PORTAL`). */
export const GATE_PORTALS: Record<RiftGrade, number> = {
  uncommon: B.PORTAL_FAINT,
  rare: B.PORTAL_UNSTABLE,
  epic: B.PORTAL_RAGING,
};

/** Is this block the shimmer of a gate? */
export function isGatePortal(id: number): boolean {
  return id === B.PORTAL_FAINT || id === B.PORTAL_UNSTABLE || id === B.PORTAL_RAGING;
}

/**
 * One block of a gate, in the gate's own terms: `u` across (0 in the middle), `v` up from the ground the player stands on, `d` along the way
 * through (0 in the plane of the portal). A `core` block must have room (the frame and the portal); a `decor` block is put only where there
 * is air to put it in; a `ground` block takes the place of the ground under it (and only where there is ground).
 */
export interface GateCell {
  u: number;
  v: number;
  d: number;
  id: number;
  kind: 'core' | 'decor' | 'ground';
}

/** How far the gate reaches either side of its plane (the platform in front of it and behind it), and how high its frame is. */
export const GATE_REACH = 2;

/**
 * What a gate is made of: a tall frame of obsidian round a portal of the grade's colour (three across, four high), between two pillars of
 * stone bricks that carry soul lanterns, a stepped crown with a keystone of the grade's colour and a glowstone on top, and a platform of
 * stone bricks to walk up on with a runner of the grade's colour, so it stands out from afar and looks like somewhere to go.
 */
export function gateDesign(grade: RiftGrade): GateCell[] {
  const accent = woolId(DYE_NAMES.indexOf(grade === 'uncommon' ? 'cyan' : grade === 'rare' ? 'purple' : 'red'));
  const lamp = grade === 'epic' ? B.LANTERN : B.SOUL_LANTERN;
  const cells: GateCell[] = [];
  const add = (u: number, v: number, d: number, id: number, kind: GateCell['kind']): void => void cells.push({ u, v, d, id, kind });
  // The frame and the portal.
  for (let v = 0; v <= 3; v++) for (let u = -1; u <= 1; u++) add(u, v, 0, GATE_PORTALS[grade], 'core');
  for (let v = 0; v <= 4; v++) for (const u of [-2, 2]) add(u, v, 0, B.OBSIDIAN, 'core');
  for (let u = -1; u <= 1; u++) add(u, 4, 0, B.OBSIDIAN, 'core');
  // The pillars, with a rune of the grade's colour on each, and a lamp on top.
  for (const u of [-3, 3]) {
    for (let v = 0; v <= 5; v++) add(u, v, 0, v === 3 ? accent : B.STONE_BRICKS, 'decor');
    add(u, 6, 0, lamp, 'decor');
    for (const d of [-1, 1]) add(u, 0, d, B.STONE_BRICKS, 'decor');
  }
  // The crown.
  for (let u = -2; u <= 2; u++) add(u, 5, 0, u === 0 ? accent : B.STONE_BRICKS, 'decor');
  for (let u = -1; u <= 1; u++) add(u, 6, 0, B.STONE_BRICKS, 'decor');
  add(0, 7, 0, B.GLOWSTONE, 'decor');
  // The platform.
  for (let d = -GATE_REACH; d <= GATE_REACH; d++) {
    for (let u = -3; u <= 3; u++) add(u, -1, d, u === 0 && d !== 0 ? accent : B.STONE_BRICKS, 'ground');
  }
  return cells;
}

/** Seconds a gate stays open when nobody has gone through it, and how much is left of that once somebody has (for the rest of the party). */
export const GATE_SECONDS = 240;
export const GATE_AFTER_ENTRY = 45;
/** Seconds between the first one going in and the first wave, between waves, and the arena's stay after it is sealed or has collapsed. */
export const GAUNTLET_OMEN = 8;
export const GAUNTLET_PAUSE = 6;
export const GAUNTLET_AFTER = 90;
/** With nobody alive in the arena for this long, the gauntlet is lost. */
export const GAUNTLET_ABANDON = 25;

/** A twist on a gauntlet, rolled when the gate opens. */
export type GauntletMod = 'none' | 'swarm' | 'brutal';
export interface GauntletModDef {
  name: string;
  text: string;
  /** How many more monsters come. */
  count: number;
  /** How much more health they have, and how much harder they hit. */
  health: number;
  damage: number;
  /** What the sealed gauntlet pays, as a multiple, and how many more chests it leaves. */
  pay: number;
  chests: number;
  weight: number;
}
export const GAUNTLET_MODS: Record<GauntletMod, GauntletModDef> = {
  none: { name: '', text: '', count: 1, health: 1, damage: 1, pay: 1, chests: 0, weight: 55 },
  swarm: { name: 'Swarm', text: 'half again as many monsters', count: 1.5, health: 1, damage: 1, pay: 1.3, chests: 1, weight: 25 },
  brutal: { name: 'Brutal', text: 'tougher, harder-hitting monsters', count: 1, health: 1.5, damage: 1.25, pay: 1.35, chests: 1, weight: 20 },
};

export function rollGauntletMod(rand: () => number): GauntletMod {
  const mods = Object.keys(GAUNTLET_MODS) as GauntletMod[];
  let x = rand() * mods.reduce((s, m) => s + GAUNTLET_MODS[m].weight, 0);
  for (const m of mods) {
    x -= GAUNTLET_MODS[m].weight;
    if (x < 0) return m;
  }
  return 'none';
}

export interface GauntletGradeDef {
  /** What the gauntlet is called (the grade's own name is the rift's). */
  name: string;
  waves: readonly (readonly RiftSpawn[])[];
  /** Seconds it may take, from the first wave. */
  seconds: number;
  /** What sealing it pays each fighter. */
  reward: {
    xp: number;
    coins: number;
    gearLevel: readonly [number, number];
    gearRarity: readonly [number, number, number];
    /** The chance of an enchanted book as well. */
    tome: number;
  };
  /** The loot table the chests are filled from, and how many there are (a twist adds one). */
  chest: LootTableName;
  chests: number;
  /** The chance of a key back: one like it, and one of the grade above (the raging one has none above, and gives a second of its own). */
  again: number;
  up: number;
}

export const GAUNTLET_DEFS: Record<RiftGrade, GauntletGradeDef> = {
  uncommon: {
    name: 'Faint Rift Gauntlet',
    waves: [
      [{ kind: 'zombie', count: 5 }, { kind: 'skeleton', count: 3 }],
      [{ kind: 'spider', count: 4 }, { kind: 'zombie', count: 4 }, { kind: 'skeleton', count: 3 }],
      [{ kind: 'husk', count: 4 }, { kind: 'creeper', count: 2 }, { kind: 'zombie', count: 3 }],
      [{ kind: 'zombie', count: 1, elite: 6 }, { kind: 'husk', count: 3 }, { kind: 'skeleton', count: 2 }],
    ],
    seconds: 480,
    reward: { xp: 220, coins: 110, gearLevel: [3, 8], gearRarity: [65, 29, 6], tome: 0.25 },
    chest: 'cache',
    chests: 2,
    again: 0.15,
    up: 0.08,
  },
  rare: {
    name: 'Unstable Rift Gauntlet',
    waves: [
      [{ kind: 'zombie', count: 4 }, { kind: 'skeleton', count: 4 }, { kind: 'spider', count: 3 }],
      [{ kind: 'husk', count: 4 }, { kind: 'stray', count: 3 }, { kind: 'creeper', count: 3 }],
      [{ kind: 'enderman', count: 2 }, { kind: 'cave_spider', count: 5 }, { kind: 'creeper', count: 2 }],
      [{ kind: 'shade', count: 3 }, { kind: 'moss_lurker', count: 2 }],
      [{ kind: 'moss_lurker', count: 1, elite: 6 }, { kind: 'shade', count: 2 }, { kind: 'stray', count: 3 }],
    ],
    seconds: 600,
    reward: { xp: 560, coins: 290, gearLevel: [7, 14], gearRarity: [35, 47, 18], tome: 0.45 },
    chest: 'temple',
    chests: 2,
    again: 0.15,
    up: 0.08,
  },
  epic: {
    name: 'Raging Rift Gauntlet',
    waves: [
      [{ kind: 'skeleton', count: 5 }, { kind: 'zombie', count: 4 }, { kind: 'creeper', count: 3 }],
      [{ kind: 'moss_lurker', count: 2 }, { kind: 'spore_puff', count: 3 }, { kind: 'stray', count: 4 }],
      [{ kind: 'ember_wraith', count: 3 }, { kind: 'shade', count: 3 }, { kind: 'enderman', count: 2 }],
      [{ kind: 'ashen_knight', count: 3 }, { kind: 'hollow_priest', count: 2 }],
      [{ kind: 'shade', count: 3 }, { kind: 'ashen_knight', count: 2 }, { kind: 'hollow_priest', count: 1 }],
      [{ kind: 'ashen_knight', count: 1, elite: 7 }, { kind: 'hollow_priest', count: 1, elite: 4 }, { kind: 'shade', count: 2 }],
    ],
    seconds: 780,
    reward: { xp: 1400, coins: 700, gearLevel: [12, 24], gearRarity: [8, 48, 44], tome: 0.7 },
    chest: 'relic',
    chests: 3,
    again: 0.2,
    up: 0,
  },
};

/** The monster kinds the waves are made of (for a test that checks every one exists). */
export const GAUNTLET_KINDS: readonly MobKind[] = [...new Set(RIFT_GRADES.flatMap((g) => GAUNTLET_DEFS[g].waves.flatMap((w) => w.map((s) => s.kind))))];

/**
 * What a kill of a monster leaves, as a key: the chance of each grade by the tier of the monster (common and uncommon ones leave only faint keys,
 * rare ones faint and unstable, epic ones all three). A strong one of a dungeon is worth three, a monster out of a rift two, a boss ten.
 */
const KEY_CHANCE: Record<string, readonly [number, number, number]> = {
  common: [0, 0, 0],
  uncommon: [0.01, 0, 0],
  rare: [0.015, 0.008, 0],
  epic: [0.02, 0.015, 0.01],
};

export function riftKeyDrop(kind: MobKind, hostile: boolean, opts: { elite?: boolean; rift?: boolean; boss?: boolean }, rand: () => number): number | null {
  if (!hostile) return null;
  const odds = KEY_CHANCE[mobTier(kind)];
  const more = (opts.boss ? 10 : 1) * (opts.elite ? 3 : 1) * (opts.rift ? 2 : 1);
  // The best grade first: a monster that could leave a raging key does not leave a faint one instead.
  for (let i = 2; i >= 0; i--) {
    if (odds[i] > 0 && rand() < Math.min(1, odds[i] * more)) return RIFT_KEYS[RIFT_GRADES[i]];
  }
  return null;
}

// ---- the arena ----------------------------------------------------------------------------------

/** A round hall cut in solid rock under a sealed sky: the floor's radius, how high the air goes over it, and where its floor is. */
export const ARENA_RADIUS = 26;
export const ARENA_HEIGHT = 22;
export const ARENA_FLOOR = 150;
/** The portal back is in the south wall, this far from the middle. The players arrive in front of it, and the sealed gauntlet's chests stand in the middle. */
export const ARENA_EXIT_Z = 24;
export const ARENA_ENTRY_Z = 19;
/** The part of the arena's copy that is wiped when it is let go (a square round the hall; the rest is rock that nobody can change). */
export const ARENA_WIPE = 30;

/** Pillars of the hall, each capped with glowstone (the hall's only light): eight round the middle and, between them and taller, eight out by the wall. */
const PILLARS: readonly { r: number; a: number; h: number }[] = [
  ...Array.from({ length: 8 }, (_, k) => ({ r: 12.5, a: (k / 8) * Math.PI * 2, h: 8 })),
  ...Array.from({ length: 8 }, (_, k) => ({ r: 21.5, a: ((k + 0.5) / 8) * Math.PI * 2, h: 11 })),
];

/** The cells (offsets from the middle) the pillars stand on, with their heights. */
export const ARENA_PILLARS: readonly { dx: number; dz: number; h: number }[] = PILLARS.map((p) => ({ dx: Math.floor(Math.cos(p.a) * p.r), dz: Math.floor(Math.sin(p.a) * p.r), h: p.h }));

/**
 * Cut an arena into one chunk of a copy (the chunk at (ox, oz) is already solid rock): `cx` and `cz` are the middle of the hall.
 * Everything here is a function of the offsets from the middle, so every copy is the same.
 */
export function carveArena(blocks: Uint16Array, ox: number, oz: number, cx: number, cz: number): void {
  const R = ARENA_RADIUS;
  if (ox + CHUNK_SIZE <= cx - R - 2 || ox > cx + R + 2 || oz + CHUNK_SIZE <= cz - R - 2 || oz > cz + R + 2) return;
  const top = ARENA_FLOOR + ARENA_HEIGHT;
  const pillar = new Map<string, number>();
  for (const p of ARENA_PILLARS) pillar.set(`${p.dx},${p.dz}`, p.h);
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const dx = ox + lx - cx;
      const dz = oz + lz - cz;
      const r = Math.hypot(dx + 0.5, dz + 0.5);
      if (r >= R) continue;
      // The floor: stone bricks with a star of obsidian runes and a dais in the middle.
      const rune = r <= 20 && (Math.abs(dx) <= 0 || Math.abs(dz) <= 0 || Math.abs(Math.abs(dx) - Math.abs(dz)) <= 0);
      blocks[blockIndex(lx, ARENA_FLOOR, lz)] = r <= 3.6 || rune ? B.OBSIDIAN : B.STONE_BRICKS;
      for (let y = ARENA_FLOOR + 1; y <= top; y++) blocks[blockIndex(lx, y, lz)] = B.AIR;
      const h = pillar.get(`${dx},${dz}`);
      if (h !== undefined) {
        for (let y = ARENA_FLOOR + 1; y <= ARENA_FLOOR + h; y++) blocks[blockIndex(lx, y, lz)] = B.STONE_BRICKS;
        blocks[blockIndex(lx, ARENA_FLOOR + h, lz)] = B.GLOWSTONE;
      }
    }
  }
  // The portal back: a frame of obsidian and three by three of portal in the south wall, with a glowstone over each post.
  const px = cx;
  const pz = cz + ARENA_EXIT_Z;
  const put = (x: number, y: number, z: number, id: number): void => {
    if (x >= ox && x < ox + CHUNK_SIZE && z >= oz && z < oz + CHUNK_SIZE) blocks[blockIndex(x - ox, y, z - oz)] = id;
  };
  for (let u = -2; u <= 2; u++) {
    for (let v = 1; v <= 4; v++) {
      const frame = Math.abs(u) === 2 || v === 4;
      put(px + u, ARENA_FLOOR + v, pz, frame ? B.OBSIDIAN : B.PORTAL);
    }
  }
  put(px - 2, ARENA_FLOOR + 5, pz, B.GLOWSTONE);
  put(px + 2, ARENA_FLOOR + 5, pz, B.GLOWSTONE);
}

/** Is this block (offsets from the middle of the hall) one of the portal's? Used to tell the way out from the rest of the hall. */
export function isArenaExit(dx: number, dy: number, dz: number): boolean {
  return dz === ARENA_EXIT_Z && Math.abs(dx) <= 1 && dy >= ARENA_FLOOR + 1 && dy <= ARENA_FLOOR + 3;
}
