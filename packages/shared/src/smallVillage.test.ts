import { describe, expect, it } from 'vitest';
import { B } from './blocks';
import { SMALL_VILLAGE_CELLS, SMALL_VILLAGE_PALETTE } from './smallVillageCells';
import { placeSmallVillage, villageBlock } from './smallVillage';
import { BUILDINGS } from './paleHouse';

describe('Small Village', () => {
  it('turns every block of the plan into a game block', () => {
    for (let f = 0; f < 4; f++) {
      const right = [2, 3, 1, 0][f];
      const d = { E: right, W: right ^ 1, S: f ^ 1, N: f };
      for (const e of SMALL_VILLAGE_PALETTE) expect(villageBlock(e, d), e).toBeGreaterThanOrEqual(-1);
    }
  });
  it('is one of the /build buildings', () => {
    expect(BUILDINGS.small_village).toBeDefined();
  });
  it('sets down the blocks of the plan', () => {
    for (let f = 0; f < 4; f++) {
      const set = new Map<string, number>();
      const world = { getBlock: (x: number, y: number, z: number) => set.get(`${x},${y},${z}`) ?? (y <= 64 ? B.STONE : B.AIR), setBlock: (x: number, y: number, z: number, id: number) => void set.set(`${x},${y},${z}`, id) };
      const r = placeSmallVillage(world, 0, 64, 0, f);
      let placed = 0;
      for (const [k, id] of set) if (id !== B.AIR && Number(k.split(',')[1]) > 64) placed++;
      let above = 0;
      for (let i = 0; i < SMALL_VILLAGE_CELLS.length; i += 4) if (SMALL_VILLAGE_CELLS[i + 1] >= 0) above++;
      expect(placed).toBeGreaterThanOrEqual(above * 0.9);
      expect(Math.max(r.x1 - r.x0, r.z1 - r.z0)).toBeGreaterThan(60);
    }
  });
});
