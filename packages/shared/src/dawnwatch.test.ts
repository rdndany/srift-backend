import { describe, expect, it } from 'vitest';
import { ADVENTURE_SEED, B, BLOCKS, CHUNK_SIZE, HUB_HALF, IS_SOLID, NPCS, SPAWN_X0, SPAWN_Z0, WORKSHOPS, WORKSHOP_BENCH, blockIndex, makeGenerator, type AdventureWorldGenerator } from './index';

const gen = makeGenerator(ADVENTURE_SEED, 'adventure') as AdventureWorldGenerator;
const chunks = new Map<string, Uint16Array>();
const blockAt = (x: number, y: number, z: number): number => {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const k = `${cx},${cz}`;
  let c = chunks.get(k);
  if (!c) chunks.set(k, (c = gen.generateChunk(cx, cz)));
  return c[blockIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)];
};
/** A block you cannot walk through: a gate in a fence is not one, since a hand opens it. */
const solid = (x: number, y: number, z: number): boolean => IS_SOLID[blockAt(x, y, z)] === 1 && BLOCKS[blockAt(x, y, z)].shape !== 'gate';

/** Every place a player can get to on foot from the Landing, over level ground, one step up or a short fall, within a box round the castle. */
function reachable(): Set<string> {
  const g = gen.hubY;
  const seen = new Set<string>();
  const queue: [number, number, number][] = [];
  const stand = (x: number, y: number, z: number): boolean => !solid(x, y, z) && !solid(x, y + 1, z) && solid(x, y - 1, z);
  const visit = (x: number, y: number, z: number): void => {
    const k = `${x},${y},${z}`;
    if (seen.has(k)) return;
    seen.add(k);
    queue.push([x, y, z]);
  };
  visit(SPAWN_X0 + 3, g + 1, SPAWN_Z0 + 3);
  const LIM = HUB_HALF + 8;
  for (let head = 0; head < queue.length; head++) {
    const [x, y, z] = queue[head];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const nz = z + dz;
      if (Math.abs(nx) > LIM || Math.abs(nz) > LIM) continue;
      for (const ny of [y, y + 1, y - 1, y - 2, y - 3]) {
        if (!stand(nx, ny, nz)) continue;
        if (ny === y + 1 && (solid(x, y + 2, z) || solid(nx, y + 1, nz))) continue;
        if (ny < y && (solid(nx, y, nz) || solid(nx, y + 1, nz))) continue;
        visit(nx, ny, nz);
        break;
      }
    }
  }
  return seen;
}

describe('Dawnwatch, the castle in the middle of the world', () => {
  const g = gen.hubY;

  it('has the Landing south of it, on the ground, in front of the path to its gate', () => {
    for (let z = SPAWN_Z0; z < SPAWN_Z0 + 12; z++) for (let x = SPAWN_X0; x < SPAWN_X0 + 12; x++) expect(solid(x, g, z), `${x},${z}`).toBe(true);
    for (let i = 0; i < 12; i++) {
      const p = gen.landingFor(i);
      expect(solid(Math.floor(p.x), g, Math.floor(p.z))).toBe(true);
      expect(solid(Math.floor(p.x), g + 1, Math.floor(p.z))).toBe(false);
    }
  });

  it('lets a player walk from the Landing to every quest giver of the castle, the workshop and the training yard', () => {
    const seen = reachable();
    for (const npc of NPCS) {
      if (npc.cellar || npc.dungeon || npc.place || npc.isle) continue;
      expect(seen.has(`${Math.floor(npc.x)},${g + 1},${Math.floor(npc.z)}`), `${npc.id} can be reached`).toBe(true);
    }
    const w = WORKSHOPS.dawnwatch;
    for (let i = 0; i < WORKSHOP_BENCH.length; i++) expect(seen.has(`${w.x0 + i},${g + 1},${w.zb + w.dir}`), `bench ${i} can be used`).toBe(true);
    for (const d of gen.dummyStations()) expect([...seen].some((k) => k.startsWith(`${Math.floor(d.x)},${g + 1},`) && Math.abs(Number(k.split(',')[2]) - d.z) <= 4), `dummy ${d.index} can be hit`).toBe(true);
  });

  it('is one castle: a keep with a spire, whose roof is far above the ground', () => {
    let top = 0;
    for (let y = g + 1; y < g + 60; y++) for (let z = -20; z <= 20; z += 2) for (let x = -18; x <= 18; x += 2) if (blockAt(x, y, z) !== B.AIR) top = Math.max(top, y - g);
    expect(top).toBeGreaterThan(30);
  });
});
