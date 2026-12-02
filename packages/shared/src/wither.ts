import { B, SOUL_SAND, WIGHT_SKULL } from './blocks';
import type { BlockReader } from './physics';

/**
 * The Wither's call: four blocks of soul sand in a T (three in a row, one under the middle) with a wight skull on each of the three in the row.
 * It can stand along x or along z. The two cells under the ends of the row must be empty (it is a T, not a wall).
 */
export interface WitherBuild {
  /** The seven blocks of the build: the three skulls, the three sand of the row and the sand of the stem. */
  cells: readonly (readonly [number, number, number])[];
  /** Where the Wither rises: the foot of the stem. */
  x: number;
  y: number;
  z: number;
}

/** Does the build stand with `(cx, y, cz)` as the middle skull, along the axis `(ax, az)`? */
function buildAt(world: BlockReader, cx: number, y: number, cz: number, ax: number, az: number): WitherBuild | null {
  const cells: [number, number, number][] = [];
  for (let k = -1; k <= 1; k++) {
    const x = cx + k * ax;
    const z = cz + k * az;
    if (world.getBlock(x, y, z) !== WIGHT_SKULL || world.getBlock(x, y - 1, z) !== SOUL_SAND) return null;
    cells.push([x, y, z], [x, y - 1, z]);
  }
  if (world.getBlock(cx, y - 2, cz) !== SOUL_SAND) return null;
  if (world.getBlock(cx + ax, y - 2, cz + az) !== B.AIR || world.getBlock(cx - ax, y - 2, cz - az) !== B.AIR) return null;
  cells.push([cx, y - 2, cz]);
  return { cells, x: cx, y: y - 2, z: cz };
}

/** The build the skull at `(x, y, z)` is part of, or null. */
export function findWitherBuild(world: BlockReader, x: number, y: number, z: number): WitherBuild | null {
  if (world.getBlock(x, y, z) !== WIGHT_SKULL) return null;
  for (const [ax, az] of [[1, 0], [0, 1]] as const) {
    for (let d = -1; d <= 1; d++) {
      const found = buildAt(world, x - d * ax, y, z - d * az, ax, az);
      if (found) return found;
    }
  }
  return null;
}

/**
 * The build that a block just set down at `(x, y, z)` may have finished: a skull is looked at where it is, a block of soul sand through the
 * skulls that stand within reach of it (the skulls are often the last, but not always).
 */
export function findWitherBuildNear(world: BlockReader, x: number, y: number, z: number): WitherBuild | null {
  const here = world.getBlock(x, y, z);
  if (here === WIGHT_SKULL) return findWitherBuild(world, x, y, z);
  if (here !== SOUL_SAND) return null;
  for (let dy = 1; dy <= 2; dy++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const found = findWitherBuild(world, x + dx, y + dy, z + dz);
        if (found && found.cells.some((c) => c[0] === x && c[1] === y && c[2] === z)) return found;
      }
    }
  }
  return null;
}
