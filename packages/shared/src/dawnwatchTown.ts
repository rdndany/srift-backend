import { B } from './blocks';
import { mulberry32 } from './noise';
import { Lot, auctionHouse, farm, house, lampPost, stall, stashHouse, styleFor, tower, well, type Put, type StyleName } from './villageBuilders';

/**
 * The town round the castle of Dawnwatch. The castle keeps its two people of the court (Elder Maren at the keep and Captain Varro at the gate); the
 * rest of the village lives out here, in houses, shops and stalls along its streets:
 *
 *   - the Square, with its well, where the road from Ashbrook ends at the west wall of the castle;
 *   - the Parade, the street that runs along the front of the castle and meets the road from the Landing at the castle's gate;
 *   - the shops of the west: the Arcanist's tower and the Armorer's smithy on the road, the General Goods and the Ranger Quartermaster
 *     on the Parade, the Weaponsmith's smithy and the Auction House and the Stash stalls on its other side;
 *   - the East Lane, with a row of houses and the chapel of the Portal Road, between the castle and the training yard;
 *   - the fields in the north-west, and the Back Lane behind the castle with a row of houses along it.
 *
 * Everything is in the frame of Dawnwatch's ground (x and z are the world's; `put` takes the height above the ground). Where each person stands comes from
 * the building: a shopkeeper stands in front of his door (or behind the counter of his stall), and faces the street (see `TOWN_NPC_SPOTS`).
 */

export type LotKind = 'small' | 'large' | 'smithy' | 'stall' | 'tower' | 'farm';

/** What a lot is for: the ones with a person of the quests, and the ones that are only part of the village. */
export interface TownLot {
  kind: LotKind;
  /** The corner of the lot with the smallest x and z. */
  x0: number;
  z0: number;
  /** The way the front faces (0 = +x, 1 = -x, 2 = +z, 3 = -z): the street is that way. */
  front: number;
  style?: StyleName;
  /** The id of the person (of `NPCS`) who stands at this lot. */
  npc?: string;
  /** Which of the two market stalls this is. */
  stall?: 'auction' | 'stash';
}

/** The size of each kind (along the front, away from the front), as in the villages of the world. */
const SIZE: Record<LotKind, [number, number]> = {
  small: [5, 5],
  large: [7, 6],
  smithy: [7, 5],
  stall: [5, 3],
  tower: [5, 5],
  farm: [9, 7],
};

export const TOWN_LOTS: readonly TownLot[] = [
  // North of the road from Ashbrook, door to the south.
  { kind: 'tower', x0: -37, z0: -8, front: 2, npc: 'lysa', style: 'oak' },
  { kind: 'smithy', x0: -30, z0: -8, front: 2, npc: 'hilda' },
  // The fields behind them.
  { kind: 'farm', x0: -37, z0: -18, front: 2 },
  { kind: 'farm', x0: -27, z0: -18, front: 2 },
  // North of the Parade.
  { kind: 'large', x0: -37, z0: 10, front: 2, npc: 'tobin', style: 'oak' },
  { kind: 'small', x0: -28, z0: 11, front: 2, npc: 'fenna', style: 'spruce' },
  // South of the Parade, door to the north.
  { kind: 'smithy', x0: -37, z0: 21, front: 3, npc: 'garrick' },
  { kind: 'large', x0: -28, z0: 21, front: 3, style: 'spruce' },
  { kind: 'stall', x0: -19, z0: 21, front: 3, npc: 'auctioneer', stall: 'auction' },
  { kind: 'stall', x0: -12, z0: 21, front: 3, npc: 'stashkeeper', stall: 'stash' },
  // Behind the castle, along the Back Lane, door to the south.
  { kind: 'large', x0: -37, z0: -28, front: 2, style: 'oak' },
  { kind: 'small', x0: -28, z0: -27, front: 2, style: 'spruce' },
  { kind: 'small', x0: -21, z0: -27, front: 2, style: 'oak' },
  { kind: 'large', x0: -14, z0: -28, front: 2, style: 'spruce' },
  { kind: 'small', x0: -5, z0: -27, front: 2, style: 'oak' },
  { kind: 'small', x0: 2, z0: -27, front: 2, style: 'spruce' },
  { kind: 'large', x0: 9, z0: -28, front: 2, style: 'oak' },
  { kind: 'small', x0: 18, z0: -27, front: 2, style: 'spruce' },
  { kind: 'small', x0: 25, z0: -27, front: 2, style: 'oak' },
  // The East Lane, door to the west.
  { kind: 'small', x0: 18, z0: -16, front: 1, style: 'oak' },
  { kind: 'small', x0: 18, z0: -9, front: 1, style: 'spruce' },
  { kind: 'small', x0: 18, z0: -2, front: 1, npc: 'ilse', style: 'spruce' },
  { kind: 'small', x0: 18, z0: 5, front: 1, style: 'oak' },
  { kind: 'small', x0: 18, z0: 12, front: 1, style: 'spruce' },
];

/** The street lamps (x, z of the post). */
export const TOWN_LAMPS: readonly (readonly [number, number])[] = [
  // The Square.
  [-24, -3], [-18, -3], [-24, 3], [-18, 3],
  // The road from Ashbrook and the lane to the fields.
  [-32, -3], [-32, 2], [-28, -10], [-20, -10],
  // The Parade, and the road to the castle gate.
  [-30, 16], [-23, 16], [-30, 20], [-21, 20], [-5, 20], [1, 20],
  // The East Lane.
  [17, -11], [17, -3], [17, 3], [17, 10],
  // The Back Lane.
  [-30, -22], [-23, -22], [-16, -22], [-7, -22], [0, -22], [7, -22], [16, -22], [23, -22],
];

/** The Square: its middle is the well. */
export const SQUARE = { x: -21, z: 0, half: 3 } as const;

/** The streets (inclusive rectangles of gravel). */
export const TOWN_STREETS: readonly { x0: number; z0: number; x1: number; z1: number }[] = [
  { x0: -22, z0: -11, x1: -20, z1: 16 }, // the West Lane
  { x0: -37, z0: -11, x1: -19, z1: -10 }, // the lane to the fields
  { x0: -37, z0: 17, x1: 9, z1: 19 }, // the Parade
  { x0: 10, z0: 17, x1: 17, z1: 18 }, // and on to the East Lane
  { x0: -3, z0: 16, x1: 0, z1: 21 }, // the road from the castle gate to the Landing
  { x0: 15, z0: -19, x1: 17, z1: 16 }, // the East Lane
  { x0: -37, z0: -21, x1: 30, z1: -19 }, // the Back Lane, behind the castle
  { x0: -36, z0: -1, x1: -19, z1: 1 }, // the road from Ashbrook, where it ends in the Square
];

/** The rectangle a lot covers (inclusive). */
export function lotRect(l: TownLot): { x0: number; z0: number; x1: number; z1: number } {
  const [w, d] = SIZE[l.kind];
  return l.front < 2 ? { x0: l.x0, z0: l.z0, x1: l.x0 + d - 1, z1: l.z0 + w - 1 } : { x0: l.x0, z0: l.z0, x1: l.x0 + w - 1, z1: l.z0 + d - 1 };
}

const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** A lot's own frame: `front` is the direction of the street; i runs along the front, j away from the street. */
export function lotOver(l: TownLot, put: Put): Lot {
  const { x0, z0, x1, z1 } = lotRect(l);
  const jDir = l.front ^ 1;
  const iDir = l.front < 2 ? 2 : 0;
  const [ix, iz] = DIRS[iDir];
  const [jx, jz] = DIRS[jDir];
  const [w, d] = SIZE[l.kind];
  const ox = ix > 0 || jx > 0 ? x0 : x1;
  const oz = iz > 0 || jz > 0 ? z0 : z1;
  return new Lot(w, d, iDir, jDir, (i, j) => [ox + ix * i + jx * j, oz + iz * i + jz * j], put);
}

export interface TownSpot {
  x: number;
  z: number;
  yaw: number;
}

/** Where the person of a lot stands: in front of the building, beside the way to the door, or behind the counter of a stall. */
function spotOf(l: TownLot): TownSpot {
  const lot = lotOver(l, () => undefined);
  const [w, d] = SIZE[l.kind];
  const [cx, cz] = l.kind === 'stall' ? lot.at(w >> 1, d - 2) : lot.at((w >> 1) + 1, -2);
  const [fx, fz] = DIRS[l.front];
  return { x: cx + 0.5, z: cz + 0.5, yaw: Math.atan2(-fx, -fz) };
}

/** Where the people of the town stand, by the id of the person: the quests' own list reads its positions here. */
export const TOWN_NPC_SPOTS: Readonly<Record<string, TownSpot>> = Object.fromEntries(TOWN_LOTS.filter((l) => l.npc).map((l) => [l.npc as string, spotOf(l)]));

/** Draws the town: the streets and the Square first, then the buildings, the gardens and the lamps. */
export function drawTown(put: Put): void {
  const rand = mulberry32(0x7041);
  const path = (): number => (rand() < 0.12 ? B.COBBLE : B.GRAVEL);
  const lay = (x: number, z: number, id: number): void => put(x, 0, z, id);

  for (const s of TOWN_STREETS) for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) lay(x, z, path());

  // The Square: rings of stone bricks and cobblestone round the well, a lamp at each corner.
  for (let dz = -SQUARE.half; dz <= SQUARE.half; dz++) {
    for (let dx = -SQUARE.half; dx <= SQUARE.half; dx++) lay(SQUARE.x + dx, SQUARE.z + dz, Math.max(Math.abs(dx), Math.abs(dz)) === SQUARE.half ? B.STONE_BRICKS : B.COBBLE);
  }
  well(new Lot(3, 3, 0, 2, (i, j) => [SQUARE.x - 1 + i, SQUARE.z - 1 + j], put));

  for (const l of TOWN_LOTS) {
    const lot = lotOver(l, put);
    const { w, d } = lot;
    const door = w >> 1;
    const style = styleFor(l.style ?? 'oak', rand);
    // The way from its door to the street.
    if (l.kind !== 'stall') for (const j of [-1, -2]) lot.set(door, 0, j, path());
    if (l.kind === 'farm') farm(lot, rand);
    else if (l.kind === 'tower') tower(lot);
    else if (l.kind === 'stall') {
      if (l.stall === 'auction') auctionHouse(lot, rand);
      else if (l.stall === 'stash') stashHouse(lot, rand);
      else stall(lot, rand);
    } else house(lot, l.kind, style, rand);
    // A garden along the sides and the back of a house.
    if (l.kind === 'small' || l.kind === 'large') {
      for (let j = 0; j <= d; j++) {
        for (let i = -1; i <= w; i++) {
          if (i >= 0 && i < w && j < d) continue;
          const r = rand();
          if (r < 0.28) lot.set(i, 1, j, r < 0.14 ? B.ROSE : B.DANDELION);
        }
      }
    }
  }

  for (const [x, z] of TOWN_LAMPS) lampPost(put, x, z);
}
