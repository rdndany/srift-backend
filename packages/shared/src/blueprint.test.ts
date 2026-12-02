import { describe, expect, it } from 'vitest';
import { B } from './blocks';
import { captureBlueprint, paletteId, placeBlueprint, type BlueprintWorld } from './blueprint';
import { BLUEPRINTS } from './blueprints';
import { BUILDINGS } from './paleHouse';
import { SIMPLE_PALE_HOUSE, placeSimplePaleOakHouse } from './simplePaleHouse';

/** Hilly ground: the surface steps with x, solid below it. */
function hills(): BlueprintWorld & { cells: Map<string, number> } {
  const cells = new Map<string, number>();
  const surface = (x: number): number => 60 + (((x % 5) + 5) % 5 > 2 ? 1 : 0);
  const base = (y: number, x: number): number => (y > surface(x) ? B.AIR : y === surface(x) ? B.GRASS : B.STONE);
  return {
    cells,
    getBlock: (x, y, z) => cells.get(`${x},${y},${z}`) ?? base(y, x),
    setBlock: (x, y, z, id) => void cells.set(`${x},${y},${z}`, id),
  };
}

describe('blueprints', () => {
  it('are in step with the generators that draw them', () => {
    const fresh = captureBlueprint('simple_pale_oak_house', BLUEPRINTS.simple_pale_oak_house.label, SIMPLE_PALE_HOUSE.height, placeSimplePaleOakHouse);
    // If this fails the generator changed: run `npx tsx scripts/export-blueprints.ts` to save the new version.
    expect(JSON.stringify(fresh)).toBe(JSON.stringify(BLUEPRINTS.simple_pale_oak_house));
  });

  it('name real blocks, and the same block in a palette only once', () => {
    for (const bp of Object.values(BLUEPRINTS)) {
      const ids = bp.palette.map(paletteId);
      expect(new Set(ids).size).toBe(ids.length);
      for (const v of bp.facings) for (let i = 3; i < v.cells.length; i += 4) expect(v.cells[i]).toBeLessThan(ids.length);
    }
  });

  for (const facing of [0, 1, 2, 3]) {
    it(`place the same blocks as the generator, facing ${facing}, on uneven ground`, () => {
      const a = hills();
      const b = hills();
      const lotA = placeSimplePaleOakHouse(a, 40, 61, -30, facing);
      const lotB = placeBlueprint(b, BLUEPRINTS.simple_pale_oak_house, 40, 61, -30, facing);
      expect(lotB).toEqual(lotA);
      // Every block inside the lot (and the air over it) comes out the same.
      for (let z = lotA.z0 - 1; z <= lotA.z1 + 1; z++)
        for (let x = lotA.x0 - 1; x <= lotA.x1 + 1; x++)
          for (let y = 54; y <= 61 + SIMPLE_PALE_HOUSE.height + 1; y++) expect(b.getBlock(x, y, z)).toBe(a.getBlock(x, y, z));
    });
  }

  it('are what /build puts down', () => {
    const a = hills();
    const b = hills();
    BUILDINGS.simple_pale_oak_house.place(a, 0, 61, 0, 2);
    placeBlueprint(b, BLUEPRINTS.simple_pale_oak_house, 0, 61, 0, 2);
    expect([...a.cells.entries()].sort().join('|')).toBe([...b.cells.entries()].sort().join('|'));
  });
});
