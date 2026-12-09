import { describe, expect, it } from 'vitest';
import { B } from './blocks';
import { CHUNK_SIZE, WORLD_HEIGHT, blockIndex } from './chunk';
import { HeadlessWorld } from './headlessWorld';
import { WorldGenerator } from './worldgen';

/** The long way: every edited chunk against its generated terrain, with nothing kept. */
function fresh(world: HeadlessWorld, gen: WorldGenerator): string {
  const out: number[] = [];
  for (const c of world.editedChunks()) {
    const base = gen.generateChunk(c.cx, c.cz);
    for (let i = 0; i < c.data.length; i++) if (c.data[i] !== base[i]) out.push(c.cx * CHUNK_SIZE + (i & 15), i >> 8, c.cz * CHUNK_SIZE + ((i >> 4) & 15), c.data[i]);
  }
  return out.join(',');
}

describe('what a world differs by from its terrain', () => {
  const gen = new WorldGenerator(1337);

  it('is the same with what is kept as without it, and follows every change', () => {
    const world = new HeadlessWorld(gen);
    expect(world.diffAgainstTerrain()).toEqual([]);
    world.setBlock(3, 90, 3, B.BEDROCK);
    world.setBlock(40, 90, -20, B.BEDROCK);
    const first = world.diffAgainstTerrain();
    expect(first.join(',')).toBe(fresh(world, gen));
    expect(world.diffAgainstTerrain()).toEqual(first);

    // A block put in a chunk that is already kept, a second one in another, and one taken away again.
    world.setBlock(5, 91, 3, B.BEDROCK);
    expect(world.diffAgainstTerrain().join(',')).toBe(fresh(world, gen));
    expect(world.diffAgainstTerrain().length).toBeGreaterThan(first.length);
    const before = world.getBlock(3, 90, 3);
    world.setBlock(3, 90, 3, gen.generateChunk(0, 0)[blockIndex(3, 90, 3)]);
    expect(before).toBe(B.BEDROCK);
    expect(world.diffAgainstTerrain().join(',')).toBe(fresh(world, gen));
  });

  it('is the same after a saved world is loaded', () => {
    const a = new HeadlessWorld(gen);
    a.setBlock(1, 70, 1, B.BEDROCK);
    a.setBlock(100, 70, 100, B.BEDROCK);
    const b = new HeadlessWorld(gen);
    b.diffAgainstTerrain();
    b.loadEdited(a.editedChunks());
    expect(b.diffAgainstTerrain()).toEqual(a.diffAgainstTerrain());
    expect(b.getBlock(1, 70, 1)).toBe(B.BEDROCK);
  });

  it('does not make the terrain again for a join once it has been worked out', () => {
    const world = new HeadlessWorld(gen);
    for (let cx = 0; cx < 12; cx++) for (let cz = 0; cz < 12; cz++) world.setBlock(cx * 16 + 2, WORLD_HEIGHT - 5, cz * 16 + 2, B.BEDROCK);
    world.diffAgainstTerrain();
    let made = 0;
    const original = gen.generateChunk.bind(gen);
    gen.generateChunk = (cx: number, cz: number) => (made++, original(cx, cz));
    try {
      for (let i = 0; i < 5; i++) world.diffAgainstTerrain();
      expect(made).toBe(0);
      world.setBlock(2, WORLD_HEIGHT - 6, 2, B.BEDROCK);
      world.diffAgainstTerrain();
      expect(made).toBe(1);
    } finally {
      gen.generateChunk = original;
    }
  });
});
