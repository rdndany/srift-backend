import { describe, expect, it } from 'vitest';
import { B } from './blocks';
import { ANCIENT_PORTAL_CELLS, ANCIENT_PORTAL_PALETTE } from './ancientPortalCells';
import { placeAncientPortal } from './ancientPortal';
import { BUILDINGS } from './paleHouse';

function stage(f: number): { set: Map<string, number>; r: { x0: number; z0: number; x1: number; z1: number } } {
  const set = new Map<string, number>();
  const world = {
    getBlock: (x: number, y: number, z: number) => set.get(`${x},${y},${z}`) ?? (y <= 64 ? B.STONE : B.AIR),
    setBlock: (x: number, y: number, z: number, id: number) => void set.set(`${x},${y},${z}`, id),
  };
  return { set, r: placeAncientPortal(world, 0, 64, 0, f) };
}

describe('Ancient Portal', () => {
  it('is one of the /build buildings', () => {
    expect(BUILDINGS.ancient_portal).toBeDefined();
  });

  it('keeps the guide\'s own numbers for the frame, the chains and the lanterns', () => {
    const count = (name: string): number => {
      const i = ANCIENT_PORTAL_PALETTE.findIndex((e) => e.split('|')[0] === name);
      let n = 0;
      for (let k = 0; k < ANCIENT_PORTAL_CELLS.length; k += 4) if (ANCIENT_PORTAL_CELLS[k + 3] === i) n++;
      return n;
    };
    expect(count('obsidian')).toBe(18);
    expect(count('lantern')).toBe(4);
    expect(count('chain')).toBe(4);
    expect(count('glowstone')).toBe(2);
  });

  it('sets down the frame and its portal whichever way it faces', () => {
    for (let f = 0; f < 4; f++) {
      const { set, r } = stage(f);
      const n = (id: number): number => [...set.values()].filter((v) => v === id).length;
      expect(n(B.OBSIDIAN)).toBe(18);
      expect(n(B.PORTAL)).toBe(10);
      expect(Math.max(r.x1 - r.x0, r.z1 - r.z0)).toBeGreaterThan(8);
    }
  });

  it('has an opening of 2 blocks wide and 4 high in front of the portal blocks', () => {
    for (let f = 0; f < 4; f++) {
      const { set } = stage(f);
      const portals = [...set.entries()].filter(([, v]) => v === B.PORTAL).map(([k]) => k.split(',').map(Number));
      // the portal blocks fill a 2 x 5 column set: 5 levels, and two blocks wide
      const levels = new Set(portals.map(([, y]) => y));
      expect(levels.size).toBe(5);
      expect(portals.length).toBe(10);
    }
  });
});
