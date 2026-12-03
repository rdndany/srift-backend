import { describe, expect, it } from 'vitest';
import { B } from './blocks';
import { SURVIVAL_CASTLE_2_PALETTE, SURVIVAL_CASTLE_2_CELLS } from './survivalCastle2Cells';
import { castleBlock, placeSurvivalCastle2 } from './survivalCastle2';

describe('Survival Castle 2', () => {
  it('turns every block of the plan into a game block', () => {
    for (let f = 0; f < 4; f++) {
      const right = [2, 3, 1, 0][f];
      const d = { E: right, W: right ^ 1, S: f ^ 1, N: f };
      for (const e of SURVIVAL_CASTLE_2_PALETTE) expect(castleBlock(e, d), e).toBeGreaterThanOrEqual(0);
    }
  });
  it('sets down every block of the plan', () => {
    const set = new Map<string, number>();
    const world = { getBlock: (x: number, y: number, z: number) => set.get(`${x},${y},${z}`) ?? (y <= 64 ? B.STONE : B.AIR), setBlock: (x: number, y: number, z: number, id: number) => void set.set(`${x},${y},${z}`, id) };
    placeSurvivalCastle2(world, 0, 64, 0, 3);
    let placed = 0;
    for (const [k, id] of set) if (id !== B.AIR && Number(k.split(',')[1]) > 64) placed++;
    expect(placed).toBeGreaterThanOrEqual((SURVIVAL_CASTLE_2_CELLS.length / 4) * 0.9);
  });
});
