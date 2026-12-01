import { describe, expect, it } from 'vitest';
import { NOTE_DROPS, NOTE_MIN, NOTE_SKEW, formatNote, noteMax, noteTier, rollNote, type NoteTier } from './noteDrops';
import { MOB_TIERS } from './mobTier';

/** A dice that hands out these numbers in turn. */
const dice = (...n: number[]) => {
  let i = 0;
  return () => n[i++ % n.length];
};

const TIERS = Object.keys(NOTE_DROPS) as NoteTier[];

describe('Token Note drops', () => {
  it('has a rule for every tier, and no rule that can pay more than the cap', () => {
    expect(TIERS).toEqual([...MOB_TIERS, 'boss']);
    for (const t of TIERS) {
      expect(NOTE_DROPS[t].chance).toBeGreaterThan(0);
      expect(NOTE_DROPS[t].chance).toBeLessThanOrEqual(1);
      expect(NOTE_DROPS[t].max).toBeGreaterThan(0);
      expect(NOTE_DROPS[t].max).toBeLessThanOrEqual(1);
    }
    // a harder creature never drops less than an easier one
    for (let i = 1; i < TIERS.length; i++) {
      expect(NOTE_DROPS[TIERS[i]].max).toBeGreaterThanOrEqual(NOTE_DROPS[TIERS[i - 1]].max);
      expect(NOTE_DROPS[TIERS[i]].chance).toBeGreaterThanOrEqual(NOTE_DROPS[TIERS[i - 1]].chance);
    }
  });

  it('drops nothing when the first die says no, and something when it says yes', () => {
    expect(rollNote('common', 100, dice(NOTE_DROPS.common.chance, 0.5))).toBeNull(); // (at the chance exactly: no)
    expect(rollNote('common', 100, dice(0.9, 0.5))).toBeNull();
    expect(rollNote('common', 100, dice(NOTE_DROPS.common.chance - 1e-9, 0.5))).not.toBeNull();
  });

  it('rolls skewed to the small end, never past the tier maximum, never under the smallest note', () => {
    const cap = 200;
    expect(rollNote('epic', cap, dice(0, 0.5))).toBeCloseTo(noteMax('epic', cap) * 0.5 ** NOTE_SKEW, 6);
    expect(rollNote('epic', cap, dice(0, 0.999999999))).toBeLessThanOrEqual(noteMax('epic', cap));
    expect(rollNote('epic', cap, dice(0, 1))).toBeLessThanOrEqual(noteMax('epic', cap)); // (a die that says exactly 1 is still held to the maximum)
    expect(rollNote('epic', cap, dice(0, 0))).toBe(NOTE_MIN);
    expect(rollNote('epic', cap, dice(0, -3))).toBe(NOTE_MIN);
    expect(rollNote('epic', cap, dice(0, 1e-9))).toBe(NOTE_MIN);
  });

  it('cannot drop more than a boss is allowed, however lucky, and a boss tops out at the cap', () => {
    for (const cap of [10, 100, 1000, 12345.678]) {
      expect(noteMax('boss', cap)).toBe(cap);
      for (const t of TIERS) {
        let best = 0;
        for (let i = 0; i < 2000; i++) {
          const v = rollNote(t, cap, dice(0, i / 2000, 0, 0.999999, 0, Math.random()));
          if (v !== null) best = Math.max(best, v);
        }
        expect(best).toBeLessThanOrEqual(noteMax(t, cap));
        expect(best).toBeLessThanOrEqual(cap);
      }
    }
  });

  it('has most of its notes small, and the average well under the maximum', () => {
    let seed = 12345;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const cap = 100;
    const values: number[] = [];
    for (let i = 0; i < 20_000; i++) {
      const v = rollNote('rare', cap, rand);
      if (v !== null) values.push(v);
    }
    const max = noteMax('rare', cap);
    expect(values.length / 20_000).toBeCloseTo(NOTE_DROPS.rare.chance, 1);
    expect(values.filter((v) => v < max / 2).length / values.length).toBeGreaterThan(0.75); // (a half-chance roll of u^3 is an eighth: 79% sit under half)
    expect(values.reduce((s, v) => s + v, 0) / values.length).toBeLessThan(max * 0.35);
    expect(Math.max(...values)).toBeLessThanOrEqual(max);
  });

  it('drops nothing at all for a cap that is not a positive number', () => {
    for (const cap of [0, -5, NaN, Infinity, -Infinity]) {
      expect(rollNote('boss', cap, dice(0, 0.9))).toBeNull();
      expect(noteMax('boss', cap)).toBe(0);
    }
  });

  it('keeps a note to a millionth of a token', () => {
    for (let i = 0; i < 200; i++) {
      const v = rollNote('boss', 77.7777777, dice(0, Math.random()))!;
      expect(Math.abs(v * 1e6 - Math.round(v * 1e6))).toBeLessThan(1e-6);
    }
  });

  it('rolls a boss by its own tier, and a strong one of a dungeon a step higher', () => {
    expect(noteTier({ kind: 'zombie' })).toBe('uncommon');
    expect(noteTier({ kind: 'zombie', elite: true })).toBe('rare');
    expect(noteTier({ kind: 'enderman', elite: true })).toBe('epic');
    expect(noteTier({ kind: 'hollow_king', elite: true })).toBe('epic'); // (no tier above the top one)
    expect(noteTier({ kind: 'hollow_king', boss: true })).toBe('boss');
    expect(noteTier({ kind: 'pig' })).toBe('common');
  });

  it('writes a note as short text', () => {
    expect(formatNote(0.00001)).toBe('0.00001');
    expect(formatNote(1.5)).toBe('1.5');
    expect(formatNote(120)).toBe('120');
    expect(formatNote(100)).toBe('100');
    expect(formatNote(0)).toBe('0');
    expect(formatNote(0.123456)).toBe('0.123456');
    expect(formatNote(NaN)).toBe('0');
  });
});
