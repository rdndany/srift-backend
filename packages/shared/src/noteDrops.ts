import type { MobKind } from './mobs';
import { shownTier, type MobTier } from './mobTier';

/**
 * What a Token Note is worth when a monster drops one. Pure rules, no world and no wallet: the server calls `rollNote` with its own dice
 * and its own cap, and only the server ever reserves tokens for the result.
 *
 * The most a single note can be worth is a share of the `cap` (the server's number of tokens that is worth about one to two dollars, see
 * `TokenService.noteCap`), and the share grows with how dangerous the creature is. So however lucky a kill is, it can never drop more than a
 * boss's share of the cap, and ordinary monsters drop a fraction of it. The value is rolled skewed toward the bottom, so most notes are small.
 *
 * Every number here is a first guess to be tuned by playing: they are all in one table on purpose.
 */

/** The creature a note drops from: its tier, or `boss`. A strong one of a dungeon counts a step higher (see `shownTier`). */
export type NoteTier = MobTier | 'boss';

export interface NoteDropRule {
  /** The chance a kill drops a note at all. */
  chance: number;
  /** The most a note from this tier is worth, as a share of the cap (0..1). */
  max: number;
}

export const NOTE_DROPS: Record<NoteTier, NoteDropRule> = {
  common: { chance: 0.05, max: 0.01 },
  uncommon: { chance: 0.07, max: 0.03 },
  rare: { chance: 0.12, max: 0.1 },
  epic: { chance: 0.2, max: 0.3 },
  boss: { chance: 1, max: 1 },
};

/** How hard the roll leans to the small end: value = max * u^SKEW with u uniform in [0, 1). 3 puts the middle roll at an eighth of the maximum. */
export const NOTE_SKEW = 3;

/** The smallest note there is, in tokens. */
export const NOTE_MIN = 0.00001;

/** Tokens are kept to a millionth. */
const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

/** A note's value as text: as many decimals as it has, up to six, and no trailing zeros (0.00001, 1.5, 120). */
export function formatNote(amount: number): string {
  if (!Number.isFinite(amount)) return '0';
  return amount.toFixed(6).replace(/\.?0+$/, '') || '0';
}

/** The tier to roll a drop by: a boss, else the creature's own tier (a step higher for an elite). */
export function noteTier(mob: { kind: MobKind; elite?: boolean; boss?: boolean }): NoteTier {
  return mob.boss ? 'boss' : shownTier(mob.kind, mob.elite === true);
}

/** The most a note of this tier can be worth under `cap` tokens. */
export const noteMax = (tier: NoteTier, cap: number): number => (Number.isFinite(cap) && cap > 0 ? round6(Math.max(NOTE_MIN, NOTE_DROPS[tier].max * cap)) : 0);

/**
 * The value of the note a kill drops, in tokens, or null when it drops none. Two dice: one for whether, one for how much. Never more than
 * `noteMax(tier, cap)`, never less than `NOTE_MIN`, and null for a cap that is not a positive number.
 */
export function rollNote(tier: NoteTier, cap: number, rand: () => number): number | null {
  const max = noteMax(tier, cap);
  if (max <= 0) return null;
  const rule = NOTE_DROPS[tier];
  if (rand() >= rule.chance) return null;
  const u = Math.min(Math.max(rand(), 0), 1 - Number.EPSILON);
  return Math.min(max, Math.max(NOTE_MIN, round6(max * u ** NOTE_SKEW)));
}

// ---- when the hero who carries notes dies ---------------------------------------------------------------------------

/** A death by a creature drops between these shares of the unbanked notes carried (the share is rolled each time), by note and not by value. */
export const DEATH_DROP_MIN = 0.3;
export const DEATH_DROP_MAX = 0.5;
/** A dropped note belongs to the hero who dropped it for this long, then to anybody (who may take it, see the room), then it is destroyed. Seconds from the death. */
export const GROUND_OWNER_SECONDS = 10;
export const GROUND_SECONDS = 30;
/** A note taken from another wallet's death cannot be banked for this long. */
export const LOOT_LOCK_HOURS = 24;
/** How close a hero must stand to a note on the ground to take it (blocks). */
export const GROUND_PICKUP_RANGE = 2;

/**
 * How many of `count` notes fall when their carrier is killed by a creature. A share between `DEATH_DROP_MIN` and `DEATH_DROP_MAX` of the
 * count is rolled, and its fraction of a note is decided by a die, so the expected number is exactly the share: a hero with one note loses
 * it about two times in five, not always and not never. Never more than `count`.
 */
export function rollDeathDrop(count: number, rand: () => number): number {
  if (!Number.isInteger(count) || count <= 0) return 0;
  const share = DEATH_DROP_MIN + (DEATH_DROP_MAX - DEATH_DROP_MIN) * Math.min(Math.max(rand(), 0), 1);
  const exact = count * share;
  const whole = Math.floor(exact);
  return Math.min(count, whole + (rand() < exact - whole ? 1 : 0));
}

/** How many Token Notes each size of satchel carries (smallest first). A hero with none in use carries none. */
export const SATCHEL_SLOTS: readonly number[] = [6, 12, 24];

// ---- what the client is shown of its satchel -----------------------------------------------------------------------

/** One Token Note in a satchel. Times are seconds from the moment the view was made (the client counts down by itself). */
export interface SatchelNote {
  id: string;
  /** Tokens. */
  amount: number;
  /** Seconds before it can be banked (0: now). */
  lockLeft: number;
  /** Seconds before it is worth nothing. */
  expireLeft: number;
}

/** A note on the ground near the hero. */
export interface GroundNoteView {
  id: string;
  amount: number;
  x: number;
  y: number;
  z: number;
  /** It fell from this hero. */
  mine: boolean;
  /** Seconds the owner alone may take it (0: anyone). For anybody but the owner this is the time before it can be taken. */
  ownerLeft: number;
  /** Seconds before it is destroyed. */
  left: number;
}

/** The satchel as the server last described it (see the `satchel` message): what is in it, the banking cast, and the notes on the ground nearby. */
export interface SatchelView {
  /** How many slots the satchel in use has left: the notes it can still carry, and the notes it can still bank (0: none in use). */
  slots: number;
  /** How many slots the satchel in use had when it was new (0: none in use). Each note banked uses one slot up for good. */
  size: number;
  /** Satchels the wallet holds that are not in use yet (the next one opens when this one is used up). */
  spare: number;
  notes: SatchelNote[];
  /** Seconds before the hero may bank, after a fight (0: it may bank now). */
  bankIn: number;
  /** Banking, while a cast is going: the milliseconds it takes and the milliseconds left when this was sent (the client runs it down by its own clock). */
  cast: { total: number; left: number } | null;
  ground: GroundNoteView[];
}
