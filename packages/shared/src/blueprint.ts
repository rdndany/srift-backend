import { B, BLOCKS, IS_SOLID, idByName } from './blocks';

/**
 * A blueprint is a finished building saved as data, so it can be set down anywhere in the world without running its generator: a palette of
 * blocks (a block's name plus its state, so the saved file survives block ids being renumbered) and, for each of the four ways it can face,
 * the cells it is made of. Cells are `[dx, dy, dz, paletteIndex]` runs in one flat array, where `dx`/`dz` are measured from the spot you
 * place it at and `dy` from the ground layer (dy 0 is the grass the building stands on).
 *
 * The data files live in `blueprints/` and are written by `scripts/export-blueprints.ts` from the generator that draws the building;
 * a test keeps the two in step.
 */
export interface BlueprintVariant {
  /** The lot the building stands on, in world offsets from the placement spot (inclusive): it is levelled and cleared when placed. */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** `dx, dy, dz, palette` repeated. */
  cells: number[];
}

export interface BlueprintData {
  name: string;
  label: string;
  /** How far above the ground layer the lot is cleared. */
  height: number;
  /** The blocks used: `[name, state]`, where the id is `idByName(name) + state`. */
  palette: [string, number][];
  /** Indexed by facing (0 = +x, 1 = -x, 2 = +z, 3 = -z): the way you look when you place it; its front turns to you. */
  facings: [BlueprintVariant, BlueprintVariant, BlueprintVariant, BlueprintVariant];
}

/** Anything blocks can be read from and written to (a chunk world, a test world). */
export interface BlueprintWorld {
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: number): unknown;
}

const SOLID_SHAPES = new Set(['cube', 'slab', 'stair', 'fence', 'wall', 'chest', 'table', 'cauldron', 'brewing_stand', 'cake']);

/** Blocks that need something to stand or hang on, and so go in after the rest. */
export function goesLate(id: number): boolean {
  return IS_SOLID[id] !== 1 || !SOLID_SHAPES.has(BLOCKS[id].shape);
}

/** The id a palette entry stands for. */
export function paletteId([name, state]: [string, number]): number {
  return idByName(name) + state;
}

/**
 * Sets a saved building down: `facing` is the way you look (0 = +x, 1 = -x, 2 = +z, 3 = -z) and `groundY` the layer of the ground at (x, z).
 * The ground under its lot is levelled first (filled down to something solid, at most six deep) and the air above it cleared.
 * Returns the lot it took.
 */
export function placeBlueprint(world: BlueprintWorld, data: BlueprintData, x: number, groundY: number, z: number, facing: number): { x0: number; z0: number; x1: number; z1: number } {
  const v = data.facings[facing & 3];
  const ids = data.palette.map(paletteId);
  for (let wz = z + v.z0; wz <= z + v.z1; wz++) {
    for (let wx = x + v.x0; wx <= x + v.x1; wx++) {
      for (let y = groundY + data.height; y > groundY; y--) if (world.getBlock(wx, y, wz) !== B.AIR) world.setBlock(wx, y, wz, B.AIR);
      for (let y = groundY - 1; y >= groundY - 6; y--) {
        if (IS_SOLID[world.getBlock(wx, y, wz)] === 1) break;
        world.setBlock(wx, y, wz, y === groundY - 1 ? B.DIRT : B.STONE);
      }
    }
  }
  const c = v.cells;
  for (const late of [false, true]) {
    for (let i = 0; i < c.length; i += 4) {
      const id = ids[c[i + 3]];
      if (goesLate(id) === late) world.setBlock(x + c[i], groundY + c[i + 1], z + c[i + 2], id);
    }
  }
  return { x0: x + v.x0, z0: z + v.z0, x1: x + v.x1, z1: z + v.z1 };
}

/**
 * Records what a building's generator makes, in the data form above. The generator is run on flat ground (stone up to y 64, air over it)
 * once for each facing, and every block that differs from that ground is kept.
 */
export function captureBlueprint(
  name: string,
  label: string,
  height: number,
  place: (world: BlueprintWorld, x: number, groundY: number, z: number, facing: number) => { x0: number; z0: number; x1: number; z1: number },
): BlueprintData {
  const GROUND = 64;
  const palette: [string, number][] = [];
  const index = new Map<number, number>();
  const entryOf = (id: number): number => {
    let i = index.get(id);
    if (i === undefined) {
      const nm = BLOCKS[id].name;
      const state = id - idByName(nm);
      if (idByName(nm) + state !== id) throw new Error(`blueprint ${name}: cannot name block ${id}`);
      i = palette.length;
      palette.push([nm, state]);
      index.set(id, i);
    }
    return i;
  };
  const facings = [0, 1, 2, 3].map((facing) => {
    const set = new Map<string, number>();
    const background = (y: number): number => (y <= GROUND ? B.STONE : B.AIR);
    const world: BlueprintWorld = {
      getBlock: (x, y, z) => set.get(`${x},${y},${z}`) ?? background(y),
      setBlock: (x, y, z, id) => void set.set(`${x},${y},${z}`, id),
    };
    const lot = place(world, 0, GROUND, 0, facing);
    const cells: number[] = [];
    const keys = [...set.keys()].sort((a, b) => {
      const [ax, ay, az] = a.split(',').map(Number);
      const [bx, by, bz] = b.split(',').map(Number);
      return ay - by || az - bz || ax - bx;
    });
    for (const k of keys) {
      const [wx, wy, wz] = k.split(',').map(Number);
      const id = set.get(k)!;
      if (id === background(wy)) continue;
      cells.push(wx, wy - GROUND, wz, entryOf(id));
    }
    return { x0: lot.x0, x1: lot.x1, z0: lot.z0, z1: lot.z1, cells };
  }) as BlueprintData['facings'];
  return { name, label, height, palette, facings };
}
