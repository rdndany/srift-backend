import { describe, expect, it } from 'vitest';
import { B, BLOCKS } from '@solrift/shared';
import { oreVoiceOf } from './oreSounds';

describe('oreVoiceOf', () => {
  it('gives each ore its own voice', () => {
    const voices = [B.COAL_ORE, B.IRON_ORE, B.GOLD_ORE, B.DIAMOND_ORE, B.EMERALD_ORE, B.LAPIS_ORE, B.REDSTONE_ORE].map((id) => oreVoiceOf(BLOCKS[id].name));
    expect(voices).toEqual(['coal', 'iron', 'gold', 'diamond', 'emerald', 'lapis', 'redstone']);
    expect(new Set(voices).size).toBe(voices.length);
  });

  it('knows the gems and obsidian, and leaves plain blocks alone', () => {
    expect(oreVoiceOf(BLOCKS[B.AMETHYST_BLOCK].name)).toBe('amethyst');
    expect(oreVoiceOf(BLOCKS[B.OBSIDIAN].name)).toBe('obsidian');
    expect(oreVoiceOf(BLOCKS[B.STONE].name)).toBeNull();
    expect(oreVoiceOf(BLOCKS[B.DIRT].name)).toBeNull();
    expect(oreVoiceOf('golden_grass')).toBeNull();
    expect(oreVoiceOf(undefined)).toBeNull();
  });
});
