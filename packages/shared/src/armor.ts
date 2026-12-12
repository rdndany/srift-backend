/**
 * Armor, with the original game's numbers.
 *
 * Four slots (helmet, chestplate, leggings, boots) and four craftable materials. Each piece gives
 * "defense points" (a full armor icon is 2 points, 20 points is a full set of diamond). Damage is
 * reduced by the formula the original uses since 1.9:
 *
 *   reduction = min(20, max(defense / 5, defense - damage / (2 + toughness / 4))) / 25
 *
 * Armor protects against attacks (mobs, arrows, explosions) but not against falling, drowning,
 * starving or the void. Every piece takes `max(1, floor(damage / 4))` wear when you are hit.
 */

import { GEAR_TIERS } from './gearTiers';
import { HK_DEFENSE, HK_DURABILITY, HK_TOUGHNESS } from './hollowKingData';

export const ARMOR_SLOTS = ['helmet', 'chestplate', 'leggings', 'boots'] as const;
export type ArmorSlot = (typeof ARMOR_SLOTS)[number];

/** Chainmail is not craftable in the original either (it only drops from mobs), so it is left out. */
export const ARMOR_MATERIALS = ['leather', 'gold', 'iron', 'diamond'] as const;
export type ArmorMaterial = (typeof ARMOR_MATERIALS)[number];

/** Defense points per piece: [helmet, chestplate, leggings, boots]. */
export const ARMOR_DEFENSE: Record<ArmorMaterial, readonly [number, number, number, number]> = {
  leather: [1, 3, 2, 1],
  gold: [2, 5, 3, 1],
  iron: [2, 6, 5, 2],
  diamond: [3, 8, 6, 3],
};

/** Durability = material multiplier x slot base. */
const MATERIAL_DURABILITY: Record<ArmorMaterial, number> = { leather: 5, gold: 7, iron: 15, diamond: 33 };
const SLOT_DURABILITY: readonly [number, number, number, number] = [11, 16, 15, 13];

/** Extra resistance of heavy armor against strong hits. */
export const ARMOR_TOUGHNESS: Record<ArmorMaterial, number> = { leather: 0, gold: 0, iron: 0, diamond: 2 };

export const MAX_DEFENSE = 20;

/** The classes that have clothes of their own (the same ids as `ClassId`, written out so that this file need not import classes). */
export const OUTFIT_CLASSES = ['warrior', 'mage', 'ranger'] as const;
export type OutfitClass = (typeof OUTFIT_CLASSES)[number];

// ---- the armor of the classes: three kinds, six tiers ------------------------------------------------------------------

/** How heavy a suit is. Each class wears one kind: the Warrior heavy, the Ranger medium, the Mage light. */
export const ARMOR_TYPES = ['light', 'medium', 'heavy'] as const;
export type ArmorType = (typeof ARMOR_TYPES)[number];

export const CLASS_ARMOR_TYPE: Record<OutfitClass, ArmorType> = { warrior: 'heavy', ranger: 'medium', mage: 'light' };

/** The kind of armor a class wears (null for an id that is not a class). */
export const armorTypeOfClass = (classId: string): ArmorType | null => (CLASS_ARMOR_TYPE as Record<string, ArmorType | undefined>)[classId] ?? null;

/** The class that wears a kind of armor. */
export const classOfArmorType = (type: ArmorType): OutfitClass => OUTFIT_CLASSES.find((c) => CLASS_ARMOR_TYPE[c] === type) ?? 'warrior';

/** The tiers of armor (the same six as `GEAR_TIERS`: one for every five levels). */
export const ARMOR_TIERS = 6;

/** What a whole suit gives at each tier (helmet to boots added up). Heavy beats medium beats light; the Hollow King's armor (20) beats them all. */
const SET_DEFENSE: Record<ArmorType, readonly number[]> = {
  light: [3, 5, 6, 8, 10, 12],
  medium: [5, 7, 9, 11, 13, 15],
  heavy: [7, 9, 12, 15, 17, 19],
};
/** Extra resistance against strong hits, for the heaviest suits of the last tiers. */
const SET_TOUGHNESS: Record<ArmorType, readonly number[]> = {
  light: [0, 0, 0, 0, 0, 0],
  medium: [0, 0, 0, 0, 1, 1],
  heavy: [0, 0, 0, 1, 2, 2],
};
/** How a suit is shared among its pieces: a chestplate carries the most. */
const SLOT_SHARE: readonly [number, number, number, number] = [0.15, 0.4, 0.3, 0.15];
/** Durability of a piece = this x the slot's base (leather is 5, diamond 33). */
const TIER_DURABILITY: readonly number[] = [5, 8, 12, 17, 24, 33];
/** The material a piece falls back to where only the four plain materials are drawn (the figure of a player wearing it). */
const TIER_LOOK: readonly ArmorMaterial[] = ['leather', 'iron', 'gold', 'iron', 'diamond', 'diamond'];

/** Share a suit's defense among its four pieces (the pieces always add up to the total). */
function splitDefense(total: number): [number, number, number, number] {
  const raw = SLOT_SHARE.map((s) => s * total);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => [v - out[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left-- <= 0) break;
    out[i]++;
  }
  return out as [number, number, number, number];
}

/** The defense of one piece of a class's armor (tiers count from 1). */
export function tierArmorDefense(type: ArmorType, tier: number, slotIndex: number): number {
  return splitDefense(SET_DEFENSE[type][clampTier(tier) - 1])[slotIndex] ?? 0;
}

const clampTier = (tier: number): number => Math.min(ARMOR_TIERS, Math.max(1, Math.floor(tier) || 1));

/** A piece of the armor of a class: its kind, its tier (1..6), its slot. */
export function tierArmorDef(slotIndex: number, type: ArmorType, tier: number): ArmorDef {
  const t = clampTier(tier);
  return {
    slot: ARMOR_SLOTS[slotIndex],
    slotIndex,
    material: TIER_LOOK[t - 1],
    defense: tierArmorDefense(type, t, slotIndex),
    toughness: SET_TOUGHNESS[type][t - 1],
    durability: TIER_DURABILITY[t - 1] * SLOT_DURABILITY[slotIndex],
    type,
    tier: t,
  };
}

/** What a piece of class armor is called, by kind: a hood, a cap or a helm, a robe, a jerkin or a cuirass... */
export const TIER_ARMOR_PIECES: Record<ArmorType, readonly [string, string, string, string]> = {
  light: ['hood', 'robe', 'trousers', 'slippers'],
  medium: ['cap', 'jerkin', 'leggings', 'boots'],
  heavy: ['helm', 'cuirass', 'greaves', 'sabatons'],
};

/** The name (and picture) of a piece of class armor, such as `ironbound_cuirass`. */
export function tierArmorName(tier: number, type: ArmorType, slotIndex: number): string {
  return `${GEAR_TIERS[Math.min(ARMOR_TIERS, Math.max(1, Math.floor(tier))) - 1].name.toLowerCase()}_${TIER_ARMOR_PIECES[type][slotIndex]}`;
}

/** Every picture a piece of class armor needs, in id order (the atlas lists them last). */
export const TIER_ARMOR_NAMES: readonly string[] = Array.from({ length: ARMOR_TIERS * ARMOR_TYPES.length * ARMOR_SLOTS.length }, (_, i) => {
  const tier = Math.floor(i / (ARMOR_TYPES.length * ARMOR_SLOTS.length)) + 1;
  const type = ARMOR_TYPES[Math.floor(i / ARMOR_SLOTS.length) % ARMOR_TYPES.length];
  return tierArmorName(tier, type, i % ARMOR_SLOTS.length);
});

export interface ArmorDef {
  slot: ArmorSlot;
  /** Set for the armor of the classes (see `tierArmorDef`): worn only by the class that wears this kind. */
  type?: ArmorType;
  /** The tier (1..6) of that armor. */
  tier?: number;
  /** Set for the clothes of a class (a Warrior's helm, a Mage's robe): worn like armor, but only for the look: no defense, never wears out. */
  outfit?: OutfitClass;
  /** 0 = helmet .. 3 = boots. */
  slotIndex: number;
  material: ArmorMaterial;
  defense: number;
  toughness: number;
  durability: number;
  /** Set for the armor of a set with a look of its own (the Hollow King's: burning stone); the material is then only what it falls back to. */
  set?: 'hollow_king';
}

export function armorDef(slotIndex: number, material: ArmorMaterial): ArmorDef {
  return {
    slot: ARMOR_SLOTS[slotIndex],
    slotIndex,
    material,
    defense: ARMOR_DEFENSE[material][slotIndex],
    toughness: ARMOR_TOUGHNESS[material],
    durability: MATERIAL_DURABILITY[material] * SLOT_DURABILITY[slotIndex],
  };
}

/** A piece of the Hollow King's armor: the best there is, and it burns (see hollowKingData.ts). */
export function hollowKingArmorDef(slotIndex: number): ArmorDef {
  return { slot: ARMOR_SLOTS[slotIndex], slotIndex, material: 'diamond', defense: HK_DEFENSE[slotIndex], toughness: HK_TOUGHNESS, durability: HK_DURABILITY[slotIndex], set: 'hollow_king' };
}

/** A piece of a class's clothes: it goes in the same slot as armor, protects nothing and does not wear. */
export function outfitDef(slotIndex: number, outfit: OutfitClass): ArmorDef {
  return { slot: ARMOR_SLOTS[slotIndex], slotIndex, material: 'leather', defense: 0, toughness: 0, durability: 0, outfit };
}

/** Fraction of an attack of `damage` that armor absorbs (0..0.8). */
export function armorReduction(damage: number, defense: number, toughness = 0): number {
  if (defense <= 0 || damage <= 0) return 0;
  const d = Math.max(defense / 5, defense - damage / (2 + toughness / 4));
  return Math.min(MAX_DEFENSE, d) / 25;
}

/** Damage left after armor. */
export function reduceDamage(damage: number, defense: number, toughness = 0): number {
  return damage * (1 - armorReduction(damage, defense, toughness));
}

/** Wear each worn piece takes from one hit of `damage`. */
export function armorWear(damage: number): number {
  return Math.max(1, Math.floor(damage / 4));
}