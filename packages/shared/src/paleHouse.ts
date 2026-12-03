import { B, BARREL, BED_DIRS, BLAST_FURNACE, BLOCKS, BREWING_STAND, CAULDRON, GROVE, IS_SOLID, bedId, campfireId, chestId, doorId, gateId, idByName, lanternId, trapdoorId } from './blocks';
import { Lot } from './villageBuilders';
import { placeBlueprint } from './blueprint';
import { placePaleTown } from './paleTown';
import { placeSurvivalCastle2 } from './survivalCastle2';
import { placeSmallVillage } from './smallVillage';
import { placeAncientPortal } from './ancientPortal';
import { OAK_HAVEN_BLUEPRINT, PALE_OAK_STARTER_HOUSE_BLUEPRINT, SIMPLE_PALE_OAK_HOUSE_BLUEPRINT } from './blueprints';

/**
 * The pale oak cottage: a small house of pale oak with a deepslate tile roof, a stone brick chimney over a hearth, a covered porch,
 * a workshop corner (crafting table, furnaces, barrel, cauldron, brewing stand), two beds and chests, two raised beds of wheat and
 * carrots beside it and a fenced pen behind them. It is drawn from the plain description of such a house (its size, its woods and what is
 * in it), not copied from anybody's plan.
 *
 * It is built in lot coordinates like the village houses: `i` runs across the front (0..18), `j` away from the front (0..21) and `dy` is the
 * height above the ground block (dy 0 is the ground's own layer: the floor is flush with the grass).
 */
export const PALE_HOUSE = { width: 19, depth: 22, height: 17 } as const;

/** The blocks it is made of, looked up once. */
function names() {
  const P = GROVE.paleOak;
  return {
    P,
    stripped: P.strippedLog,
    strippedWood: P.strippedWood,
    stoneBricks: B.STONE_BRICKS,
    andesite: B.ANDESITE,
    polished: idByName('polished_andesite'),
    tiles: idByName('deepslate_tiles'),
    tileSlab: idByName('deepslate_tiles_slab'),
    tileStair: idByName('deepslate_tiles_stairs'),
    brickSlab: idByName('stone_brick_slab'),
    brickStair: idByName('stone_brick_stairs'),
    pot: idByName('potted_fern'),
    fern: idByName('fern'),
    lavender: idByName('lavender'),
    coarse: idByName('coarse_dirt'),
  };
}

/** A repeatable number in 0..1 for a pair of cells (the same cottage every time). */
const hash = (a: number, b: number): number => {
  let h = Math.imul((a * 73856093) ^ (b * 19349663), 0x2545f491);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

export function paleOakHouse(lot: Lot): void {
  const n = names();
  const { P } = n;
  const set = (i: number, dy: number, j: number, id: number): void => lot.set(i, dy, j, id);
  const fill = (i0: number, i1: number, dy0: number, dy1: number, j0: number, j1: number, id: number): void => {
    for (let j = j0; j <= j1; j++) for (let dy = dy0; dy <= dy1; dy++) for (let i = i0; i <= i1; i++) set(i, dy, j, id);
  };
  // The directions of the lot's own axes (indices into BED_DIRS): towards +i, -i, +j (away from the front) and -j (towards it).
  const I_UP = lot.iDir;
  const I_DOWN = lot.iDir ^ 1;
  const J_UP = lot.jDir;
  const J_DOWN = lot.jDir ^ 1;
  /** Stairs whose high side faces `dir`. */
  const stairs = (base: number, dir: number): number => base + (dir & 3);
  const slab = (base: number): number => base;
  const trap = (open: boolean, towardWall: number): number => trapdoorId(false, open, towardWall, P.kind);

  const BODY = { i0: 2, i1: 10, j0: 6, j1: 19 };
  const MID = 6;

  // ---- the floor, and a plinth of stone brick round the foot of the walls -----------------------------------
  fill(BODY.i0, BODY.i1, 0, 0, BODY.j0, BODY.j1, P.planks);
  fill(MID, MID, 0, 0, BODY.j0 + 1, BODY.j1 - 1, n.strippedWood); // a runner down the middle
  for (let j = BODY.j0; j <= BODY.j1; j++) {
    for (let i = BODY.i0; i <= BODY.i1; i++) {
      if (i === BODY.i0 || i === BODY.i1 || j === BODY.j0 || j === BODY.j1) fill(i, i, 0, 1, j, j, n.stoneBricks);
    }
  }

  // ---- the walls: pale oak, posts of log, a course of stripped log under the roof, panes of glass ------------
  const corner = (i: number, j: number): boolean => (i === BODY.i0 || i === BODY.i1) && (j === BODY.j0 || j === BODY.j1);
  const isPost = (i: number, j: number): boolean => {
    if (corner(i, j)) return true;
    if (i === BODY.i0 || i === BODY.i1) return j === 10 || j === 14;
    if (j === BODY.j0) return i === 5 || i === 7;
    return j === BODY.j1 && (i === 4 || i === 8);
  };
  const windowAt = (i: number, j: number): boolean => {
    if (i === BODY.i0 || i === BODY.i1) return j === 8 || j === 12 || j === 16;
    return (j === BODY.j0 || j === BODY.j1) && (i === 3 || i === 9);
  };
  for (let j = BODY.j0; j <= BODY.j1; j++) {
    for (let i = BODY.i0; i <= BODY.i1; i++) {
      if (i !== BODY.i0 && i !== BODY.i1 && j !== BODY.j0 && j !== BODY.j1) continue;
      for (let dy = 2; dy <= 4; dy++) set(i, dy, j, isPost(i, j) ? P.log : P.planks);
      set(i, 5, j, corner(i, j) ? P.log : n.stripped);
      if (windowAt(i, j)) {
        set(i, 3, j, B.PANE);
        set(i, 4, j, B.PANE);
        // Open shutters either side of it, flat against the outside of the wall (the front's are under the porch roof, so it has none).
        for (const s of [-1, 1]) {
          for (const dy of [3, 4]) {
            if (i === BODY.i0) set(i - 1, dy, j + s, trap(true, I_UP));
            else if (i === BODY.i1) set(i + 1, dy, j + s, trap(true, I_DOWN));
            else if (j === BODY.j1) set(i + s, dy, j + 1, trap(true, J_DOWN));
          }
        }
      }
    }
  }
  // The front door, with a lintel over it.
  set(MID, 1, BODY.j0, doorId(false, false, J_DOWN, P.kind));
  set(MID, 2, BODY.j0, doorId(true, false, J_DOWN, P.kind));
  set(MID, 3, BODY.j0, n.stripped);

  // ---- the roof: deepslate tiles in a gable along the length of the house ------------------------------------
  /**
   * Layer k has stairs at i0+k and i1-k, one block higher each time, their high sides facing the ridge, tiles filling under them, and the
   * ridge a row of slabs. The gable ends are walled up to the roof in pale oak.
   */
  const gable = (i0: number, i1: number, j0: number, j1: number, dy0: number): void => {
    for (let k = 0; i0 + k <= i1 - k; k++) {
      const a = i0 + k;
      const b = i1 - k;
      const dy = dy0 + k;
      for (let j = j0; j <= j1; j++) {
        if (a === b) {
          set(a, dy, j, slab(n.tileSlab));
          set(a, dy - 1, j, n.tiles);
          continue;
        }
        set(a, dy, j, stairs(n.tileStair, I_UP));
        set(b, dy, j, stairs(n.tileStair, I_DOWN));
        if (k > 0) {
          set(a, dy - 1, j, n.tiles);
          set(b, dy - 1, j, n.tiles);
        }
      }
      for (const jEnd of [j0, j1]) for (let i = a + 1; i <= b - 1; i++) set(i, dy, jEnd, P.planks);
    }
  };
  gable(BODY.i0 - 1, BODY.i1 + 1, BODY.j0, BODY.j1, 6);
  // A small window high in the front gable (the ridge is at dy 11).
  set(MID, 9, BODY.j0, B.PANE);
  set(MID, 10, BODY.j0, B.PANE);

  // ---- the porch: boards, two posts, rails, benches, a gable of its own ------------------------------------------
  const PORCH = { i0: 3, i1: 9, j0: 3, j1: 5 };
  fill(PORCH.i0, PORCH.i1, 0, 0, PORCH.j0, PORCH.j1, P.planks);
  for (const i of [PORCH.i0, PORCH.i1]) fill(i, i, 1, 3, PORCH.j0, PORCH.j0, P.log);
  for (let i = PORCH.i0 + 1; i <= PORCH.i1 - 1; i++) if (i < MID - 1 || i > MID + 1) set(i, 1, PORCH.j0, P.fence); // open at the steps
  set(4, 1, PORCH.j1, stairs(P.stair, J_UP));
  set(8, 1, PORCH.j1, stairs(P.stair, J_UP));
  set(PORCH.i0, 1, PORCH.j1, n.pot);
  set(PORCH.i1, 1, PORCH.j1, n.pot);
  gable(PORCH.i0 - 1, PORCH.i1 + 1, PORCH.j0, PORCH.j1, 4);
  // (the porch's gable has an open back: the house's own wall closes it, so only its front is walled, which `gable` did for both ends)
  // Lanterns on chains from the vault over the porch.
  for (const i of [4, 8]) {
    set(i, 4, 4, B.CHAIN);
    set(i, 3, 4, lanternId(false, true));
  }

  // ---- the hearth and the chimney, on the back wall ----------------------------------------------------------
  const HI0 = 5;
  const HI1 = 7;
  const HJ = BODY.j1;
  fill(HI0, HI1, 0, 14, HJ, HJ + 1, n.stoneBricks);
  fill(MID, MID, 1, 14, HJ, HJ + 1, B.AIR); // the flue: hollow, open to the sky
  for (let i = HI0; i <= HI1; i++) for (const j of [HJ, HJ + 1]) if (i !== MID) set(i, 15, j, slab(n.brickSlab)); // a cap of slabs round it
  // In the room: a brick floor, a mouth with a lintel, a fire.
  fill(HI0, HI1, 0, 0, HJ - 2, HJ - 1, n.stoneBricks);
  for (const i of [HI0, HI1]) {
    set(i, 1, HJ - 1, n.stoneBricks);
    set(i, 2, HJ - 1, stairs(n.brickStair, J_DOWN));
  }
  fill(HI0, HI1, 3, 5, HJ - 1, HJ - 1, n.stoneBricks);
  set(MID, 1, HJ - 1, campfireId(J_DOWN, true));
  set(MID, 2, HJ - 1, B.AIR);

  // ---- inside -------------------------------------------------------------------------------------------------
  const west = BODY.i0 + 1;
  const east = BODY.i1 - 1;
  // The workshop along the west wall.
  set(west, 1, 7, B.CRAFTING_TABLE);
  set(west, 1, 8, B.FURNACE);
  set(west, 1, 9, BLAST_FURNACE);
  set(west, 1, 10, BARREL);
  set(west, 1, 11, CAULDRON);
  set(west, 2, 7, lanternId(false, false));
  set(west, 2, 8, lanternId(false, false));
  set(west, 2, 10, BREWING_STAND);
  // Shelves and chests along the east wall.
  fill(east, east, 1, 2, 7, 9, B.BOOKSHELF);
  set(east, 1, 11, chestId(I_DOWN, 0));
  set(east, 1, 12, chestId(I_DOWN, 0));
  set(east, 2, 11, lanternId(false, false));
  // A table with three chairs (a chair is a stair whose back is away from the table).
  set(7, 1, 9, P.fence);
  set(7, 2, 9, trap(false, 0));
  set(8, 1, 9, stairs(P.stair, I_UP));
  set(7, 1, 10, stairs(P.stair, J_UP));
  set(7, 1, 8, stairs(P.stair, J_DOWN));
  // The sleeping end: two beds, a night stand with a lamp beside each, a chest at each foot, shelves in the corners.
  for (const [i, color] of [[west, 0], [east, 11]] as const) {
    set(i, 1, 14, bedId(false, J_UP, color));
    set(i, 1, 15, bedId(true, J_UP));
    set(i, 1, 13, BARREL);
    set(i, 2, 13, lanternId(false, false));
    set(i, 1, 16, chestId(i === west ? I_UP : I_DOWN, 0));
  }
  fill(west, west + 1, 1, 2, 18, 18, B.BOOKSHELF);
  fill(east - 1, east, 1, 2, 18, 18, B.BOOKSHELF);
  // Lanterns on chains from the vault.
  for (const j of [10, 15]) {
    fill(MID, MID, 7, 9, j, j, B.CHAIN);
    set(MID, 6, j, lanternId(false, true));
  }

  // ---- the yard: a path, two lamp posts, flowers, ferns --------------------------------------------------------
  for (let j = 0; j <= 2; j++) {
    set(MID, 0, j, n.polished);
    set(MID - 1, 0, j, n.andesite);
    set(MID + 1, 0, j, n.andesite);
  }
  for (const i of [MID - 2, MID + 2]) {
    fill(i, i, 1, 2, 0, 0, P.fence);
    set(i, 3, 0, lanternId(false, false));
  }
  const flowers = [B.ROSE, B.DANDELION, B.CORNFLOWER, B.ALLIUM, n.lavender];
  for (let j = 1; j <= 5; j++) {
    for (const i of [0, 1, 11, 12]) if (hash(i, j) < 0.55) set(i, 1, j, flowers[Math.floor(hash(i + 7, j + 3) * flowers.length)]);
  }
  for (let j = BODY.j0 + 1; j <= BODY.j1 - 1; j += 2) set(1, 1, j, n.fern);

  // ---- two raised beds of wheat and carrots to the east, each with a spring in the middle -----------------------
  const raisedBed = (i0: number, j0: number, crop: readonly number[]): void => {
    for (let j = j0; j <= j0 + 2; j++) {
      for (let i = i0; i <= i0 + 2; i++) {
        const middle = i === i0 + 1 && j === j0 + 1;
        set(i, 0, j, middle ? B.WATER : B.FARMLAND);
        if (!middle) set(i, 1, j, crop[Math.floor(hash(i, j) * crop.length)]);
      }
    }
    // The frame: planks with a half block on top, a log at each corner.
    for (let k = -1; k <= 3; k++) {
      for (const [i, j] of [[i0 - 1, j0 + k], [i0 + 3, j0 + k], [i0 + k, j0 - 1], [i0 + k, j0 + 3]] as const) {
        const isCorner = (i === i0 - 1 || i === i0 + 3) && (j === j0 - 1 || j === j0 + 3);
        set(i, 0, j, P.planks);
        set(i, 1, j, isCorner ? P.log : slab(P.slab));
      }
    }
  };
  raisedBed(14, 2, [B.WHEAT_2, B.WHEAT_3, B.WHEAT_3, B.WHEAT_3]);
  raisedBed(14, 7, [B.CARROT_2, B.CARROT_3, B.CARROT_3, B.CARROT_3]);

  // ---- the pen, behind them ------------------------------------------------------------------------------------
  const PEN = { i0: 13, i1: 18, j0: 12, j1: 20 };
  for (let j = PEN.j0; j <= PEN.j1; j++) {
    for (let i = PEN.i0; i <= PEN.i1; i++) {
      const edgeI = i === PEN.i0 || i === PEN.i1;
      const edgeJ = j === PEN.j0 || j === PEN.j1;
      if (!edgeI && !edgeJ) continue;
      if (edgeI && edgeJ) {
        fill(i, i, 1, 2, j, j, n.stripped);
        set(i, 3, j, lanternId(false, false));
      } else if (j === PEN.j0 && i === 15) set(i, 1, j, gateId(false, lot.iDir < 2 ? 2 : 0, P.kind));
      else set(i, 1, j, P.fence);
    }
  }
  // A water trough and a feed barrel inside it, and a path of coarse dirt from the house to the gate.
  set(16, 0, 19, B.WATER);
  set(17, 1, 19, BARREL);
  for (let i = 11; i <= 15; i++) set(i, 0, 11, n.coarse);
}

/** What the cottage needs of a world to be set down in it. */
export interface HouseWorld {
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: number): unknown;
}

/** Blocks that need something to stand or hang on (and so go in after the rest). */
const SOLID_SHAPES = new Set(['cube', 'slab', 'stair', 'fence', 'wall', 'chest', 'table', 'cauldron', 'brewing_stand', 'cake']);
function goesLate(id: number): boolean {
  return IS_SOLID[id] !== 1 || !SOLID_SHAPES.has(BLOCKS[id].shape);
}

/**
 * Sets the cottage down with its front towards you: `facing` is the way you look (indices into BED_DIRS: 0 = +x, 1 = -x, 2 = +z, 3 = -z), and
 * the middle of its front lies two blocks ahead of (x, z), on the ground layer `groundY`. The ground under it is made level first (filled
 * down to something solid, at most six deep) and the air over it cleared. Returns the bounds it covers.
 */
export function placePaleOakHouse(world: HouseWorld, x: number, groundY: number, z: number, facing: number): { x0: number; z0: number; x1: number; z1: number } {
  const jDir = facing & 3;
  const iDir = [3, 2, 0, 1][jDir];
  const [ix, iz] = BED_DIRS[iDir];
  const [jx, jz] = BED_DIRS[jDir];
  const toWorld = (i: number, j: number): [number, number] => [x + (i - 9) * ix + (j + 2) * jx, z + (i - 9) * iz + (j + 2) * jz];
  // The last thing said about a cell is the one that stays.
  const cells = new Map<string, { x: number; y: number; z: number; id: number }>();
  const lot = new Lot(PALE_HOUSE.width, PALE_HOUSE.depth, iDir, jDir, toWorld, (wx, dy, wz, id) => {
    cells.set(`${wx},${dy},${wz}`, { x: wx, y: groundY + dy, z: wz, id });
  });
  paleOakHouse(lot);

  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let j = 0; j < PALE_HOUSE.depth; j++) {
    for (let i = 0; i < PALE_HOUSE.width; i++) {
      const [wx, wz] = toWorld(i, j);
      x0 = Math.min(x0, wx);
      x1 = Math.max(x1, wx);
      z0 = Math.min(z0, wz);
      z1 = Math.max(z1, wz);
      for (let y = groundY + PALE_HOUSE.height; y > groundY; y--) if (world.getBlock(wx, y, wz) !== B.AIR) world.setBlock(wx, y, wz, B.AIR);
      for (let y = groundY - 1; y >= groundY - 6; y--) {
        const below = world.getBlock(wx, y, wz);
        if (IS_SOLID[below] === 1) break;
        world.setBlock(wx, y, wz, y === groundY - 1 ? B.DIRT : B.STONE);
      }
      world.setBlock(wx, groundY, wz, B.GRASS);
    }
  }
  const all = [...cells.values()];
  for (const w of all) if (!goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  for (const w of all) if (goesLate(w.id)) world.setBlock(w.x, w.y, w.z, w.id);
  return { x0, z0, x1, z1 };
}

/** The way a yaw looks, as an index into BED_DIRS (0 = +x, 1 = -x, 2 = +z, 3 = -z). */
export function facingOfYaw(yaw: number): number {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  return Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? 0 : 1) : fz > 0 ? 2 : 3;
}

/** The buildings the `/build` command knows, by name. */
export const BUILDINGS: Record<string, { label: string; place: (world: HouseWorld, x: number, groundY: number, z: number, facing: number) => unknown }> = {
  pale_oak_house: { label: 'the pale oak cottage', place: placePaleOakHouse },
  // Placed from its saved blueprint (blueprints/simplePaleOakHouse.ts); placeSimplePaleOakHouse is the generator that blueprint is made from.
  simple_pale_oak_house: {
    label: SIMPLE_PALE_OAK_HOUSE_BLUEPRINT.label,
    place: (world, x, groundY, z, facing) => placeBlueprint(world, SIMPLE_PALE_OAK_HOUSE_BLUEPRINT, x, groundY, z, facing),
  },
  // Likewise: blueprints/paleOakStarterHouse.ts, made from placePaleOakStarterHouse.
  pale_oak_starter_house: {
    label: PALE_OAK_STARTER_HOUSE_BLUEPRINT.label,
    place: (world, x, groundY, z, facing) => placeBlueprint(world, PALE_OAK_STARTER_HOUSE_BLUEPRINT, x, groundY, z, facing),
  },
  // Likewise: blueprints/oakHaven.ts, made from placeOakHaven.
  oak_haven: {
    label: OAK_HAVEN_BLUEPRINT.label,
    place: (world, x, groundY, z, facing) => placeBlueprint(world, OAK_HAVEN_BLUEPRINT, x, groundY, z, facing),
  },
  // The castle of the wbuilds.app guide 'Survival Castle 2' (survivalCastle2.ts).
  survival_castle_2: {
    label: 'Survival Castle 2',
    place: (world, x, groundY, z, facing) => placeSurvivalCastle2(world, x, groundY, z, facing),
  },
  // A small walled village after the wbuilds.app guide 'Survival City' (smallVillage.ts): the south gate lies two blocks ahead of you, the village stretches away from you.
  small_village: {
    label: 'Small Village',
    place: (world, x, groundY, z, facing) => placeSmallVillage(world, x, groundY, z, facing),
  },
  ancient_portal: {
    label: 'Ancient Portal',
    place: placeAncientPortal,
  },
  // A whole town round the three houses (paleTown.ts): it starts 60 blocks ahead of you, so stand at its south edge and look north across it.
  pale_town: {
    label: 'Pale Town',
    place: (world, x, groundY, z, facing) => placePaleTown(world, x, groundY, z, facing),
  },
};
