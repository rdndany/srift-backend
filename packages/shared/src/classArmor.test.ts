import { describe, expect, it } from 'vitest';
import {
  ARMOR_SLOTS,
  ARMOR_TIERS,
  ARMOR_TYPES,
  CLASS_ARMOR_TYPE,
  CLASS_IDS,
  GEAR_TIERS,
  MAX_DEFENSE,
  TIER_ARMOR_NAMES,
  armorTypeOfClass,
  classOfArmorType,
  gearRefuse,
  gearUsable,
  getItem,
  makeStack,
  mulberry32,
  gearStack,
  RECIPES,
  I,
  findRecipe,
  TIERED_WEAPONS,
  tierWeaponId,
  tierArmorDefense,
  tierArmorId,
  tooltipLines,
  tooltipName,
} from './index';
import { HK_DEFENSE } from './hollowKingData';

const sum = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0);

describe('the armor of the classes', () => {
  it('has a piece for every tier, kind and slot, each with a name of its own', () => {
    const names = new Set<string>();
    for (let tier = 1; tier <= ARMOR_TIERS; tier++) {
      for (const type of ARMOR_TYPES) {
        ARMOR_SLOTS.forEach((slot, slotIndex) => {
          const item = getItem(tierArmorId(tier, type, slotIndex));
          expect(item.armor?.type).toBe(type);
          expect(item.armor?.tier).toBe(tier);
          expect(item.armor?.slot).toBe(slot);
          expect(item.name.startsWith(GEAR_TIERS[tier - 1].name.toLowerCase())).toBe(true);
          names.add(item.name);
        });
      }
    }
    expect(names.size).toBe(ARMOR_TIERS * ARMOR_TYPES.length * ARMOR_SLOTS.length);
    expect(TIER_ARMOR_NAMES.length).toBe(names.size);
  });

  it('the Warrior wears heavy armor, the Ranger medium and the Mage light', () => {
    expect(CLASS_ARMOR_TYPE).toEqual({ warrior: 'heavy', ranger: 'medium', mage: 'light' });
    expect(armorTypeOfClass('mage')).toBe('light');
    expect(armorTypeOfClass('nobody')).toBeNull();
    for (const c of CLASS_IDS) expect(classOfArmorType(armorTypeOfClass(c)!)).toBe(c);
  });

  it('grows with the tier, heavier kinds protect more, and nothing beats the Hollow King', () => {
    for (const type of ARMOR_TYPES) {
      let last = 0;
      for (let tier = 1; tier <= ARMOR_TIERS; tier++) {
        const total = sum([0, 1, 2, 3].map((s) => tierArmorDefense(type, tier, s)));
        expect(total).toBeGreaterThan(last);
        expect(total).toBeLessThan(sum(HK_DEFENSE));
        expect(total).toBeLessThanOrEqual(MAX_DEFENSE);
        last = total;
      }
    }
    for (let tier = 1; tier <= ARMOR_TIERS; tier++) {
      const total = (t: (typeof ARMOR_TYPES)[number]): number => sum([0, 1, 2, 3].map((s) => tierArmorDefense(t, tier, s)));
      expect(total('heavy')).toBeGreaterThan(total('medium'));
      expect(total('medium')).toBeGreaterThan(total('light'));
    }
    // The chestplate carries the most.
    expect(tierArmorDefense('heavy', 4, 1)).toBeGreaterThan(tierArmorDefense('heavy', 4, 0));
  });

  it('only the class that wears the kind can put it on', () => {
    const cuirass = makeStack(tierArmorId(2, 'heavy', 1), 1);
    expect(gearUsable(cuirass, { id: 'warrior', level: 1 })).toBe(true);
    expect(gearUsable(cuirass, { id: 'mage', level: 30 })).toBe(false);
    expect(gearRefuse(cuirass, { id: 'mage', level: 30 })).toBe('Heavy armor is for a Warrior.');
    expect(gearUsable(cuirass, null)).toBe(true); // no class: anyone, like every plain piece
    const robe = gearStack(tierArmorId(1, 'light', 1), 3, 2, undefined, mulberry32(4));
    expect(robe.gear?.c).toBe('mage'); // a found piece of class armor is for its class
    expect(gearUsable(robe, { id: 'ranger', level: 30 })).toBe(false);
  });

  it('is named and explained by its tooltip', () => {
    const helm = makeStack(tierArmorId(3, 'heavy', 0), 1);
    expect(tooltipName(helm)).toBe('Emberforged Helm');
    const text = tooltipLines(helm, 'mage').map((l) => l.text);
    expect(text).toContain('Heavy armor: worn by the Warrior, not your Mage');
    expect(text.some((t) => t.startsWith('Tier 3: Emberforged'))).toBe(true);
    const found = gearStack(tierArmorId(3, 'light', 1), 12, 2, undefined, mulberry32(9));
    expect(tooltipName(found).startsWith('Emberforged Robe')).toBe(true);
  });

  it('can be crafted up to the fourth tier, by kind, and the weapons are reforged from the tier below', () => {
    const made = (id: number) => RECIPES.filter((r) => r.result.id === id);
    for (let tier = 1; tier <= ARMOR_TIERS; tier++) {
      for (const type of ARMOR_TYPES) {
        for (let slot = 0; slot < 4; slot++) expect(made(tierArmorId(tier, type, slot)).length, `${type} ${tier} ${slot}`).toBe(tier <= 4 ? 1 : 0);
      }
    }
    for (const base of TIERED_WEAPONS) {
      for (let tier = 2; tier <= 6; tier++) {
        const r = made(tierWeaponId(base, tier));
        expect(r.length).toBe(tier <= 4 ? 1 : 0);
        if (r[0]) expect(r[0].shapeless).toContain(tierWeaponId(base, tier - 1));
      }
    }
  });

  it('does not reforge a weapon that has stats of its own', () => {
    const grid = (stack: ReturnType<typeof makeStack>) => [stack, makeStack(I.IRON_INGOT, 1), makeStack(I.IRON_INGOT, 1), makeStack(I.IRON_INGOT, 1)];
    const plain = makeStack(I.STAFF, 1);
    expect(findRecipe(grid(plain), 2, 2)?.result.id).toBe(tierWeaponId(I.STAFF, 2));
    const rolled = gearStack(I.STAFF, 3, 2, 'mage', mulberry32(1));
    expect(findRecipe(grid(rolled), 2, 2)).toBeNull();
  });
});
