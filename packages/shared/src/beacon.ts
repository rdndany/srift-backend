import { BEACON, IS_OPAQUE, isBeaconBase } from './blocks';
import { POTIONS, type PotionEffect } from './items';
import { WORLD_HEIGHT } from './chunk';
import type { BlockReader } from './physics';

/**
 * The Beacon: a block of light on a pyramid of blocks of iron, gold, diamond or emerald (one to four layers), with a clear sky above it.
 * It gives one of the effects of the potions of the token shop, to every player in its range, for as long as it stands: a first effect from the
 * layers it has, and, with four layers, a second (regeneration, or the first again, stronger). Switching it on costs one ingot or gem.
 */
export const BEACON_MAX_LEVEL = 4;

/** The effects a beacon can give, in the order of their ids (a beacon is saved by name; the list only grows). */
export type BeaconEffect = Extract<PotionEffect, 'speed' | 'mining' | 'leaping' | 'water' | 'fire' | 'night' | 'wisdom' | 'jewels' | 'regen'>;
export const BEACON_EFFECTS: readonly BeaconEffect[] = ['speed', 'mining', 'leaping', 'water', 'fire', 'night', 'wisdom', 'jewels', 'regen'];

/** What each layer of the pyramid opens, as a first effect (the layers before it stay open): speed and mining first, leaping and water breathing with two, the rest with three. */
const TIERS: readonly (readonly BeaconEffect[])[] = [
  ['speed', 'mining'],
  ['leaping', 'water'],
  ['fire', 'night', 'wisdom', 'jewels'],
];

/** The first effects a beacon of this many layers may give. */
export function primaryOptions(level: number): BeaconEffect[] {
  const out: BeaconEffect[] = [];
  for (let i = 0; i < Math.min(level, TIERS.length); i++) out.push(...TIERS[i]);
  return out;
}

/** The second effect: with all four layers, regeneration or the first effect over again (stronger); nothing before. */
export function secondaryOptions(level: number, primary: BeaconEffect | ''): BeaconEffect[] {
  if (level < BEACON_MAX_LEVEL || !primary) return [];
  return primary === 'regen' ? ['regen'] : ['regen', primary];
}

/** What the beacon takes to be switched on: an iron ingot, a gold ingot, a diamond or an emerald (the item ids are in items.ts, the list here is what `pays` is told). */
export const BEACON_RANGE_BASE = 10;
export const BEACON_RANGE_PER_LEVEL = 10;
/** How far (blocks, on each side of it, any height) the beacon reaches. */
export const beaconRange = (level: number): number => BEACON_RANGE_BASE + BEACON_RANGE_PER_LEVEL * level;
/** Seconds a pulse of the beacon lasts on a player, and how often it pulses. */
export const beaconSeconds = (level: number): number => 9 + 2 * level;
export const BEACON_PULSE = 4;

/** How many whole layers of metal stand under the beacon at (x, y, z): layer 1 is 3 x 3, layer 2 is 5 x 5 and so on. */
export function pyramidLevel(world: BlockReader, x: number, y: number, z: number): number {
  let level = 0;
  for (let layer = 1; layer <= BEACON_MAX_LEVEL; layer++) {
    for (let dz = -layer; dz <= layer; dz++) for (let dx = -layer; dx <= layer; dx++) if (!isBeaconBase(world.getBlock(x + dx, y - layer, z + dz))) return level;
    level = layer;
  }
  return level;
}

/** Is the sky above the beacon open to its beam (glass lets it through; anything solid and opaque stops it)? */
export function beamClear(world: BlockReader, x: number, y: number, z: number): boolean {
  for (let yy = y + 1; yy < WORLD_HEIGHT; yy++) if (IS_OPAQUE[world.getBlock(x, yy, z)] === 1) return false;
  return true;
}

/** The layers a beacon at this block really has: 0 when the block is no beacon or its beam is blocked. */
export function beaconLevel(world: BlockReader, x: number, y: number, z: number): number {
  if (world.getBlock(x, y, z) !== BEACON) return 0;
  const level = pyramidLevel(world, x, y, z);
  return level > 0 && beamClear(world, x, y, z) ? level : 0;
}

/** The potion that shows what the effect does, as the stronger one when `strong` (the first effect of a beacon that also gives it as the second). */
export function beaconPower(effect: BeaconEffect, strong: boolean): number {
  const size = strong ? 'large' : 'small';
  return POTIONS.find((p) => p.effect === effect && p.size === size)?.power ?? 1;
}

/** The colour of an effect's liquid, for the beam. */
export function beaconColor(effect: BeaconEffect | ''): string {
  if (!effect) return '#e8fbff';
  return POTIONS.find((p) => p.effect === effect)?.color ?? '#e8fbff';
}

/** What the window and the saves know of one beacon's choice. */
export interface BeaconChoice {
  primary: BeaconEffect | '';
  secondary: BeaconEffect | '';
}

export const isBeaconEffect = (v: unknown): v is BeaconEffect => typeof v === 'string' && (BEACON_EFFECTS as readonly string[]).includes(v);

/** A choice that the layers allow (what a client sends is checked with this before it is kept). */
export function allowedChoice(level: number, primary: unknown, secondary: unknown): BeaconChoice | null {
  const p = isBeaconEffect(primary) ? primary : '';
  const s = isBeaconEffect(secondary) ? secondary : '';
  if (p && !primaryOptions(level).includes(p)) return null;
  if (s && !secondaryOptions(level, p).includes(s)) return null;
  if (!p && s) return null;
  return { primary: p, secondary: s };
}

/** One beacon as a player's screen draws it: where it is, its layers (0: no beam) and the colour of its beam. */
export interface BeaconView {
  x: number;
  y: number;
  z: number;
  level: number;
  /** The effect it gives first (the beam is tinted with it), or '' when it has not been switched on. */
  fx: BeaconEffect | '';
}

/** What the beacon window shows: where the beacon is, its layers, what is chosen, and what can be. */
export interface BeaconWindowView {
  x: number;
  y: number;
  z: number;
  level: number;
  primary: BeaconEffect | '';
  secondary: BeaconEffect | '';
}
