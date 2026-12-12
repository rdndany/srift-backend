import { B, IS_LIQUID, IS_SOLID, LEAF_BLOCKS, LOG_BLOCKS, WHEEL_STONE, chestId, stairId, woolId } from './blocks';
import { DAWNWATCH_COURT, HIGHMARKET_COURT, courtTerminals, courtWheel, type WheelCourt, type WheelTableDef } from './wheel';
import { CHUNK_SIZE, SEA_LEVEL, WORLD_HEIGHT, blockIndex } from './chunk';
import type { LootTableName } from './loot';
import type { MobKind } from './mobs';
import { hash2 } from './noise';
import { NPCS, type DummyStation, type NpcStation } from './quests';
import { Lot, type Put, lampPost } from './villageBuilders';
import { drawTown } from './dawnwatchTown';
import { StampWorld } from './stamp';
import { placeVaultGate } from './vaultGate';
import { placeSurvivalCastle2 } from './survivalCastle2';
import { SMALL_VILLAGE, placeSmallVillage } from './smallVillage';
import { placeAncientPortal } from './ancientPortal';
import { PALE_TOWN, placePaleTown } from './paleTown';
import { CAVE_SITE, CAVE_SPAWNS } from './paleCave';
import { I } from './items';
import { DEEP_U, DEEP_V, DEEP_V0, buildHollowDeep, type DeepModel } from './hollowDeep';
import { BeyondWorldGenerator } from './beyondWorld';
import { ARENA_ENTRY_Z, ARENA_FLOOR, ARENA_WIPE, GAUNTLET_SLOTS, carveArena } from './gauntlet';
import { ASHBROOK_ROAD_TURN_X, CLEARING, OUTPOSTS, VAULTS, VAULT_HALF, WORKSHOPS, WORKSHOP_BENCH, outpostById, type VaultDef, type WorkshopSpot } from './outposts';
import type { RealmMap, RealmSite } from './beyondRealms';
import { type Column, type InstanceBoss, type InstanceGate, type InstanceMob, type InstanceRequirement, type ProtectedArea } from './worldgen';

/**
 * The world of the Adventure mode. It is the ordinary generated world with two made places set into it
 * at fixed spots, the same for every player:
 *
 *  - Dawnwatch, a small village on a levelled square around the origin, where the quest givers stand (the paved
 *    Landing is where you come back to after a death), and under it the Undercroft, a cave where every new
 *    character wakes, with a stair up to the village;
 *  - the Hollow Cellar, a dungeon a little way east along a gravel road: a ruined chapel on the surface with a
 *    portal in it. The dungeon itself is not under the chapel but in a separate map, far from the land: a gatehall
 *    with a warden in it, a great nave with a wing of rooms to each side, a court and an armoury behind an iron gate,
 *    and the Hollow King's throne hall behind another. Its monsters stand where they were put; three cages are the
 *    locks of its gates. Every player gets a copy of their own (an "instance", see `instanceAt`), so nobody waits for
 *    anybody and nobody can spoil it for anyone.
 *
 * Like all generation this is a pure function of the seed (the mode uses `ADVENTURE_SEED`), so the client,
 * the server and the tests all see the same places.
 */

/** The seed of the Adventure world: a fixed one, so that everybody finds the same village and the same dungeon. */
export const ADVENTURE_SEED = 2036;
/**
 * Which version of the made places (the town, the castles, the villages, the portal) the generator makes. (Version 22 builds the town of Dawnwatch round the castle, see dawnwatchTown.ts, and takes its shopkeepers out of the court; the whole village is protected, so a saved world gets it with the next start. Version 21 moves the town wheels and their betting stones into courts of their own; a saved world gets the ground of the old spots back.
 * Version 20 leaves the town
 * wheel in the open, as version 18 did. Version 18 put the town
 * wheel and its gold betting stones in Dawnwatch and Highmarket. Version 17 gave Pale Town's houses, shops, stalls and lamp posts room between them where they had run into or stood against each other. Version 16 gave the three vaults a gatehouse and a forecourt over their ramps, on a wider square. Version 15 replaced every old village, town and castle and the chapel with the new builds (Pale Town with its Undercroft, Survival Castle 2, the Small Village and the Ancient Portal): a saved world gets natural ground back where the old places stood. Version 14 put the Undercroft and the first quests in Ashbrook, a small village of its own, and left Dawnwatch the big city. Version 13 moved the whole Adventure onto the World Beyond, with outposts, vaults and Greykeep out in it; version 12 took Greykeep away: it stands in the
 * castle world now, see castleWorld.ts, and a saved world has its old ground put back, see `mendProtected`.) A saved world keeps the
 * chunks that were ever changed, as they were; a server that finds it saved an older version puts the protected places
 * back (see `WorldGenerator.mendProtected`). Raise it whenever those places are rebuilt.
 */
export const ADVENTURE_LAYOUT = 22;
/** How far the land is slid under the made places (found by a search for good ground; see the generator). */
export const ADVENTURE_OFFSET_X = -20;
export const ADVENTURE_OFFSET_Z = 236;

/**
 * Where the old places stood (x and z, inclusive: the plot and the skirt that eased it into the land): the old village, towns and castles are gone, so in a
 * world that was saved while they stood, that ground goes back to the land as it is now (see `mendProtected`). Nobody could change the places themselves, so
 * only the plain round them can lose a build.
 */
const FORMER_PLACES: readonly { x0: number; x1: number; z0: number; z1: number }[] = [
  { x0: -40, x1: 40, z0: -118, z1: -38 }, // Greykeep when it stood north of the village
  { x0: -188, x1: -112, z0: 26, z1: 102 }, // the old Ashbrook
  { x0: 154, x1: 214, z0: 19, z1: 79 }, // the old Reedhollow
  { x0: -249, x1: -189, z0: 189, z1: 249 }, // the old Sandmere
  { x0: 161, x1: 221, z0: -221, z1: -161 }, // the old Frostgate
  { x0: -48, x1: 48, z0: 142, z1: 238 }, // the old Highmarket
  { x0: 191, x1: 303, z0: 171, z1: 283 }, // the old Greykeep
  { x0: -121, x1: -43, z0: 62, z1: 66 }, // the old road from Ashbrook, east
  { x0: -46, x1: -42, z0: -2, z1: 66 }, // north
  { x0: -46, x1: -38, z0: -2, z1: 2 }, // and east again to the old west gate
  { x0: -36, x1: -25, z0: 8, z1: 13 }, // where Dawnwatch's town wheel and its betting stones stood before they moved into the wheel court
  { x0: 0, x1: 12, z0: 168, z1: 174 }, // and the same at Highmarket, north of its gate
];

/** Dawnwatch is levelled over x and z from -HUB_HALF up to HUB_HALF - 1, with a skirt that eases it into the land. */
export const HUB_HALF = 38;
/** The training yard (in blocks, inclusive): a fenced sand floor east of the castle, gate to the south, three dummies at the back. */
export const YARD = { x0: 24, z0: -2, x1: 34, z1: 8 } as const;
export const DUMMY_SPOTS: readonly { x: number; z: number }[] = [
  { x: 26.5, z: 0.5 },
  { x: 29.5, z: 0.5 },
  { x: 32.5, z: 0.5 },
];
const HUB_SKIRT = 10;
/** How much air the levelling clears over a castle's ground (its tallest spire is 51 blocks high). */
const CASTLE_AIR = 56;
/** The castle's anchor (see placeSurvivalCastle2): turned to face south, its plan is 41 by 37 blocks round the middle of its plot with this anchor. */
const CASTLE_ANCHOR = { x: 10, z: 8 } as const;
/** The Small Village's anchor, which puts its plan 69 across and 52 deep from the middle of the plot to 17 blocks short of its north edge... */
const VILLAGE_ANCHOR = { x: -1, z: 35 } as const;
/** Pale Town is drawn around a point this far ahead (north) of its anchor (see placePaleTown). */
const PALE_TOWN_AHEAD = 70;
/** The Ancient Portal's anchor, so that its frame stands across the road on the middle of the plot. */
const PORTAL_ANCHOR = { x: -5, z: 0 } as const;
const VAULT_NAMES: Record<VaultDef['id'], string> = { reed_grotto: 'The Reed Grotto', sand_crypt: 'The Sand Crypt', frost_vault: 'The Frost Vault' };
/** The Landing, where everybody arrives: a SPAWN_SIZE x SPAWN_SIZE square of paving, from (x0, z0). */
export const SPAWN_SIZE = 12;
export const SPAWN_X0 = -6;
export const SPAWN_Z0 = 22;
/** The dungeon's portal stands here; the road from the village ends in front of it. */
export const DUNGEON_X = 92;
export const DUNGEON_Z = 0;
const RUIN_HALF = 6;
/** How far east of its middle Pale Town (Ashbrook) ends: the road to Dawnwatch starts there, outside the wall of the town. */
const ASHBROOK_GATE_X = PALE_TOWN.halfX;
const RUIN_SKIRT = 6;
/**
 * The Undercroft: the cave under Ashbrook (Pale Town, see paleCave.ts) where every new character wakes (the hunters found them half dead in
 * the forest and carried them down here). Its floor lies this far under the town's ground; a long stair climbs from its east end to the cellar
 * house by the north lane.
 */
export const UNDERCROFT_DEPTH = -CAVE_SITE.floor;
/** How many blocks under its ground a town (and an outpost, and the chapel) is protected: below that the rock and its caves are the land's. */
export const PROTECTED_DEPTH = 5;
/** The vaults have their chambers under them (down to 14 blocks): protected as deep as that. */
const VAULT_PROTECTED_DEPTH = 16;
/** Twelve places to wake up on, in front of the healer (in the world: the plan's spots measured from the middle of Ashbrook). */
export const UNDERCROFT_SPAWNS: readonly { x: number; z: number }[] = CAVE_SPAWNS.map((s: { x: number; z: number }) => ({ x: s.x + (outpostById('ashbrook')?.x ?? 0), z: s.z + (outpostById('ashbrook')?.z ?? 0) }));
/** The experience level the Hollow Cellar asks for. */
export const DUNGEON_MIN_LEVEL = 5;

/**
 * The dungeon copies lie in a field of their own, far east of the land, one after the other along z. Every copy is
 * the same rooms, shifted by `INSTANCE_STRIDE` blocks of z; each is cut in solid rock under a sealed sky, so that
 * nothing wanders in from outside and nothing in one can be seen from the next.
 */
export const INSTANCE_X0 = 4096;
export const INSTANCE_Z0 = 4096;
export const INSTANCE_LENGTH = DEEP_U;
export const INSTANCE_STRIDE = DEEP_V;
export const INSTANCE_SLOTS = 48;

/** The ground a dungeon copy covers (x0..x1, z0..z1, inclusive) when (x, z) is inside one; every copy has the same shape, INSTANCE_STRIDE blocks apart. */
export function instanceFootprint(x: number, z: number): { x0: number; z0: number; x1: number; z1: number } | null {
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  if (bx < INSTANCE_X0 || bx >= INSTANCE_X0 + INSTANCE_LENGTH || bz < INSTANCE_Z0) return null;
  const slot = Math.floor((bz - INSTANCE_Z0) / INSTANCE_STRIDE);
  if (slot >= INSTANCE_SLOTS) return null;
  const z0 = INSTANCE_Z0 + slot * INSTANCE_STRIDE;
  return { x0: INSTANCE_X0, z0, x1: INSTANCE_X0 + INSTANCE_LENGTH - 1, z1: z0 + INSTANCE_STRIDE - 1 };
}
/** The floor of the camp at the top of the dungeon (the caves go down from it). */
export const INSTANCE_FLOOR = 150;
/** The Ancient Portal stands here (the middle of its frame), across the road (along z); the way out of the dungeon puts you on this spot, in front of it. */
const PORTAL_EXIT = { x: DUNGEON_X - 3.5, z: DUNGEON_Z + 1 } as const;

/** Which way things face, as in `BED_DIRS`: 0 = +x, 1 = -x, 2 = +z, 3 = -z. */
const DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** A made place that levels the ground under it. */
interface Plot {
  cx: number;
  cz: number;
  half: number;
  skirt: number;
  g: number;
  /** How much air to clear above the levelled ground. The castle needs more than a house. */
  air?: number;
}

/** `set` writes everywhere, `solid` only over solid blocks, `fill` only over blocks that are not solid (air, water: it walls a cut in with rock). */
type OpMode = 'set' | 'solid' | 'fill';
interface Op {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  id: number;
  mode: OpMode;
}

const key = (x: number, z: number): string => `${x},${z}`;
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const chunkOf = (x: number, z: number): string => `${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`;
const smooth = (t: number): number => t * t * (3 - 2 * t);

const WOODY = new Set<number>([...LEAF_BLOCKS, ...LOG_BLOCKS]);

export class AdventureWorldGenerator extends BeyondWorldGenerator {
  override readonly kind = 'adventure' as const;

  /** The height of the village's ground. */
  readonly hubY: number;
  /** The height of the ground around the chapel. */
  readonly ruinY: number;
  /** The floor of the Undercroft (the block under your feet). */
  readonly undercroftY: number;
  /** The floor of the dungeon's camp, at the top of the caves. */
  readonly cellarY = INSTANCE_FLOOR;
  /** The middle of the first copy, along z (the copies are this shifted by `INSTANCE_STRIDE`). */
  readonly roomZ = INSTANCE_Z0 - DEEP_V0;
  /** The first copy of the dungeon, a cave system (see hollowDeep.ts). */
  readonly deep: DeepModel;
  private readonly plots: Plot[];
  private readonly paint = new Map<string, number>();
  private readonly voxels = new Map<string, number[]>();
  /** The boxes, in the order they were drawn (later ones cut into earlier ones), kept by chunk since most chunks touch none of them. */
  private readonly ops = new Map<string, Op[]>();
  /** The ground of each outpost, of each vault and of the clearing. */
  private readonly outpostY = new Map<string, number>();
  private readonly vaultY = new Map<string, number>();
  private clearingY = 0;
  /** The free blocks of Ashbrook's plaza where somebody who falls is put back on their feet (see `spawnFor`). */
  private greens: { x: number; z: number }[] = [];
  private readonly outpostPlots = new Map<string, Plot>();
  private readonly vaultPlots: Plot[] = [];
  /** What each vault cage makes, by the cage block. */
  private readonly vaultSpawners = new Map<string, MobKind>();
  private readonly chests = new Map<string, LootTableName>();

  /** How far the land under this world is slid: the village stands where the generated land is good, not at the origin. */
  readonly offsetX = ADVENTURE_OFFSET_X;
  readonly offsetZ = ADVENTURE_OFFSET_Z;

  /** The realms, slid with the land: what the realm features draw must lie where the land says the realm is. */
  protected override realmHost(): Pick<RealmMap, 'at' | 'nearby'> {
    const real = this.land.realms;
    const slide = (s: RealmSite): RealmSite => ({ ...s, cx: s.cx - ADVENTURE_OFFSET_X, cz: s.cz - ADVENTURE_OFFSET_Z });
    return {
      at: (x, z) => {
        const hit = real.at(x + ADVENTURE_OFFSET_X, z + ADVENTURE_OFFSET_Z);
        return hit ? { ...hit, site: slide(hit.site) } : null;
      },
      nearby: (x, z, rings) => real.nearby(x + ADVENTURE_OFFSET_X, z + ADVENTURE_OFFSET_Z, rings).map(slide),
    };
  }

  constructor(seed: number) {
    super(seed);
    // No wandering villages near the made ones: their land is spoken for.
    const v = this.villages;
    const natural = v.siteInRegion.bind(v);
    // Nor beside the dungeon field, whose people would otherwise be heard through the rock.
    const R = 96;
    const nearField = (rx: number, rz: number): boolean =>
      (rx + 1) * R > INSTANCE_X0 - 140 && rx * R < INSTANCE_X0 + INSTANCE_LENGTH + 140 && (rz + 1) * R > INSTANCE_Z0 - 140 && rz * R < INSTANCE_Z0 + (INSTANCE_SLOTS + GAUNTLET_SLOTS) * INSTANCE_STRIDE + 140;
    v.siteInRegion = (rx, rz) => ((rx >= -1 && rx <= 1 && rz >= -1 && rz <= 1) || nearField(rx, rz) ? null : natural(rx, rz));

    const heights = (xs: number[], zs: number[]): number[] => zs.flatMap((z) => xs.map((x) => this.columnAt(x, z).height));
    const median = (a: number[]): number => [...a].sort((p, q) => p - q)[a.length >> 1];
    const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

    this.hubY = clamp(median(heights([-30, -15, 0, 15, 30], [-30, -15, 0, 15, 30])), SEA_LEVEL + 2, SEA_LEVEL + 22);
    this.ruinY = clamp(median(heights([DUNGEON_X - 4, DUNGEON_X, DUNGEON_X + 4], [DUNGEON_Z - 4, DUNGEON_Z, DUNGEON_Z + 4])), SEA_LEVEL + 2, SEA_LEVEL + 40);
    this.plots = [
      { cx: 0, cz: 0, half: HUB_HALF, skirt: HUB_SKIRT, g: this.hubY, air: CASTLE_AIR },
      { cx: DUNGEON_X, cz: DUNGEON_Z, half: RUIN_HALF + 3, skirt: RUIN_SKIRT, g: this.ruinY, air: 14 },
    ];
    // The outposts, the vaults and the clearing: each is levelled at the median height of the land it covers.
    const spread = (cx: number, cz: number, half: number): number[] => [-0.6, -0.3, 0, 0.3, 0.6].map((t) => Math.round(t * half));
    const groundOf = (cx: number, cz: number, half: number, lo: number, hi: number): number => {
      const s = spread(cx, cz, half);
      return clamp(median(heights(s.map((d) => cx + d), s.map((d) => cz + d))), lo, hi);
    };
    for (const o of OUTPOSTS) {
      const g = groundOf(o.x, o.z, o.half, SEA_LEVEL + 2, SEA_LEVEL + 30);
      const air = o.id === 'greykeep' ? CASTLE_AIR : o.id === 'ashbrook' ? PALE_TOWN.height + 6 : SMALL_VILLAGE.height + 6;
      const plot: Plot = { cx: o.x, cz: o.z, half: o.half, skirt: 8, g, air };
      this.outpostY.set(o.id, g);
      this.outpostPlots.set(o.id, plot);
      this.plots.push(plot);
    }
    // Ashbrook is never lower than SEA_LEVEL + 2, so the floor of the cave under it never comes near the bedrock.
    this.undercroftY = (this.outpostY.get('ashbrook') ?? this.hubY) - UNDERCROFT_DEPTH;
    for (const v of VAULTS) {
      const g = groundOf(v.x, v.z, VAULT_HALF, SEA_LEVEL + 3, SEA_LEVEL + 30);
      const plot: Plot = { cx: v.x, cz: v.z, half: VAULT_HALF, skirt: 6, g };
      this.vaultY.set(v.id, g);
      this.vaultPlots.push(plot);
      this.plots.push(plot);
    }
    this.clearingY = groundOf(CLEARING.x, CLEARING.z, CLEARING.r, SEA_LEVEL + 2, SEA_LEVEL + 40);
    this.plots.push({ cx: CLEARING.x, cz: CLEARING.z, half: CLEARING.r, skirt: 6, g: this.clearingY });

    this.buildPlaces();
    // The dungeon: a cave system, built once and copied into every instance's chunks.
    this.deep = buildHollowDeep(seed, INSTANCE_FLOOR);
    for (const c of this.deep.chests) this.chests.set(`${INSTANCE_X0 + c.u},${c.y},${this.roomZ + c.v}`, c.table);
  }

  // ---- the world --------------------------------------------------------------------------------

  /**
   * The land (heights, biomes, climate) is the generated world slid by the offset, so that the origin, where
   * every seed has a river, is a good place for a village. Everything else in the generator asks these two.
   */
  override columnAt(wx: number, wz: number): Column {
    return super.columnAt(wx + ADVENTURE_OFFSET_X, wz + ADVENTURE_OFFSET_Z);
  }

  override climateAt(wx: number, wz: number): { t: number; h: number } {
    return super.climateAt(wx + ADVENTURE_OFFSET_X, wz + ADVENTURE_OFFSET_Z);
  }

  override generateChunk(cx: number, cz: number): Uint16Array {
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;
    if (this.instanceAt(ox, oz) >= 0) return this.instanceChunk(this.instanceAt(ox, oz), ox, oz);
    const blocks = super.generateChunk(cx, cz);
    for (const plot of this.plots) this.level(blocks, plot, ox, oz);
    const vox = this.voxels.get(`${cx},${cz}`);
    if (vox) {
      for (let i = 0; i < vox.length; i += 4) {
        const y = vox[i + 1];
        if (y >= 1 && y < WORLD_HEIGHT) blocks[blockIndex(vox[i] - ox, y, vox[i + 2] - oz)] = vox[i + 3];
      }
    }
    this.road(blocks, ox, oz);
    this.ashbrookRoad(blocks, ox, oz);
    for (const op of this.ops.get(`${cx},${cz}`) ?? []) this.write(blocks, op, ox, oz);
    return blocks;
  }

  override findSpawn(): { x: number; y: number; z: number } {
    return this.spawnFor(0);
  }

  /**
   * Whoever comes back to life (and anybody who arrives without a story: a creative character) is put on the plaza of Ashbrook, each on a
   * different free block: the slot is the n-th arrival, and the steps visit every block before any is used twice.
   * (Dawnwatch has a Landing of its own, a paved square that nobody is born on: see `landingFor`.)
   */
  override spawnFor(slot: number): { x: number; y: number; z: number } {
    const n = this.greens.length;
    // A step that shares no factor with the number of spots visits every one before any is used twice.
    let step = 37;
    while (gcd(step, n) !== 1) step++;
    const cell = this.greens[((Math.floor(slot) % n) * step + 5) % n];
    return { x: cell.x + 0.5, y: this.startY + 1, z: cell.z + 0.5 };
  }

  /** The n-th spot on the Landing, the paved square at the south gate of Dawnwatch where the road from the south comes in (see `SPAWN_X0`). */
  landingFor(slot: number): { x: number; y: number; z: number } {
    const cell = ((Math.floor(slot) % (SPAWN_SIZE * SPAWN_SIZE)) * 37 + 5) % (SPAWN_SIZE * SPAWN_SIZE);
    return { x: SPAWN_X0 + (cell % SPAWN_SIZE) + 0.5, y: this.hubY + 1, z: SPAWN_Z0 + Math.floor(cell / SPAWN_SIZE) + 0.5 };
  }

  /** The ground of Ashbrook, the village where the story starts. */
  get startY(): number {
    return this.outpostY.get('ashbrook') ?? this.hubY;
  }

  /**
   * A new character does not arrive on the green: they wake in the Undercroft, the cave under Ashbrook, in front of
   * its healer, each on a spot of their own (the steps of 5 visit all twelve before any is used twice).
   */
  override startFor(slot: number): { x: number; y: number; z: number } {
    const spot = UNDERCROFT_SPAWNS[(Math.floor(slot) * 5) % UNDERCROFT_SPAWNS.length];
    return { x: spot.x, y: this.undercroftY + 1, z: spot.z };
  }

  override npcStations(): readonly NpcStation[] {
    const made = NPCS.flatMap((npc, index): NpcStation[] => {
      if (npc.dungeon || npc.isle) return [];
      // The people of the outposts stand on the ground of their own place (their x and z are already the world's).
      if (npc.place) return [{ npc, index, x: npc.x, y: (npc.cellar ? this.undercroftY : (this.outpostY.get(npc.place) ?? this.hubY)) + 1, z: npc.z }];
      return [{ npc, index, x: npc.x, y: (npc.cellar ? this.undercroftY : this.hubY) + 1, z: npc.z }];
    });
    // A dungeon's person stands in every copy of it, at the same spot.
    const inCopies = NPCS.flatMap((npc, index): NpcStation[] =>
      npc.dungeon ? Array.from({ length: INSTANCE_SLOTS }, (_, slot) => ({ npc, index, key: 1000 + index * INSTANCE_SLOTS + slot, x: npc.x, y: this.cellarY + 1, z: npc.z + slot * INSTANCE_STRIDE })) : [],
    );
    return [...made, ...inCopies];
  }

  override dummyStations(): readonly DummyStation[] {
    return DUMMY_SPOTS.map((s, index) => ({ index, x: s.x, y: this.hubY + 1, z: s.z, yaw: Math.PI }));
  }

  override zoneAt(x: number, y: number, z: number): string | null {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    const copy = this.instanceAt(bx, bz);
    if (copy >= 0) return copy >= INSTANCE_SLOTS ? 'rift_gauntlet' : 'hollow_cellar';
    const inVillage = bx >= -HUB_HALF && bx < HUB_HALF && bz >= -HUB_HALF && bz < HUB_HALF;
    // Ashbrook: below its ground inside the Undercroft's box (the cave and the stair down to it; the first step on the stair is already in the town) is the Undercroft.
    const ash = this.outpostPlots.get('ashbrook');
    if (ash && this.inPlot(ash, bx, bz, 4)) {
      const c = CAVE_SITE;
      const inCave = bx >= ash.cx + c.box.x0 && bx <= ash.cx + c.box.x1 && bz >= ash.cz + c.box.z0 && bz <= ash.cz + c.box.z1;
      return inCave && y < ash.g + 0.75 ? 'undercroft' : 'ashbrook';
    }
    if (bx >= YARD.x0 && bx <= YARD.x1 && bz >= YARD.z0 && bz <= YARD.z1) return 'training_yard';
    if (this.inCourt(DAWNWATCH_COURT, bx, bz)) return 'wheel_court';
    if (inVillage) return 'dawnwatch';
    for (const v of VAULTS) if (this.inVault(v, bx, y, bz)) return v.id;
    for (const o of OUTPOSTS) {
      const p = this.outpostPlots.get(o.id);
      if (o.id === 'highmarket' && this.inCourt(HIGHMARKET_COURT, bx - o.x, bz - o.z)) return 'wheel_court';
      if (p && this.inPlot(p, bx, bz, 4)) return o.id;
    }
    if (Math.hypot(bx + 0.5 - CLEARING.x, bz + 0.5 - CLEARING.z) <= CLEARING.r) return 'whisper_clearing';
    if (Math.abs(bx - DUNGEON_X) <= RUIN_HALF + 4 && Math.abs(bz - DUNGEON_Z) <= RUIN_HALF + 4) return 'chapel_ruin';
    return null;
  }

  // ---- the dungeon copies ---------------------------------------------------------------------

  /** The copies of the Hollow Cellar come first, and the arenas of the Rift Gauntlet (see gauntlet.ts) follow them, along the same field. */
  override instanceCount(): number {
    return INSTANCE_SLOTS + GAUNTLET_SLOTS;
  }

  override instanceAt(x: number, z: number): number {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    if (bx < INSTANCE_X0 || bx >= INSTANCE_X0 + INSTANCE_LENGTH || bz < INSTANCE_Z0) return -1;
    const slot = Math.floor((bz - INSTANCE_Z0) / INSTANCE_STRIDE);
    return slot < INSTANCE_SLOTS + GAUNTLET_SLOTS ? slot : -1;
  }

  override instanceKind(slot: number): 'dungeon' | 'gauntlet' {
    return slot >= INSTANCE_SLOTS ? 'gauntlet' : 'dungeon';
  }

  /** The middle of an arena: half way along its copy, with the floor at `ARENA_FLOOR`. */
  override gauntletArena(slot: number): { x: number; z: number; floor: number } | null {
    if (!(slot >= INSTANCE_SLOTS && slot < INSTANCE_SLOTS + GAUNTLET_SLOTS)) return null;
    return { x: INSTANCE_X0 + (INSTANCE_LENGTH >> 1), z: INSTANCE_Z0 + slot * INSTANCE_STRIDE + (INSTANCE_STRIDE >> 1), floor: ARENA_FLOOR };
  }

  override instanceBounds(slot: number): { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number } | null {
    const arena = this.gauntletArena(slot);
    // An arena is wiped over a square round the hall: the rest of its copy is rock that nobody can change.
    if (arena) return { x0: arena.x - ARENA_WIPE, y0: 1, z0: arena.z - ARENA_WIPE, x1: arena.x + ARENA_WIPE - 1, y1: WORLD_HEIGHT - 1, z1: arena.z + ARENA_WIPE - 1 };
    if (!(slot >= 0 && slot < INSTANCE_SLOTS)) return null;
    const z0 = INSTANCE_Z0 + slot * INSTANCE_STRIDE;
    return { x0: INSTANCE_X0, y0: 1, z0, x1: INSTANCE_X0 + INSTANCE_LENGTH - 1, y1: WORLD_HEIGHT - 1, z1: z0 + INSTANCE_STRIDE - 1 };
  }

  /** Dawnwatch is safe: no monster is born in it or within `SAFE_BUFFER` blocks, and none that wanders in stays. */
  override safeFromMonsters(x: number, z: number, margin = 0): boolean {
    const h = HUB_HALF + margin;
    if (x >= -h && x < h && z >= -h && z < h) return true;
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    for (const p of this.outpostPlots.values()) if (this.inPlot(p, bx, bz, margin)) return true;
    return false;
  }

  /** The Hollow Cellar is not for beginners, and its portal opens only for a Hollow Sigil (a Warden Scroll joined to a Hollow Bone), which a new copy uses up. */
  override instanceRequirement(): InstanceRequirement {
    return { name: 'The Hollow Cellar', level: DUNGEON_MIN_LEVEL, item: I.HOLLOW_SIGIL, consume: true };
  }

  /** The camp at the top of the caves, a few steps in front of the way out, facing the caves (+x). */
  override instanceEntry(slot: number): { x: number; y: number; z: number; yaw: number } | null {
    const arena = this.gauntletArena(slot);
    // (in an arena: in front of the portal back, facing the middle, which is north)
    if (arena) return { x: arena.x + 0.5, y: arena.floor + 1, z: arena.z + ARENA_ENTRY_Z + 0.5, yaw: 0 };
    if (!(slot >= 0 && slot < INSTANCE_SLOTS)) return null;
    const e = this.deep.entry;
    return { x: INSTANCE_X0 + e.u + 0.5, y: e.y, z: this.roomZ + slot * INSTANCE_STRIDE + e.v + 0.5, yaw: e.yaw };
  }

  /** Just outside the Ancient Portal, facing back down the road (-x). */
  override instanceExit(): { x: number; y: number; z: number; yaw: number } {
    return { x: PORTAL_EXIT.x, y: this.ruinY + 1, z: PORTAL_EXIT.z, yaw: Math.PI / 2 };
  }

  /** The Hollow King waits in the Molten Heart, the lowest cavern, in front of his obsidian throne, facing the way in (+x). */
  override instanceBoss(slot: number): InstanceBoss | null {
    if (!(slot >= 0 && slot < INSTANCE_SLOTS)) return null;
    const dz = this.roomZ + slot * INSTANCE_STRIDE;
    const b = this.deep.boss;
    const a = this.deep.arena;
    const e = this.deep.exitPortal;
    return { x: INSTANCE_X0 + b.u + 0.5, y: b.y, z: dz + b.v + 0.5, yaw: b.yaw, arena: { x0: INSTANCE_X0 + a.u0, z0: dz + a.v0, x1: INSTANCE_X0 + a.u1, z1: dz + a.v1 }, exit: { x: INSTANCE_X0 + e.u, y: e.y, z: dz + e.v } };
  }

  /** The cages of a copy (the cage blocks stand on the floor of a grotto each). */
  instanceCages(slot: number): { x: number; y: number; z: number }[] {
    return this.deep.cages.map((c) => ({ x: INSTANCE_X0 + c.u, y: c.y, z: this.roomZ + slot * INSTANCE_STRIDE + c.v }));
  }

  /** The cages of a copy make nothing: they are locks (see `instanceGates`). */
  override spawnerAt(x: number, y: number, z: number): MobKind | null {
    return this.vaultSpawners.get(`${x},${y},${z}`) ?? (this.instanceAt(x, z) < 0 ? super.spawnerAt(x, y, z) : null);
  }

  /** The dungeon's monsters, each put at its post, one or two of a kind and a few strong ones (elites) by the cages. They stand until they see somebody (see `Mob.guard`). */
  override instanceMobs(slot: number): readonly InstanceMob[] {
    if (!(slot >= 0 && slot < INSTANCE_SLOTS)) return [];
    const dz = this.roomZ + slot * INSTANCE_STRIDE;
    return this.deep.posts.map((p) => ({
      kind: p.kind,
      x: INSTANCE_X0 + p.u + 0.5,
      y: p.y,
      z: dz + p.v + 0.5,
      yaw: hash2(this.seed + 63, p.u, p.v) * Math.PI * 2,
      ...(p.elite ? { elite: p.elite } : {}),
    }));
  }

  /** Two iron gates, straight corridors of the caves: the first under the lush cave (shut until the first two cages are broken) and the second before the Molten Heart (until the third is). */
  override instanceGates(slot: number): readonly InstanceGate[] {
    if (!(slot >= 0 && slot < INSTANCE_SLOTS)) return [];
    const dz = this.roomZ + slot * INSTANCE_STRIDE;
    const cages = this.instanceCages(slot);
    return this.deep.gates.map((g) => ({
      id: g.id,
      name: g.name,
      cages: g.cages.map((i) => cages[i]),
      boxes: [{ x0: INSTANCE_X0 + g.u, x1: INSTANCE_X0 + g.u, y0: g.y0, y1: g.y1, z0: dz + g.v0, z1: dz + g.v1 }],
    }));
  }

  /** One copy of the dungeon: solid rock all the way up, and the caves cut in it. */
  private instanceChunk(slot: number, ox: number, oz: number): Uint16Array {
    const blocks = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT);
    blocks.fill(B.STONE, blockIndex(0, 1, 0));
    blocks.fill(B.BEDROCK, 0, blockIndex(0, 1, 0));
    const arena = this.gauntletArena(slot);
    if (arena) {
      carveArena(blocks, ox, oz, arena.x, arena.z);
      return blocks;
    }
    this.deep.fillChunk(blocks, ox, oz, INSTANCE_X0, INSTANCE_Z0 + slot * INSTANCE_STRIDE, blockIndex);
    return blocks;
  }
  /**
   * The lowest protected block of a made place at (bx, bz), or -1 when the column is not one. A place is protected from `PROTECTED_DEPTH`
   * blocks under its ground up to the sky: the foundations are safe, but a cave under a town is the land's own and may be mined. The
   * exceptions are places with a made part deep under the ground: the Undercroft under Ashbrook and the chambers of the vaults, which stay
   * protected down to their floors.
   */
  private plotFloor(bx: number, bz: number): number {
    if (bx >= -HUB_HALF && bx < HUB_HALF && bz >= -HUB_HALF && bz < HUB_HALF) return this.hubY - PROTECTED_DEPTH;
    for (const [id, p] of this.outpostPlots) if (this.inPlot(p, bx, bz)) return id === 'ashbrook' ? this.undercroftY - 3 : p.g - PROTECTED_DEPTH;
    for (const p of this.vaultPlots) if (this.inPlot(p, bx, bz)) return p.g - VAULT_PROTECTED_DEPTH;
    if (Math.abs(bx - DUNGEON_X) <= RUIN_HALF && Math.abs(bz - DUNGEON_Z) <= RUIN_HALF) return this.ruinY - PROTECTED_DEPTH;
    return -1;
  }

  override protectedFloor(x: number, z: number): number {
    const floor = this.plotFloor(Math.floor(x), Math.floor(z));
    return floor >= 0 ? floor : super.protectedFloor(x, z);
  }

  /**
   * What players may not change: Dawnwatch (from `PROTECTED_DEPTH` blocks under its ground to the sky, so nobody digs a hole under a quest
   * giver or the houses), the outposts and the vaults, the chapel ruin, and the Hollow Cellar with its stairs. Like a WoW town,
   * the land around stays free to build and mine in, and so does the rock and the caves deep under a town.
   */
  override isProtected(x: number, y: number, z: number): boolean {
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const bz = Math.floor(z);
    const floor = this.plotFloor(bx, bz);
    if (floor >= 0) return by >= floor;
    // The dungeon is free to dig and build in (its walls and seals are bedrock): only the bars of its gates and the portal back stay.
    const slot = this.instanceAt(bx, bz);
    if (slot < 0) return false;
    // An arena of the Rift Gauntlet is not to be dug in or built in (the way out and the way in stay where they are).
    if (slot >= INSTANCE_SLOTS) return true;
    return this.deep.protectedAt(bx - INSTANCE_X0, by, bz - (INSTANCE_Z0 + slot * INSTANCE_STRIDE - DEEP_V0));
  }

  /** The protected places of `isProtected` that are square (the town, the outposts, the vaults, the chapel), named, for those touching the box. */
  override protectedAreas(x0: number, z0: number, x1: number, z1: number): readonly ProtectedArea[] {
    const out: ProtectedArea[] = [];
    const add = (name: string, a0: number, b0: number, a1: number, b1: number): void => {
      if (a1 >= x0 && a0 <= x1 && b1 >= z0 && b0 <= z1) out.push({ name, x0: a0, z0: b0, x1: a1, z1: b1 });
    };
    add('Dawnwatch', -HUB_HALF, -HUB_HALF, HUB_HALF - 1, HUB_HALF - 1);
    for (const o of OUTPOSTS) {
      const p = this.outpostPlots.get(o.id);
      if (p) add(o.name, p.cx - p.half, p.cz - p.half, p.cx + p.half - 1, p.cz + p.half - 1);
    }
    this.vaultPlots.forEach((p, i) => add(VAULTS[i] ? VAULT_NAMES[VAULTS[i].id] : 'Vault', p.cx - p.half, p.cz - p.half, p.cx + p.half - 1, p.cz + p.half - 1));
    add('The Chapel Ruin', DUNGEON_X - RUIN_HALF, DUNGEON_Z - RUIN_HALF, DUNGEON_X + RUIN_HALF, DUNGEON_Z + RUIN_HALF);
    return out;
  }

  /**
   * Besides the protected places: the ground the old places stood on (see `FORMER_PLACES`) goes back to the land as it is now.
   */
  override mendProtected(cx: number, cz: number, data: Uint16Array): boolean {
    let mended = super.mendProtected(cx, cz, data);
    let fresh: Uint16Array | null = null;
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const x = cx * CHUNK_SIZE + lx;
        const z = cz * CHUNK_SIZE + lz;
        if (!FORMER_PLACES.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)) continue;
        fresh ??= this.generateChunk(cx, cz);
        for (let y = 0; y < WORLD_HEIGHT; y++) {
          const i = blockIndex(lx, y, lz);
          if (data[i] !== fresh[i]) {
            data[i] = fresh[i];
            mended = true;
          }
        }
      }
    }
    return mended;
  }

  override lootAt(x: number, y: number, z: number): LootTableName | null {
    const slot = this.instanceAt(x, z);
    // The chests of every copy are the first copy's, shifted: they hold the same kind of loot.
    const key = slot > 0 ? `${x},${y},${z - slot * INSTANCE_STRIDE}` : `${x},${y},${z}`;
    return this.chests.get(key) ?? super.lootAt(x, y, z);
  }

  // ---- levelling --------------------------------------------------------------------------------

  /** Make the ground under a plot flat, easing it back into the land over its skirt. */
  private level(blocks: Uint16Array, plot: Plot, ox: number, oz: number): void {
    const reach = plot.half + plot.skirt;
    if (ox + CHUNK_SIZE <= plot.cx - reach || ox > plot.cx + reach - 1 || oz + CHUNK_SIZE <= plot.cz - reach || oz > plot.cz + reach - 1) return;
    const g0 = plot.g;
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = ox + lx;
        const wz = oz + lz;
        const dx = Math.max(plot.cx - plot.half - wx, wx - (plot.cx + plot.half - 1), 0);
        const dz = Math.max(plot.cz - plot.half - wz, wz - (plot.cz + plot.half - 1), 0);
        const d = Math.max(dx, dz);
        if (d > plot.skirt) continue;
        const natural = this.columnAt(wx, wz).height;
        const t = d / (plot.skirt + 1);
        const g = d === 0 ? g0 : Math.round(g0 + (natural - g0) * smooth(t));
        // A skirt that would dip into the sea leaves the shore as it is.
        if (d > 0 && g <= SEA_LEVEL) continue;
        for (let y = Math.max(1, Math.min(natural, g - 3) + 1); y < g; y++) blocks[blockIndex(lx, y, lz)] = B.DIRT;
        blocks[blockIndex(lx, g, lz)] = (d === 0 ? this.paint.get(key(wx, wz)) : undefined) ?? B.GRASS;
        const top = Math.min(WORLD_HEIGHT - 1, Math.max(natural, g) + (plot.air ?? 14));
        for (let y = g + 1; y <= top; y++) blocks[blockIndex(lx, y, lz)] = B.AIR;
      }
    }
  }

  /** The gravel road from the village to the chapel: whatever the land is there, a three-wide strip of gravel with the trees cleared. */
  private road(blocks: Uint16Array, ox: number, oz: number): void {
    this.strip(blocks, ox, oz, HUB_HALF, DUNGEON_X - RUIN_HALF - 1, DUNGEON_Z - 1, DUNGEON_Z + 1);
  }

  /** The gravel road from Ashbrook to Dawnwatch: east from the town's east gate, north, and east again to the castle (three wide, over whatever the land is). */
  private ashbrookRoad(blocks: Uint16Array, ox: number, oz: number): void {
    const o = outpostById('ashbrook')!;
    const gate = o.x + ASHBROOK_GATE_X;
    const tx = ASHBROOK_ROAD_TURN_X;
    this.strip(blocks, ox, oz, gate, tx + 1, o.z - 1, o.z + 1);
    this.strip(blocks, ox, oz, tx - 1, tx + 1, 0 - 1, o.z + 1);
    this.strip(blocks, ox, oz, tx - 1, -20, -1, 1);
  }

  /** A strip of gravel over the rectangle [x0..x1] x [z0..z1]: whatever the land is there, with the trees cleared. */
  private strip(blocks: Uint16Array, ox: number, oz: number, x0: number, x1: number, z0: number, z1: number): void {
    if (ox + CHUNK_SIZE <= x0 || ox > x1 || oz + CHUNK_SIZE <= z0 || oz > z1) return;
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const wz = oz + lz;
      if (wz < z0 || wz > z1) continue;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = ox + lx;
        if (wx < x0 || wx > x1) continue;
        let y = WORLD_HEIGHT - 1;
        for (; y > 0; y--) {
          const id = blocks[blockIndex(lx, y, lz)];
          if (id === B.AIR || WOODY.has(id)) continue;
          if (IS_LIQUID[id]) y = 0;
          else if (!IS_SOLID[id]) continue;
          break;
        }
        if (y <= 0) continue;
        blocks[blockIndex(lx, y, lz)] = hash2(this.seed + 41, wx, wz) < 0.12 ? B.COBBLE : B.GRAVEL;
        for (let k = y + 1; k <= Math.min(WORLD_HEIGHT - 1, y + 9); k++) blocks[blockIndex(lx, k, lz)] = B.AIR;
      }
    }
  }

  private write(blocks: Uint16Array, op: Op, ox: number, oz: number): void {
    const x0 = Math.max(op.x0, ox);
    const x1 = Math.min(op.x1, ox + CHUNK_SIZE - 1);
    const z0 = Math.max(op.z0, oz);
    const z1 = Math.min(op.z1, oz + CHUNK_SIZE - 1);
    const y0 = Math.max(op.y0, 1);
    const y1 = Math.min(op.y1, WORLD_HEIGHT - 1);
    if (x0 > x1 || z0 > z1 || y0 > y1) return;
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const i = blockIndex(x - ox, y, z - oz);
          if (blocks[i] === B.BEDROCK) continue;
          if (op.mode === 'solid' && !IS_SOLID[blocks[i]]) continue;
          if (op.mode === 'fill' && IS_SOLID[blocks[i]]) continue;
          blocks[i] = op.id;
        }
      }
    }
  }

  // ---- plans ------------------------------------------------------------------------------------

  private box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number, mode: OpMode = 'set'): void {
    const op: Op = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), id, mode };
    for (let cz = Math.floor(op.z0 / CHUNK_SIZE); cz <= Math.floor(op.z1 / CHUNK_SIZE); cz++) {
      for (let cx = Math.floor(op.x0 / CHUNK_SIZE); cx <= Math.floor(op.x1 / CHUNK_SIZE); cx++) {
        const k = `${cx},${cz}`;
        let list = this.ops.get(k);
        if (!list) this.ops.set(k, (list = []));
        list.push(op);
      }
    }
  }

  private vox(base: number): (x: number, dy: number, z: number, id: number) => void {
    return (x, dy, z, id) => {
      const k = chunkOf(x, z);
      let list = this.voxels.get(k);
      if (!list) this.voxels.set(k, (list = []));
      list.push(x, base + dy, z, id);
    };
  }

  /** A lot whose door faces `front` (a direction index), over the rectangle [x0..x1] x [z0..z1]. */
  private lot(x0: number, z0: number, x1: number, z1: number, front: number, put: (x: number, dy: number, z: number, id: number) => void): Lot {
    const jDir = front ^ 1;
    const iDir = front < 2 ? 2 : 0;
    const [ix, iz] = DIRS[iDir];
    const [jx, jz] = DIRS[jDir];
    const w = ix !== 0 ? x1 - x0 + 1 : z1 - z0 + 1;
    const d = jx !== 0 ? x1 - x0 + 1 : z1 - z0 + 1;
    const ox = ix > 0 || jx > 0 ? x0 : x1;
    const oz = iz > 0 || jz > 0 ? z0 : z1;
    return new Lot(w, d, iDir, jDir, (i, j) => [ox + ix * i + jx * j, oz + iz * i + jz * j], put);
  }

  private pave(x0: number, z0: number, x1: number, z1: number, block: number | (() => number)): void {
    for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.paint.set(key(x, z), typeof block === 'number' ? block : block());
    }
  }

  /** The wheel's pedestal, with the air above it clear for the wheel, and a terminal stone for each betting spot. */
  private placeWheels(put: (x: number, dy: number, z: number, id: number) => void, asset: { x: number; z: number }, spots: readonly { x: number; z: number }[]): void {
    for (let dy = 1; dy <= 6; dy++) put(asset.x, dy, asset.z, B.AIR);
    for (const s of spots) {
      put(s.x, 0, s.z, B.COBBLE);
      put(s.x, 1, s.z, WHEEL_STONE);
      put(s.x, 2, s.z, B.AIR);
      put(s.x, 3, s.z, B.AIR);
    }
  }

  /**
   * A wheel court, in the manner of the training yard: a cobblestone rim round a floor of two sandstones, a fence with a three-block gate
   * and a gravel path to the street, posts with torches at the corners and the gate, and a red carpet from the gate to the middle stone.
   * The wheel stands at the back with the three betting stones in front of it (see `courtWheel`). `put` and `pv` share one frame.
   */
  private buildWheelCourt(put: Put, c: WheelCourt): void {
    const { x0, z0, x1, z1, gate, gateAt } = c;
    const wheel = courtWheel(c);
    const stones = courtTerminals(c);
    const cx = wheel.x;
    // The ground is laid by the court itself (a made place's own blocks go over the land), and what grew on it goes.
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const rim = x === x0 || x === x1 || z === z0 || z === z1;
        put(x, 0, z, rim ? B.COBBLE : (x + z) % 2 === 0 ? B.SANDSTONE : B.CHISELED_SANDSTONE);
        for (let dy = 1; dy <= 7; dy++) put(x, dy, z, B.AIR);
      }
    }
    for (let z = c.path.z0; z <= c.path.z1; z++) for (let x = c.path.x0; x <= c.path.x1; x++) put(x, 0, z, B.GRAVEL);
    // The red carpet runs in from the gate to the front of the middle stone.
    const front = stones[1].z - 1;
    if (gate === 'n') {
      for (let z = z0; z <= front; z++) put(gateAt, 0, z, woolId(14));
    } else {
      for (let x = x0; x <= cx; x++) put(x, 0, gateAt, woolId(14));
      for (let z = gateAt; z <= front; z++) put(cx, 0, z, woolId(14));
    }
    const posts: [number, number][] = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]];
    if (gate === 'n') posts.push([gateAt - 2, z0], [gateAt + 2, z0]);
    else posts.push([x0, gateAt - 2], [x0, gateAt + 2]);
    const isPost = (x: number, z: number): boolean => posts.some(([px, pz]) => px === x && pz === z);
    const fence = (x: number, z: number): void => {
      if (isPost(x, z)) return;
      if (gate === 'n' && z === z0 && Math.abs(x - gateAt) <= 1) return;
      if (gate === 'w' && x === x0 && Math.abs(z - gateAt) <= 1) return;
      put(x, 1, z, B.FENCE);
    };
    for (let x = x0; x <= x1; x++) {
      fence(x, z0);
      fence(x, z1);
    }
    for (let z = z0; z <= z1; z++) {
      fence(x0, z);
      fence(x1, z);
    }
    for (const [x, z] of posts) {
      for (let y = 1; y <= 3; y++) put(x, y, z, B.LOG);
      put(x, 4, z, B.TORCH);
    }
    this.placeWheels(put, wheel, stones);
  }
  /**
   * A workshop: eight benches in a row (crafting tables and furnaces, see `WORKSHOP_BENCH`) under a plank roof on four posts, on a cobblestone pad
   * with a gravel path to the road. Every village and town has one, so the quests never ask anybody to make a table or a furnace of their own.
   * (`put` and `pv` are in the same frame as the spot: the plaza's middle, or the world's origin for Dawnwatch.)
   */
  private workshop(w: WorkshopSpot, put: Put, pv: (x0: number, z0: number, x1: number, z1: number, b: number) => void): void {
    const { x0, zb, dir } = w;
    const zf = zb + dir * 2;
    const zlo = Math.min(zb, zf);
    const zhi = Math.max(zb, zf);
    pv(x0 - 1, zlo, x0 + 8, zhi, B.COBBLE);
    const toRoad = w.road ?? (dir > 0 ? -2 : 2);
    const pathZ0 = Math.min(zf + dir, toRoad);
    const pathZ1 = Math.max(zf + dir, toRoad);
    pv(x0 + 3, pathZ0, x0 + 3, pathZ1, B.GRAVEL);
    // The ground of a made place is laid by the place itself, which comes first: the pad and the path go over it, and what grew on the pad goes.
    for (let z = zlo; z <= zhi; z++) {
      for (let x = x0 - 1; x <= x0 + 8; x++) {
        put(x, 0, z, B.COBBLE);
        for (let dy = 1; dy <= 5; dy++) put(x, dy, z, B.AIR);
      }
    }
    for (let z = pathZ0; z <= pathZ1; z++) put(x0 + 3, 0, z, B.GRAVEL);
    WORKSHOP_BENCH.forEach((kind, i) => put(x0 + i, 1, zb, kind === 'table' ? B.CRAFTING_TABLE : B.FURNACE));
    for (const x of [x0, x0 + 7]) {
      for (let dy = 2; dy <= 3; dy++) put(x, dy, zb, B.FENCE);
      for (let dy = 1; dy <= 3; dy++) put(x, dy, zf, B.FENCE);
    }
    for (let z = zlo; z <= zhi; z++) for (let x = x0 - 1; x <= x0 + 8; x++) put(x, 4, z, B.PLANKS);
    for (const x of [x0 - 1, x0 + 8]) for (const z of [zlo, zhi]) put(x, 5, z, B.TORCH);
  }

  /**
   * The training yard: a sandstone floor inside a fence, a gate on the south side that opens on a gravel path down to the
   * road, and posts with torches at the corners and the gate. Coloured wool on the floor and on the path marks 5, 10 and
   * 15 blocks from the dummies, to try the reach of a bow or a spell.
   */
  private buildYard(put: (x: number, dy: number, z: number, id: number) => void): void {
    const { x0, z0, x1, z1 } = YARD;
    const cx = Math.floor((x0 + x1) / 2);
    this.pave(x0, z0, x1, z1, B.COBBLE);
    this.pave(x0 + 1, z0 + 1, x1 - 1, z1 - 1, B.SANDSTONE);
    this.pave(cx, z1 + 1, cx, -2, B.GRAVEL);
    const posts = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [cx - 2, z1], [cx + 2, z1]];
    const isPost = (x: number, z: number): boolean => posts.some(([px, pz]) => px === x && pz === z);
    const fence = (x: number, z: number): void => {
      if (!isPost(x, z)) put(x, 1, z, B.FENCE);
    };
    for (let x = x0; x <= x1; x++) {
      fence(x, z0);
      if (Math.abs(x - cx) > 1) fence(x, z1);
    }
    for (let z = z0; z <= z1; z++) {
      fence(x0, z);
      fence(x1, z);
    }
    for (const [x, z] of posts) {
      for (let y = 1; y <= 3; y++) put(x, y, z, B.LOG);
      put(x, 4, z, B.TORCH);
    }    // How far from the dummies (they stand on z = -19.5): a stripe of wool across the floor, then on the path.
    const row = DUMMY_SPOTS[0].z;
    const mark = (d: number, color: number): void => {
      const z = Math.floor(row + d);
      const wide = z < z1;
      for (let x = wide ? cx - 1 : cx; x <= (wide ? cx + 1 : cx); x++) this.paint.set(key(x, z), woolId(color));
      if (!wide) {
        put(cx - 1, 1, z, B.FENCE);
        put(cx - 1, 2, z, woolId(color));
      }
    };
    mark(5, 4);
    mark(10, 5);
    mark(15, 14);
  }

  // ---- the Undercroft ---------------------------------------------------------------------------

  // ---- the outposts, the vaults and the clearing -------------------------------------------------

  /** Is the block inside this wheel court (its fence included)? */
  private inCourt(c: WheelCourt, x: number, z: number): boolean {
    return x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1;
  }

  /** Is the block inside this plot's square, widened by `margin`? */
  private inPlot(p: Plot, x: number, z: number, margin = 0): boolean {
    return x >= p.cx - p.half - margin && x < p.cx + p.half + margin && z >= p.cz - p.half - margin && z < p.cz + p.half + margin;
  }

  /** Is this (block x, y, z) in the chamber of a vault, or on its ramp, under the ground? */
  private inVault(v: VaultDef, bx: number, y: number, bz: number): boolean {
    const g = this.vaultY.get(v.id) ?? 0;
    const dx = bx - v.x;
    const dz = bz - v.z;
    const inside = (Math.abs(dx) <= 8 && dz >= 0 && dz <= 11) || (Math.abs(dx) <= 2 && dz >= -11 && dz < 0);
    return inside && y < g - 2;
  }

  /** The town wheels and the terminals that bet on them. Ashbrook and the other outposts have none. */
  override wheelTables(): WheelTableDef[] {
    const high = outpostById('highmarket');
    const gy = high ? (this.outpostY.get(high.id) ?? this.hubY) : this.hubY;
    return [
      {
        id: 'dawnwatch',
        x: courtWheel(DAWNWATCH_COURT).x,
        y: this.hubY + 1,
        z: courtWheel(DAWNWATCH_COURT).z,
        terminals: courtTerminals(DAWNWATCH_COURT).map((s) => ({ x: s.x, y: this.hubY + 1, z: s.z })),
      },
      ...(high
        ? [{
            id: 'highmarket',
            x: high.x + courtWheel(HIGHMARKET_COURT).x,
            y: gy + 1,
            z: high.z + courtWheel(HIGHMARKET_COURT).z,
            terminals: courtTerminals(HIGHMARKET_COURT).map((s) => ({ x: high.x + s.x, y: gy + 1, z: high.z + s.z })),
          }]
        : []),
    ];
  }

  /** The betting stones of the town wheels. */
  wheelStones(): { x: number; y: number; z: number }[] {
    return this.wheelTables().flatMap((t) => t.terminals);
  }

  /** The height of the ground (the block under your feet) at an outpost or a vault, or null. */
  groundAt(id: string): number | null {
    return id === 'clearing' ? this.clearingY : (this.outpostY.get(id) ?? this.vaultY.get(id) ?? null);
  }

  /** Sets a made place down: `draw` writes its blocks into a scratch world that stands on `ground`, and the generator lays them over the chunks it makes. */
  private stamp(ground: number, draw: (w: StampWorld) => void): StampWorld {
    const w = new StampWorld(ground);
    draw(w);
    w.each((x, y, z, id) => {
      if (y < 1 || y >= WORLD_HEIGHT) return;
      const k = chunkOf(x, z);
      let list = this.voxels.get(k);
      if (!list) this.voxels.set(k, (list = []));
      list.push(x, y, z, id);
    });
    return w;
  }

  /**
   * Every made place of the land is one of the builds of the game: Dawnwatch and Greykeep are the Survival Castle 2 (one in the middle of
   * the world, with the Landing and the training yard beside it, one at the south-east corner), Ashbrook is Pale Town with its Undercroft, the
   * four other outposts are the Small Village and the dungeon's way in is the Ancient Portal. Each is drawn so that the middle of its plan is
   * the middle of its plot. The vaults and the clearing stay as they were.
   */
  private buildPlaces(): void {
    const hub = this.hubY;
    // The castle: its front (the porch and the path) faces south, where the Landing is.
    this.stamp(hub, (w) => placeSurvivalCastle2(w, CASTLE_ANCHOR.x, hub, CASTLE_ANCHOR.z, 3));
    const hubPut = this.vox(hub);
    // The Landing: stone brick with a border of cobblestone.
    for (let z = SPAWN_Z0; z < SPAWN_Z0 + SPAWN_SIZE; z++) {
      for (let x = SPAWN_X0; x < SPAWN_X0 + SPAWN_SIZE; x++) {
        const edge = x === SPAWN_X0 || x === SPAWN_X0 + SPAWN_SIZE - 1 || z === SPAWN_Z0 || z === SPAWN_Z0 + SPAWN_SIZE - 1;
        this.paint.set(key(x, z), edge ? B.COBBLE : (x + z) % 2 === 0 ? B.STONE_BRICKS : B.STONE);
      }
    }
    for (const [x, z] of [[SPAWN_X0 - 1, SPAWN_Z0 - 1], [SPAWN_X0 + SPAWN_SIZE, SPAWN_Z0 - 1], [SPAWN_X0 - 1, SPAWN_Z0 + SPAWN_SIZE], [SPAWN_X0 + SPAWN_SIZE, SPAWN_Z0 + SPAWN_SIZE]]) lampPost(hubPut, x, z);
    this.buildYard(hubPut);
    this.workshop(WORKSHOPS.dawnwatch, hubPut, (x0, z0, x1, z1, b) => this.pave(x0, z0, x1, z1, b));
    this.buildWheelCourt(hubPut, DAWNWATCH_COURT);
    drawTown(hubPut);

    for (const o of OUTPOSTS) {
      const g = this.outpostY.get(o.id) ?? hub;
      const base = this.vox(g);
      const put: Put = (x, dy, z, id) => base(o.x + x, dy, o.z + z, id);
      const pv = (x0: number, z0: number, x1: number, z1: number, b: number | (() => number)): void => this.pave(o.x + x0, o.z + z0, o.x + x1, o.z + z1, b);
      if (o.id === 'ashbrook') {
        // Pale Town: the plaza (the middle of the plan) is the middle of the plot, and the Undercroft lies under its north-west.
        const w = this.stamp(g, (sw) => placePaleTown(sw, o.x, g, o.z + PALE_TOWN_AHEAD, 3));
        this.greens = this.plazaCells(w, g, o.x, o.z);
      } else if (o.id === 'greykeep') {
        this.stamp(g, (w) => placeSurvivalCastle2(w, o.x + CASTLE_ANCHOR.x, g, o.z + CASTLE_ANCHOR.z, 3));
      } else {
        this.stamp(g, (w) => placeSmallVillage(w, o.x + VILLAGE_ANCHOR.x, g, o.z + VILLAGE_ANCHOR.z, 3));
      }
      this.workshop(WORKSHOPS[o.id], put, pv);
      if (o.id === 'highmarket') this.buildWheelCourt(put, HIGHMARKET_COURT);
    }

    // The Ancient Portal across the end of the road: its frame stands on x = DUNGEON_X.
    this.stamp(this.ruinY, (w) => placeAncientPortal(w, DUNGEON_X + PORTAL_ANCHOR.x, this.ruinY, DUNGEON_Z + PORTAL_ANCHOR.z, 0));

    for (const v of VAULTS) this.buildVault(v);
    this.buildClearing();
  }

  /** The free, open blocks of the plaza (and the streets round it) of Pale Town, nearest the middle first: where somebody who falls, or arrives without a story, is put back on their feet. */
  private plazaCells(w: StampWorld, g: number, cx: number, cz: number): { x: number; z: number }[] {
    const out: { x: number; z: number; d: number }[] = [];
    for (let dz = -20; dz <= 20; dz++) {
      for (let dx = -26; dx <= 26; dx++) {
        const x = cx + dx;
        const z = cz + dz;
        let open = true;
        for (let nz = -1; nz <= 1 && open; nz++) for (let nx = -1; nx <= 1 && open; nx++) for (let y = g + 1; y <= g + 2 && open; y++) if (w.getBlock(x + nx, y, z + nz) !== B.AIR) open = false;
        const ground = w.getBlock(x, g, z);
        if (open && ground !== B.GRASS && IS_SOLID[ground] === 1) out.push({ x, z, d: Math.hypot(dx, dz) });
      }
    }
    out.sort((a, b) => a.d - b.d || a.z - b.z || a.x - b.x);
    return out.slice(0, 144).map(({ x, z }) => ({ x, z }));
  }

  /**
   * A vault: a chamber cut in the rock under a levelled square, with a ramp down to it from the square's north side, two cages that keep
   * making monsters while someone is near, a chest and an altar at the back. Flooded (the Reed Grotto), dry and sandy (the Sand Crypt), or ice.
   */
  private buildVault(v: VaultDef): void {
    const g = this.vaultY.get(v.id) ?? this.hubY;
    const { x: vx, z: vz } = v;
    const wall = v.theme === 'crypt' ? B.SANDSTONE : v.theme === 'frozen' ? B.PACKED_ICE : B.STONE_BRICKS;
    const pillar = v.theme === 'crypt' ? B.CHISELED_SANDSTONE : v.theme === 'frozen' ? B.ICE : B.MOSSY_COBBLE;
    const floorAt = (x: number, z: number): number => {
      const r = hash2(this.seed + 130, x, z);
      if (v.theme === 'crypt') return (x + z) % 2 === 0 ? B.SANDSTONE : B.CHISELED_SANDSTONE;
      if (v.theme === 'frozen') return r < 0.5 ? B.PACKED_ICE : B.STONE_BRICKS;
      return r < 0.4 ? B.MOSSY_COBBLE : r < 0.7 ? B.COBBLE : B.STONE_BRICKS;
    };
    // Rock all round (it closes any cave of the land that the cut would open), then the walls, floor and roof, then the air.
    this.box(vx - 9, g - 14, vz - 1, vx + 9, g - 1, vz + 12, B.STONE, 'fill');
    this.box(vx - 8, g - 12, vz, vx + 8, g - 5, vz + 11, wall);
    this.box(vx - 7, g - 11, vz + 1, vx + 7, g - 7, vz + 10, B.AIR);
    for (let z = vz + 1; z <= vz + 10; z++) for (let x = vx - 7; x <= vx + 7; x++) this.box(x, g - 12, z, x, g - 12, z, floorAt(x, z));
    // The ramp: three wide, a stair step for every block, walled in stone brick, four blocks of headroom.
    for (let k = 0; k <= 11; k++) {
      const z = vz - 11 + k;
      const y = g - k;
      this.box(vx - 2, y - 1, z, vx + 2, y - 1, z, B.STONE, 'fill');
      this.box(vx - 2, y, z, vx - 2, g, z, B.STONE_BRICKS);
      this.box(vx + 2, y, z, vx + 2, g, z, B.STONE_BRICKS);
      this.box(vx - 1, y + 1, z, vx + 1, y + 4, z, B.AIR);
      this.box(vx - 1, y, z, vx + 1, y, z, stairId(4, false, 3));
    }
    // The gatehouse over the top of the ramp, with its forecourt (see `placeVaultGate`): the generator lays it under the ops, which cut the ramp's air through it.
    this.stamp(g, (w) => placeVaultGate(w, vx, g, vz - 11, v.theme === 'crypt' ? 'crypt' : v.theme === 'frozen' ? 'frozen' : 'flooded'));

    // Pillars with a torch on each, and what the place is: a black pool with a causeway, a row of tombs, or ice.
    for (const px of [vx - 7, vx + 7]) {
      for (const pz of [vz + 2, vz + 9]) {
        this.box(px, g - 11, pz, px, g - 8, pz, pillar);
        this.box(px, g - 7, pz, px, g - 7, pz, B.TORCH);
      }
    }
    if (v.theme === 'flooded') {
      this.box(vx - 5, g - 13, vz + 4, vx + 5, g - 12, vz + 7, B.WATER);
      this.box(vx - 1, g - 12, vz + 4, vx + 1, g - 12, vz + 7, B.STONE_BRICKS);
      for (let z = vz + 4; z <= vz + 7; z++) for (let x = vx - 5; x <= vx + 5; x++) if (Math.abs(x - vx) > 1 && hash2(this.seed + 131, x, z) < 0.25) this.box(x, g - 11, z, x, g - 11, z, B.LILY_PAD);
    } else {
      for (const side of [-1, 1]) {
        for (const tz of [vz + 3, vz + 7]) {
          const x0 = vx + side * 4;
          const x1 = vx + side * 6;
          this.box(x0, g - 11, tz, x1, g - 11, tz, wall);
          if (v.theme === 'crypt') this.box(x0, g - 10, tz, x1, g - 10, tz, B.CHISELED_SANDSTONE, 'set');
          else this.box(x0 + (side < 0 ? 1 : 0), g - 10, tz, x1 - (side > 0 ? 1 : 0), g - 10, tz, B.ICE);
        }
      }
    }
    // The altar at the back, and a chest.
    this.box(vx - 1, g - 11, vz + 9, vx + 1, g - 11, vz + 9, B.OBSIDIAN);
    this.box(vx, g - 10, vz + 9, vx, g - 10, vz + 9, B.GLOWSTONE);
    const cy = g - 11;
    this.box(vx + 5, cy, vz + 10, vx + 5, cy, vz + 10, chestId(3, 0));
    this.chests.set(`${vx + 5},${cy},${vz + 10}`, 'ruin');
    // The cages.
    v.mobs.forEach((kind, i) => {
      const sx = vx + (i === 0 ? -5 : 5);
      const sz = vz + 5;
      this.box(sx, g - 11, sz, sx, g - 11, sz, B.SPAWNER);
      this.vaultSpawners.set(`${sx},${g - 11},${sz}`, kind);
    });
  }

  /** The clearing in the woods: a ring of mossy stones round a cold fire pit, on bare earth. */
  private buildClearing(): void {
    const base = this.vox(this.clearingY);
    const { x: cx, z: cz, r } = CLEARING;
    for (let z = -r; z <= r; z++) {
      for (let x = -r; x <= r; x++) {
        const d = Math.hypot(x + 0.5, z + 0.5);
        const roll = hash2(this.seed + 140, cx + x, cz + z);
        if (d <= r - 1) this.paint.set(key(cx + x, cz + z), d < 2.4 ? B.GRAVEL : roll < 0.5 ? B.COARSE_DIRT : B.PODZOL);
        if (d >= 6.6 && d <= 7.6 && roll < 0.6) base(cx + x, 1, cz + z, B.MOSSY_COBBLE);
        if (d >= 1.2 && d <= 1.9) base(cx + x, 1, cz + z, B.COBBLE);
      }
    }
    for (const [x, z] of [[7, 0], [-7, 0], [0, 7], [0, -7]]) {
      base(cx + x, 1, cz + z, B.MOSSY_COBBLE);
      base(cx + x, 2, cz + z, B.TORCH);
    }
    for (let x = -4; x <= -2; x++) base(cx + x, 1, cz + 4, B.LOG);
  }
}
