/**
 * The class weapons (and the shield and the orb of the off hand) in six tiers. A Recruit weapon is the plain item a class starts with (a greatsword, a staff, a bow); the five higher
 * tiers are items of their own with the same stats and way of use but a tier's name, look and wear (an Ironbound Greatsword, a Riftborn
 * Staff). Everything that asks "is this a staff?" asks `weaponBase(id)`, which turns every tier of a weapon into the first.
 *
 * Only what is in this file may be listed by `blocks.ts` (no imports of items here: the picture names must be known before the items are).
 */

import { GEAR_TIERS } from './gearTiers';

/** The weapons that come in tiers, by the name of their Recruit item (the order is the order of ids: do not change it). */
export const TIERED_WEAPON_NAMES = ['greatsword', 'dagger', 'staff', 'wand', 'spellbook', 'crossbow', 'bow', 'shield', 'orb'] as const;

/** The ids of the tiers 2..6: TIER_WEAPON_BASE + (tier - 2) * 9 + weapon. */
export const TIER_WEAPON_BASE = 800;
export const TIER_WEAPON_COUNT = 5 * TIERED_WEAPON_NAMES.length;

/** How much longer a weapon of each tier lasts than a Recruit one. */
export const TIER_WEAPON_DURABILITY: readonly number[] = [1, 1.25, 1.5, 1.8, 2.1, 2.5];

/** The name (and picture) of a weapon of a tier: `ironbound_greatsword` (tier 1 is the plain name). */
export function tierWeaponName(weapon: number, tier: number): string {
  const base = TIERED_WEAPON_NAMES[weapon];
  return tier <= 1 ? base : `${GEAR_TIERS[Math.min(GEAR_TIERS.length, tier) - 1].name.toLowerCase()}_${base}`;
}

/** Every picture the weapons of tiers 2..6 need, in id order. */
export const TIER_WEAPON_NAMES: readonly string[] = Array.from({ length: TIER_WEAPON_COUNT }, (_, i) =>
  tierWeaponName(i % TIERED_WEAPON_NAMES.length, 2 + Math.floor(i / TIERED_WEAPON_NAMES.length)),
);
