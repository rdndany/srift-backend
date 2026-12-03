import type { MobKind } from './mobs';

/**
 * The made places of the Adventure world besides Dawnwatch and the Hollow Cellar: six outposts (Ashbrook, the small village where the story begins, and five more), three vaults under the ground and a clearing in
 * the woods. Where they are is measured from the middle of Dawnwatch, which is the origin of the world (the land under it is slid, see
 * `ADVENTURE_OFFSET_X`), and is fixed: the quest givers stand in them, and the story walks from one to the next.
 */

export type OutpostId = 'ashbrook' | 'reedhollow' | 'sandmere' | 'frostgate' | 'highmarket' | 'greykeep';

export interface OutpostDef {
  id: OutpostId;
  name: string;
  /** The middle of its plaza. */
  x: number;
  z: number;
  /** The levelled square is from -half up to half - 1 round the middle. */
  half: number;
  style: 'oak' | 'spruce' | 'desert';
  /** What the ground is paved with outside the roads. */
  ground: 'peat' | 'sand' | 'snow' | 'grass';
}

export const OUTPOSTS: readonly OutpostDef[] = [
  { id: 'ashbrook', name: 'Ashbrook', x: -170, z: 64, half: 80, style: 'oak', ground: 'grass' },
  { id: 'reedhollow', name: 'Reedhollow', x: 178, z: 49, half: 36, style: 'oak', ground: 'peat' },
  { id: 'sandmere', name: 'Sandmere', x: -212, z: 219, half: 36, style: 'desert', ground: 'sand' },
  { id: 'frostgate', name: 'Frostgate', x: 191, z: -186, half: 36, style: 'spruce', ground: 'snow' },
  { id: 'highmarket', name: 'Highmarket', x: 0, z: 190, half: 36, style: 'oak', ground: 'grass' },
  { id: 'greykeep', name: 'Greykeep', x: 247, z: 247, half: 30, style: 'oak', ground: 'grass' },
];

export const outpostById = (id: string): OutpostDef | null => OUTPOSTS.find((o) => o.id === id) ?? null;

/**
 * A vault is a chamber cut under a levelled square: a ramp goes down into it from the north edge of the square, and two cages in it
 * (monster spawners) keep it supplied with monsters. Its middle is where the ramp meets the chamber.
 */
export interface VaultDef {
  id: 'reed_grotto' | 'sand_crypt' | 'frost_vault';
  x: number;
  z: number;
  theme: 'flooded' | 'crypt' | 'frozen';
  mobs: readonly [MobKind, MobKind];
}

/** The levelled square of a vault is this far from its middle on every side: room for its chamber and, to the north, the gatehouse and the forecourt. */
export const VAULT_HALF = 18;
export const VAULTS: readonly VaultDef[] = [
  { id: 'reed_grotto', x: 246, z: 49, theme: 'flooded', mobs: ['zombie', 'drowned'] },
  { id: 'sand_crypt', x: -281, z: 219, theme: 'crypt', mobs: ['husk', 'skeleton'] },
  { id: 'frost_vault', x: 191, z: -253, theme: 'frozen', mobs: ['stray', 'skeleton'] },
];

/** The gravel road from Ashbrook to Dawnwatch: it runs east from the town's east gate, north along x = ROAD_TURN_X, and east again to the castle of Dawnwatch. */
export const ASHBROOK_ROAD_TURN_X = -60;

/**
 * The workshop of a village or town: a row of eight benches under a roof (crafting tables and furnaces, so that nobody has to carry their
 * own, and a crowd has room), on a cobblestone pad. The bench runs from `x0` along x at `zb`, measured from the middle of the plaza (of Dawnwatch,
 * for it); the roof and the pad reach two blocks from it towards `dir` (+1: south, -1: north), the side the people stand on. The Stashkeeper of the
 * place stands at the end of the pad (see `NPCS`).
 */
export interface WorkshopSpot {
  x0: number;
  zb: number;
  dir: 1 | -1;
  /** Where the gravel path from the pad ends (a z, from the same middle): the street of the place. Left out: the road through the middle (z = -2 or 2). */
  road?: number;
}
export const WORKSHOPS: Readonly<Record<'dawnwatch' | OutpostId, WorkshopSpot>> = {
  dawnwatch: { x0: -34, zb: 5, dir: 1 },
  ashbrook: { x0: 3, zb: -13, dir: 1, road: -4 },
  reedhollow: { x0: 2, zb: -24, dir: 1, road: -16 },
  sandmere: { x0: 2, zb: -24, dir: 1, road: -16 },
  frostgate: { x0: 2, zb: -24, dir: 1, road: -16 },
  highmarket: { x0: 2, zb: -24, dir: 1, road: -16 },
  greykeep: { x0: -4, zb: -27, dir: 1, road: -21 },
};
/** What the eight blocks of a bench are, from the west: four crafting tables and four furnaces, in pairs. */
export const WORKSHOP_BENCH = ['table', 'furnace', 'furnace', 'table', 'table', 'furnace', 'furnace', 'table'] as const;

/** The clearing in the woods where the village hunters found you (see the quest "Find the Clearing"). */
export const CLEARING = { x: -76, z: -60, r: 9 } as const;
