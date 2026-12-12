import { describe, expect, it } from 'vitest';
import {
  CLASS_IDS,
  GEAR_TIERS,
  I,
  TIERED_WEAPONS,
  getItem,
  gearItemFor,
  gearStack,
  mulberry32,
  randomGear,
  tierWeaponId,
  tooltipName,
  weaponBase,
  weaponTier,
  offhandModifier,
  shopOf,
} from './index';

describe('the class weapons in tiers', () => {
  it('every weapon has an item for each tier, and every one of them turns back into the plain weapon', () => {
    const seen = new Set<number>();
    for (const base of TIERED_WEAPONS) {
      for (let tier = 1; tier <= 6; tier++) {
        const id = tierWeaponId(base, tier);
        expect(seen.has(id)).toBe(false);
        seen.add(id);
        expect(weaponBase(id)).toBe(base);
        expect(weaponTier(id)).toBe(tier);
        const item = getItem(id);
        const plain = getItem(base);
        expect(item.weapon).toEqual(plain.weapon);
        expect(item.use).toBe(plain.use);
        expect(item.carry).toBe(plain.carry);
        expect(item.offhand).toBe(plain.offhand);
        if (tier > 1) {
          expect(item.name.startsWith(GEAR_TIERS[tier - 1].name.toLowerCase())).toBe(true);
          if (plain.durability > 0) expect(item.durability).toBeGreaterThan(getItem(tierWeaponId(base, tier - 1)).durability);
        }
      }
    }
    expect(weaponBase(I.IRON_INGOT)).toBe(I.IRON_INGOT);
    expect(weaponTier(I.IRON_INGOT)).toBe(0);
  });

  it('a found weapon is of the tier of its level, and named for it', () => {
    const rand = mulberry32(5);
    expect(gearItemFor(I.STAFF, 12)).toBe(tierWeaponId(I.STAFF, 3));
    expect(gearItemFor(I.IRON_INGOT, 12)).toBe(I.IRON_INGOT);
    const staff = gearStack(I.STAFF, 12, 2, 'mage', rand);
    expect(weaponTier(staff.id)).toBe(3);
    expect(tooltipName(staff).startsWith('Emberforged Staff')).toBe(true);
    const seen = new Set<number>();
    for (let n = 0; n < 200; n++) seen.add(weaponBase(randomGear(18, 1, 'ranger', rand).id));
    expect([...seen].some((id) => id === I.BOW)).toBe(true);
    for (let n = 0; n < 100; n++) {
      const id = randomGear(18, 1, 'ranger', rand).id;
      if (getItem(id).weapon || getItem(id).use === 'bow') expect(weaponTier(id)).toBe(4);
    }
  });

  it('a dagger of any tier works as a dagger', () => {
    expect(offhandModifier(tierWeaponId(I.DAGGER, 5))).toEqual(offhandModifier(I.DAGGER));
    expect(offhandModifier(tierWeaponId(I.DAGGER, 5))).not.toBeNull();
  });

  it('the shops sell the weapon of the tier of the level', () => {
    for (const npc of ['garrick', 'lysa', 'fenna']) {
      const shop = shopOf(npc);
      if (!shop) continue;
      for (const w of shop.stock) {
        if (w.gear && weaponTier(w.id) > 0) expect(weaponTier(w.id)).toBe(Math.min(6, Math.max(1, Math.ceil(w.gear.l / 5))));
      }
    }
    expect(CLASS_IDS.length).toBe(3);
  });
});
