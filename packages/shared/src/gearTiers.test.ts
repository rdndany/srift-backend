import { describe, expect, it } from 'vitest';
import {
  CLASS_LEVELS,
  GEAR_TIERS,
  GEAR_TIER_MAX_LEVEL,
  HK,
  I,
  MAX_GEAR_STATS,
  RARITIES,
  armorId,
  gearStack,
  gearTierOf,
  gradeName,
  makeStack,
  mulberry32,
  outfitId,
  parseGear,
  pickRarity,
  rarityTone,
  rollGear,
  tooltipLines,
  tooltipName,
} from './index';

describe('the tiers of gear', () => {
  it('cover every class level once, one after the other, up to the level cap', () => {
    expect(GEAR_TIERS[0].min).toBe(1);
    expect(GEAR_TIER_MAX_LEVEL).toBe(CLASS_LEVELS.max);
    GEAR_TIERS.forEach((t, i) => {
      expect(t.id).toBe(i + 1);
      expect(t.max).toBeGreaterThanOrEqual(t.min);
      if (i > 0) expect(t.min).toBe(GEAR_TIERS[i - 1].max + 1);
    });
    expect(new Set(GEAR_TIERS.map((t) => t.name)).size).toBe(GEAR_TIERS.length);
  });

  it('say which tier a level is in, and treat what is out of range as the nearest', () => {
    for (let l = 1; l <= CLASS_LEVELS.max; l++) {
      const t = gearTierOf(l);
      expect(l).toBeGreaterThanOrEqual(t.min);
      expect(l).toBeLessThanOrEqual(t.max);
    }
    expect(gearTierOf(5).name).toBe('Recruit');
    expect(gearTierOf(6).name).toBe('Ironbound');
    expect(gearTierOf(0).id).toBe(1);
    expect(gearTierOf(-4).id).toBe(1);
    expect(gearTierOf(99).id).toBe(GEAR_TIERS.length);
    expect(gearTierOf(Number.NaN).id).toBe(1);
  });
});

describe('the grades of gear', () => {
  it('are Common (no roll), Uncommon, Rare, Epic and Legendary, each with more stats and more power than the last', () => {
    expect(gradeName(0)).toBe('Common');
    expect(RARITIES.map((r) => r.name)).toEqual(['Uncommon', 'Rare', 'Epic', 'Legendary']);
    RARITIES.forEach((r, i) => {
      expect(gradeName(r.id)).toBe(r.name);
      if (i > 0) {
        expect(r.power).toBeGreaterThan(RARITIES[i - 1].power);
        expect(r.value).toBeGreaterThan(RARITIES[i - 1].value);
        expect(r.stats).toBeGreaterThanOrEqual(RARITIES[i - 1].stats);
      }
    });
    expect(Math.max(...RARITIES.map((r) => r.stats))).toBe(MAX_GEAR_STATS);
  });

  it('give a Legendary piece four stats, and are never rolled by chance', () => {
    const rand = mulberry32(5);
    for (const id of [I.GREATSWORD, armorId(1, 'iron'), I.STAFF, I.BOW]) {
      const roll = rollGear(id, 12, 4, undefined, rand)!;
      expect(roll.r).toBe(4);
      expect(roll.s.length).toBe(MAX_GEAR_STATS);
      expect(new Set(roll.s.map(([k]) => k)).size).toBe(MAX_GEAR_STATS);
    }
    // The weights of a drop have three places (Uncommon, Rare, Epic): a Legendary is only ever made on purpose.
    const r2 = mulberry32(9);
    for (let i = 0; i < 2000; i++) expect(pickRarity([1, 1, 1], r2)).toBeLessThanOrEqual(3);
  });

  it('survive saving and sending, and no grade above Legendary does', () => {
    const roll = rollGear(I.GREATSWORD, 20, 4, 'warrior', mulberry32(2))!;
    expect(parseGear(roll, I.GREATSWORD)).toEqual(roll);
    expect(parseGear({ ...roll, r: 5 }, I.GREATSWORD)).toBeUndefined();
  });
});

describe('what the tooltip says of them', () => {
  const found = (id: number, level: number, rarity: 1 | 2 | 3 | 4) => gearStack(id, level, rarity, undefined, mulberry32(level * 7 + rarity));

  it('calls a found piece by its tier, not by the material of the item, and says the tier and the grade', () => {
    const chest = found(armorId(1, 'diamond'), 8, 2);
    expect(tooltipName(chest).startsWith('Ironbound Chestplate')).toBe(true);
    expect(tooltipName(chest)).not.toMatch(/diamond/i);
    const sword = found(I.GREATSWORD, 3, 1);
    expect(tooltipName(sword).startsWith('Recruit Greatsword')).toBe(true);
    const lines = tooltipLines(chest);
    expect(lines[1]).toEqual({ text: 'Rare Equipment', color: 'superior' });
    expect(lines.map((l) => l.text)).toContain('Tier 2: Ironbound (levels 6 to 10)');
  });

  it('shows a plain piece as Common, with no tier', () => {
    const lines = tooltipLines(makeStack(armorId(1, 'iron'), 1));
    expect(lines[1]).toEqual({ text: 'Common Equipment', color: 'name' });
    expect(lines.some((l) => l.text.startsWith('Tier '))).toBe(false);
    expect(tooltipName(makeStack(armorId(1, 'iron'), 1))).toBe('Iron Chestplate');
    expect(tooltipLines(makeStack(I.GREATSWORD, 1))[1].text).toBe('Common Equipment');
    // A cosmetic outfit is no gear: it has no grade.
    expect(tooltipLines(makeStack(outfitId('warrior', 0), 1))[1].text).not.toMatch(/Common/);
  });

  it('colours the grades white, green, blue, purple and orange', () => {
    expect([0, 1, 2, 3, 4].map(rarityTone)).toEqual(['name', 'uncommon', 'superior', 'epic', 'legendary']);
    const legendary = found(I.GREATSWORD, 25, 4);
    expect(tooltipLines(legendary)[0].color).toBe('legendary');
    expect(tooltipLines(legendary)[1].text).toBe('Legendary Equipment');
  });

  it('leaves the relics of the Hollow King their own names and no tier', () => {
    const lines = tooltipLines(makeStack(HK.BLADE, 1));
    expect(lines[0].text).toBe('Emberfall, Blade of the King');
    expect(lines[0].color).toBe('legendary');
    expect(lines[1]).toEqual({ text: 'Legendary Equipment', color: 'legendary' });
  });
});
