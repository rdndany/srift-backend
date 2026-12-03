import { B } from './blocks';
import type { HouseWorld } from './paleHouse';

/**
 * A scratch world for setting a made place (a castle, a village, a town, a portal) into the Adventure world: it answers `getBlock` as the
 * levelled plot is (rock up to the ground, air above it) and keeps every block the place writes, so that the generator can lay them
 * over the chunks it makes. (The plot's ground is levelled by the generator itself; the place only writes what it puts on it.)
 */
export class StampWorld implements HouseWorld {
  private readonly cells = new Map<number, number>();

  /** `ground`: the height of the grass layer (the block under your feet). */
  constructor(readonly ground: number) {}

  private static key(x: number, y: number, z: number): number {
    return ((x + 8192) * 16384 + (z + 8192)) * 512 + y;
  }

  getBlock(x: number, y: number, z: number): number {
    return this.cells.get(StampWorld.key(x, y, z)) ?? (y <= this.ground ? B.STONE : B.AIR);
  }

  setBlock(x: number, y: number, z: number, id: number): void {
    this.cells.set(StampWorld.key(x, y, z), id);
  }

  /** Every block written, once each (the last write wins), as [x, y, z, id]. */
  each(visit: (x: number, y: number, z: number, id: number) => void): void {
    for (const [k, id] of this.cells) {
      const y = k % 512;
      const r = (k - y) / 512;
      const z = (r % 16384) - 8192;
      const x = (r - (r % 16384)) / 16384 - 8192;
      visit(x, y, z, id);
    }
  }
}
