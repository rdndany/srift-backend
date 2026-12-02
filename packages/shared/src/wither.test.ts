import { describe, expect, it } from 'vitest';
import {
  B,
  BEACON,
  BLOCKS,
  BLOCK_COUNT,
  DIAMOND_BLOCK,
  EMERALD_BLOCK,
  GOLD_BLOCK,
  GameSession,
  HeadlessWorld,
  I,
  IRON_BLOCK,
  MOBS,
  MobManager,
  MobSpawner,
  RECIPES,
  SOUL_SAND,
  WIGHT_SKULL,
  WITHER_ARMOR_AT,
  WITHER_AWAKEN,
  WITHER_AWAKEN_BLAST,
  WITHER_LONELY_SECONDS,
  WITHER_NOVA_DAMAGE,
  WITHER_STAR_CHANCE,
  WIGHT_SKULL_CHANCE,
  WorldGenerator,
  allowedChoice,
  beaconColor,
  beaconLevel,
  beaconPower,
  beaconRange,
  beaconSeconds,
  findWitherBuild,
  findWitherBuildNear,
  getItem,
  isBeaconBase,
  isInteractive,
  makeStack,
  mobLevel,
  mobTier,
  mulberry32,
  parseSessionMessage,
  primaryOptions,
  pyramidLevel,
  secondaryOptions,
  type InputFrame,
  type MobEnv,
  type MobEvents,
  type SessionEvent,
} from './index';
import { BlockEntities } from './blockEntities';
import type { MobTier } from './mobTier';

const FLOOR = 100;
const CX = 8;
const CZ = 8;

function make(mode: 'survival' | 'creative' = 'creative') {
  const generator = new WorldGenerator(1337);
  const world = new HeadlessWorld(generator);
  for (let x = CX - 14; x <= CX + 14; x++)
    for (let z = CZ - 14; z <= CZ + 14; z++) {
      for (let y = FLOOR + 1; y < FLOOR + 40; y++) world.setBlock(x, y, z, B.AIR);
      world.setBlock(x, FLOOR, z, B.STONE);
    }
  const s = new GameSession({ seed: 1337, world, generator, naturalSpawning: false, rand: mulberry32(7), mode });
  s.finishLoading();
  s.teleport(CX + 0.5, FLOOR + 1, CZ + 0.5, 0, 0);
  return { s, world };
}

const fxLeft = (p: GameSession, k: string): number => p.potionFx.get(k as never)?.left ?? 0;
const fxPower = (p: GameSession, k: string): number => p.potionFx.get(k as never)?.power ?? 0;
const frame = (): InputFrame => ({ t: 'frame', dt: 1 / 20, locked: true, yaw: 0, pitch: 0, forward: 0, strafe: 0, jump: false, sprint: false, sneak: false, left: false, right: false });

/** The Wither's T at (x, y, z) (the foot of the stem), along x or along z. */
function buildT(world: HeadlessWorld, x: number, y: number, z: number, along: 'x' | 'z' = 'x', skulls = 3): void {
  const [ax, az] = along === 'x' ? [1, 0] : [0, 1];
  world.setBlock(x, y, z, SOUL_SAND);
  for (let k = -1; k <= 1; k++) {
    world.setBlock(x + k * ax, y + 1, z + k * az, SOUL_SAND);
    if (k + 1 < skulls) world.setBlock(x + k * ax, y + 2, z + k * az, WIGHT_SKULL);
  }
}

// ---- the blocks and items ---------------------------------------------------------------------------------------------------

describe('the new blocks and items', () => {
  it('have ids of their own, inside the block table, and tiles the terrain shader can read', () => {
    const ids = [SOUL_SAND, WIGHT_SKULL, BEACON, IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, EMERALD_BLOCK];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toBeGreaterThan(3203);
      expect(id).toBeLessThan(BLOCK_COUNT);
      expect(BLOCKS[id].name.length).toBeGreaterThan(0);
    }
    // (a tile of 1000 or more is read as leaf fuzz: no block may use one)
    for (const b of BLOCKS) if (b && b.id !== 0) for (const t of [b.tiles.top, b.tiles.bottom, b.tiles.side]) expect(t).toBeLessThan(1000);
    expect(I.NETHER_STAR).not.toBe(I.SOUL_DUST);
    expect(getItem(I.NETHER_STAR).name).toBe('nether_star');
    expect(getItem(WIGHT_SKULL).block).toBe(WIGHT_SKULL);
    expect(BLOCKS[WIGHT_SKULL].shape).toBe('skull');
    expect(BLOCKS[BEACON].light).toBe(15);
    expect(isInteractive(BEACON)).toBe(true);
    for (const id of [IRON_BLOCK, GOLD_BLOCK, DIAMOND_BLOCK, EMERALD_BLOCK]) expect(isBeaconBase(id)).toBe(true);
    expect(isBeaconBase(B.STONE)).toBe(false);
  });

  it('are made: soul sand from sand and soul dust, the beacon round a nether star, the metal blocks from nine', () => {
    const has = (result: number, test: (r: (typeof RECIPES)[number]) => boolean) => RECIPES.some((r) => r.result.id === result && test(r));
    expect(has(SOUL_SAND, (r) => !!r.shapeless && r.shapeless.includes(B.SAND) && r.shapeless.includes(I.SOUL_DUST))).toBe(true);
    expect(has(BEACON, (r) => !!r.key && Object.values(r.key).includes(I.NETHER_STAR) && Object.values(r.key).includes(B.OBSIDIAN) && Object.values(r.key).includes(B.GLASS))).toBe(true);
    for (const [block, ingot] of [[IRON_BLOCK, I.IRON_INGOT], [GOLD_BLOCK, I.GOLD_INGOT], [DIAMOND_BLOCK, I.DIAMOND], [EMERALD_BLOCK, I.EMERALD]] as const) {
      expect(has(block, (r) => !!r.key && Object.values(r.key).every((v) => v === ingot))).toBe(true);
      expect(has(ingot, (r) => !!r.shapeless && r.shapeless.length === 1 && r.shapeless[0] === block)).toBe(true);
    }
  });
});

// ---- the crypt wight and the Wither as monsters --------------------------------------------------------------------------------

describe('the crypt wight', () => {
  it('is a hostile cave monster that leaves soul dust and, a third of the time, a skull', () => {
    const d = MOBS.crypt_wight;
    expect(d.hostile).toBe(true);
    expect(d.boss).toBeUndefined();
    expect(mobLevel('crypt_wight')).toBeGreaterThan(8);
    const rand = mulberry32(5);
    let dust = 0;
    let skulls = 0;
    const n = 2000;
    for (let i = 0; i < n; i++) {
      const drops = d.drops(rand);
      dust += drops.filter((x) => x.id === I.SOUL_DUST).reduce((a, x) => a + x.count, 0);
      skulls += drops.filter((x) => x.id === WIGHT_SKULL).reduce((a, x) => a + x.count, 0);
      expect(drops.some((x) => x.id === I.SOUL_DUST)).toBe(true);
    }
    expect(dust).toBeGreaterThanOrEqual(n);
    expect(skulls / n).toBeGreaterThan(WIGHT_SKULL_CHANCE - 0.05);
    expect(skulls / n).toBeLessThan(WIGHT_SKULL_CHANCE + 0.05);
  });

  it('is born only deep in the rock of a cave, and never near the surface', () => {
    const born = (floorY: number): Record<string, number> => {
      // A wide, dark cave: stone round it, a floor at floorY and a roof six cells above.
      const world = { getBlock: (_x: number, y: number, _z: number) => (y <= floorY - 1 || y >= floorY + 6 ? B.STONE : B.AIR) };
      const rand = mulberry32(floorY);
      const mgr = new MobManager(rand);
      const spawner = new MobSpawner();
      const seen: Record<string, number> = {};
      for (let i = 0; i < 4000; i++) {
        for (const m of spawner.update(1, mgr, { world, player: { x: 0.5, y: floorY, z: 0.5 }, daylight: 0, rand })) seen[m.kind] = (seen[m.kind] ?? 0) + 1;
        mgr.mobs.length = 0;
      }
      return seen;
    };
    expect(born(30).crypt_wight ?? 0).toBeGreaterThan(0);
    expect(born(30).zombie).toBeGreaterThan(0);
    expect(born(75).crypt_wight ?? 0).toBe(0);
    // and no monster of the day's surface is one of them either
    const surface = { getBlock: (_x: number, y: number, _z: number) => (y < 60 ? B.STONE : y === 60 ? B.GRASS : B.AIR) };
    const rand = mulberry32(3);
    const mgr = new MobManager(rand);
    const spawner = new MobSpawner();
    for (let i = 0; i < 2000; i++) {
      for (const m of spawner.update(1, mgr, { world: surface, player: { x: 0.5, y: 61, z: 0.5 }, daylight: 0, rand })) expect(m.kind).not.toBe('crypt_wight');
      mgr.mobs.length = 0;
    }
  });
});
describe('the Wither', () => {
  const flat = { getBlock: (_x: number, y: number, _z: number) => (y < 0 ? B.STONE : y === 0 ? B.GRASS : B.AIR) };
  type Log = { explodes: { x: number; y: number; z: number; radius: number; harm: number | undefined }[]; hits: { amount: number; source: string; effect: unknown }[]; drops: number[]; shoots: number; fx: string[] };
  const setup = (playerAt: { x: number; y: number; z: number }) => {
    const rand = mulberry32(21);
    const player = { ...playerAt, alive: true, invulnerable: false };
    const env: MobEnv = { world: flat, player, daylight: 0.5, rand };
    const log: Log = { explodes: [], hits: [], drops: [], shoots: 0, fx: [] };
    const events: MobEvents = {
      hurtPlayer: (amount, _kx, _kz, source, _t, effect) => log.hits.push({ amount, source, effect }),
      explode: (x, y, z, radius, _source, harm) => log.explodes.push({ x, y, z, radius, harm }),
      sound: (kind) => {
        if (kind === 'shoot') log.shoots++;
      },
      fx: (kind) => log.fx.push(kind),
      drop: (d) => log.drops.push(d.id),
    };
    const mgr = new MobManager(rand);
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 20; i++) mgr.update(1 / 20, env, events);
    };
    return { mgr, env, events, log, player, run };
  };

  it('is a flying boss with a great deal of health, and a fixed place among the epic monsters', () => {
    const d = MOBS.wither;
    expect(d.boss).toBe(true);
    expect(d.flying).toBe(true);
    expect(d.fireImmune).toBe(true);
    expect(d.health).toBeGreaterThanOrEqual(200);
    expect(mobTier('wither')).toBe('epic' satisfies MobTier);
    expect(mobLevel('wither')).toBe(20);
  });

  it('leaves a nether star about nine times in ten, and nothing else', () => {
    const rand = mulberry32(1);
    let stars = 0;
    for (let i = 0; i < 4000; i++) {
      const drops = MOBS.wither.drops(rand);
      expect(drops.every((x) => x.id === I.NETHER_STAR && x.count === 1)).toBe(true);
      stars += drops.length;
    }
    expect(WITHER_STAR_CHANCE).toBeGreaterThanOrEqual(0.8);
    expect(stars / 4000).toBeGreaterThan(WITHER_STAR_CHANCE - 0.03);
    expect(stars / 4000).toBeLessThan(WITHER_STAR_CHANCE + 0.03);
  });

  it('rises first, unhurt, growing from a third of its health to all of it, ending in a blast', () => {
    const { mgr, events, log, run } = setup({ x: 20.5, y: 1, z: 0.5 });
    const w = mgr.spawn('wither', 0.5, 5, 0.5);
    run(1);
    expect(w.awakening).toBe(true);
    expect(w.health).toBeLessThan(w.maxHealth * 0.5);
    const early = w.health;
    // nothing hurts it while it rises
    mgr.damage(w, 1e6, 1, 0, events, true, false, true);
    expect(w.dead).toBe(false);
    run(WITHER_AWAKEN / 2);
    expect(w.health).toBeGreaterThan(early);
    expect(log.explodes.filter((e) => e.radius === WITHER_AWAKEN_BLAST)).toHaveLength(0);
    run(WITHER_AWAKEN / 2 + 1);
    expect(w.awakening).toBe(false);
    expect(w.health).toBe(w.maxHealth);
    expect(w.ward).toBe(0);
    const blast = log.explodes.filter((e) => e.radius === WITHER_AWAKEN_BLAST);
    expect(blast).toHaveLength(1);
    expect(blast[0].harm).toBeGreaterThan(0);
    // and now it can be hurt, and killed
    mgr.damage(w, 1e6, 1, 0, events, true, false, true);
    expect(w.dead).toBe(true);
  });

  it('throws skulls that explode where they land, and the blast hurts less than a creeper', () => {
    const { mgr, log, run } = setup({ x: 14.5, y: 1, z: 0.5 });
    const w = mgr.spawn('wither', 0.5, 4, 0.5);
    run(WITHER_AWAKEN + 12);
    expect(log.shoots).toBeGreaterThan(3);
    const blasts = log.explodes.filter((e) => e.radius !== WITHER_AWAKEN_BLAST && (e.harm ?? 1) > 0);
    expect(blasts.length).toBeGreaterThan(0);
    for (const b of blasts) expect(b.harm).toBeLessThan(1);
    // the skulls carry the wither's name and its effect
    expect(log.hits.every((h) => h.source === 'wither' && h.effect === 'wither')).toBe(true);
    expect(w.dead).toBe(false);
  });

  it('cuts its way through the ground and walls round it, quietly, outside of any blast on a player', () => {
    const { mgr, log, run } = setup({ x: 14.5, y: 1, z: 0.5 });
    mgr.spawn('wither', 0.5, 4, 0.5);
    run(WITHER_AWAKEN + 4);
    expect(log.explodes.some((e) => e.harm === 0)).toBe(true);
  });

  it('throws everyone near it back with a nova, which withers them', () => {
    const { mgr, log, run } = setup({ x: 4.5, y: 4, z: 0.5 });
    const w = mgr.spawn('wither', 0.5, 4, 0.5);
    // held in place, it cannot back away: the nova is what a close player gets
    w.rootTime = 1000;
    run(WITHER_AWAKEN + 12);
    const nova = log.hits.filter((h) => h.amount >= WITHER_NOVA_DAMAGE);
    expect(nova.length).toBeGreaterThan(0);
    expect(nova[0].effect).toBe('wither');
  });

  it('is armoured below half its health: arrows glance off, and two crypt wights come', () => {
    const { mgr, events, log, run } = setup({ x: 14.5, y: 1, z: 0.5 });
    const w = mgr.spawn('wither', 0.5, 4, 0.5);
    run(WITHER_AWAKEN + 0.5);
    w.rootTime = 1000;
    // whole, an arrow hurts it
    const centre = w.body.y + w.height / 2;
    mgr.shootArrow(w.body.x - 8, centre, w.body.z, 1, 0, 0, 1);
    const before = w.health;
    for (let i = 0; i < 20; i++) mgr.update(1 / 20, { world: flat, player: { x: 90.5, y: 1, z: 0.5, alive: true, invulnerable: false }, daylight: 0.5, rand: mulberry32(1) }, events);
    expect(w.health).toBeLessThan(before);
    expect(w.armored).toBe(false);
    // below half, it turns arrows aside
    w.health = w.maxHealth * (WITHER_ARMOR_AT - 0.05);
    expect(w.armored).toBe(true);
    const hurt = w.health;
    mgr.shootArrow(w.body.x - 8, centre, w.body.z, 1, 0, 0, 1);
    run(1);
    expect(w.health).toBe(hurt);
    expect(log.fx).toContain('block');
    expect(mgr.mobs.filter((m) => m.kind === 'crypt_wight' && !m.dead)).toHaveLength(2);
  });

  it('is not kept in a save, and dissolves, leaving nothing, when nobody has been near for long', () => {
    const { mgr, log, run } = setup({ x: 400.5, y: 1, z: 0.5 });
    const w = mgr.spawn('wither', 0.5, 4, 0.5);
    expect(mgr.toJSON(0, 0, 1000)).toHaveLength(0);
    expect(mgr.loadJSON([{ kind: 'wither', x: 1, y: 1, z: 1, yaw: 0, health: 10 }])).toBe(0);
    run(WITHER_AWAKEN + WITHER_LONELY_SECONDS + 3);
    expect(w.dead).toBe(true);
    expect(log.drops).toHaveLength(0);
  });
});

// ---- the T and the call ---------------------------------------------------------------------------------------------------------

describe('the Wither\'s call', () => {
  it('is a T of four soul sands with a skull on each of the three in the row, along either axis', () => {
    const { world } = make();
    buildT(world, 20, FLOOR + 1, 20, 'x');
    for (const [x, z] of [[19, 20], [20, 20], [21, 20]]) {
      const found = findWitherBuild(world, x, FLOOR + 3, z);
      expect(found).not.toBeNull();
      expect(found!.cells).toHaveLength(7);
      expect([found!.x, found!.y, found!.z]).toEqual([20, FLOOR + 1, 20]);
    }
    buildT(world, 30, FLOOR + 1, 30, 'z');
    expect(findWitherBuild(world, 30, FLOOR + 3, 31)).not.toBeNull();
  });

  it('is not a T when a skull is missing, the stem is gone, or the ends of the row have something under them', () => {
    const { world } = make();
    buildT(world, 20, FLOOR + 1, 20, 'x', 2);
    expect(findWitherBuild(world, 19, FLOOR + 3, 20)).toBeNull();
    buildT(world, 26, FLOOR + 1, 20, 'x');
    world.setBlock(26, FLOOR + 1, 20, B.AIR);
    expect(findWitherBuild(world, 26, FLOOR + 3, 20)).toBeNull();
    buildT(world, 20, FLOOR + 1, 26, 'x');
    world.setBlock(21, FLOOR + 1, 26, B.STONE);
    expect(findWitherBuild(world, 20, FLOOR + 3, 26)).toBeNull();
    // and a block that is neither a skull nor soul sand finds nothing
    expect(findWitherBuildNear(world, 0, FLOOR, 0)).toBeNull();
  });

  it('is also finished by the last block of soul sand, not only by the last skull', () => {
    const { world } = make();
    buildT(world, 20, FLOOR + 1, 20, 'x');
    world.setBlock(20, FLOOR + 1, 20, B.AIR);
    expect(findWitherBuildNear(world, 20, FLOOR + 2, 20)).toBeNull();
    world.setBlock(20, FLOOR + 1, 20, SOUL_SAND);
    expect(findWitherBuildNear(world, 20, FLOOR + 1, 20)).not.toBeNull();
    expect(findWitherBuildNear(world, 19, FLOOR + 2, 20)).not.toBeNull();
  });

  it('wakes the Wither when the third skull is set down, using up the seven blocks', () => {
    const { s, world } = make('survival');
    buildT(world, 12, FLOOR + 1, CZ, 'x', 2);
    s.clearInventory();
    s.giveItem(WIGHT_SKULL, 1);
    s.selectSlot(0);
    s.drainEvents();
    expect(s.mobs.mobs.some((m) => m.kind === 'wither')).toBe(false);
    // the third skull on the end of the row
    expect(s.useOn(13, FLOOR + 2, CZ, 0, 1, 0)).toBe(true);
    const wither = s.mobs.mobs.find((m) => m.kind === 'wither');
    expect(wither).toBeDefined();
    s.tick(frame());
    expect(wither!.awakening).toBe(true);
    for (const dx of [-1, 0, 1]) for (const y of [FLOOR + 2, FLOOR + 3]) expect(world.getBlock(12 + dx, y, CZ)).toBe(B.AIR);
    expect(world.getBlock(12, FLOOR + 1, CZ)).toBe(B.AIR);
    expect(world.getBlock(12, FLOOR + 2, CZ)).toBe(B.AIR);
    expect(world.getBlock(12, FLOOR + 3, CZ)).toBe(B.AIR);
    const announced = s.drainEvents().filter((e): e is Extract<SessionEvent, { t: 'boss' }> => e.t === 'boss');
    expect(announced.some((e) => e.text.includes('Wither'))).toBe(true);
    // the skull in the bag was spent
    expect(s.inventory.countOf(WIGHT_SKULL)).toBe(0);
  });

  it('is refused on protected ground, on claimed land, in a dungeon, and where one already walks: the blocks stay', () => {
    const { s, world } = make('survival');
    buildT(world, 12, FLOOR + 1, CZ, 'x');
    const real = s.realm.isGriefProof.bind(s.realm);
    s.realm.isGriefProof = () => true;
    s.drainEvents();
    expect(s.realm.tryWakeWither(s, 12, FLOOR + 3, CZ)).toBe(false);
    expect(s.mobs.mobs.some((m) => m.kind === 'wither')).toBe(false);
    expect(world.getBlock(12, FLOOR + 3, CZ)).toBe(WIGHT_SKULL);
    const told = s.drainEvents().filter((e): e is Extract<SessionEvent, { t: 'toast' }> => e.t === 'toast');
    expect(told.length).toBeGreaterThan(0);
    s.realm.isGriefProof = real;
    // allowed now; then a second T near it is refused
    expect(s.realm.tryWakeWither(s, 12, FLOOR + 3, CZ)).toBe(true);
    buildT(world, 20, FLOOR + 1, CZ, 'x');
    expect(s.realm.tryWakeWither(s, 20, FLOOR + 3, CZ)).toBe(false);
    expect(world.getBlock(20, FLOOR + 3, CZ)).toBe(WIGHT_SKULL);
    // a dungeon refuses too
    const t2 = make('survival');
    buildT(t2.world, 12, FLOOR + 1, CZ, 'x');
    (t2.s.realm as unknown as { copyAt: () => number }).copyAt = () => 0;
    expect(t2.s.realm.tryWakeWither(t2.s, 12, FLOOR + 3, CZ)).toBe(false);
  });

  it('is announced to the screen of everybody near, and the Wither has a health bar for them', () => {
    const { s, world } = make('survival');
    buildT(world, 12, FLOOR + 1, CZ, 'x');
    expect(s.bossView()).toBeNull();
    expect(s.realm.tryWakeWither(s, 12, FLOOR + 3, CZ)).toBe(true);
    s.tick(frame());
    const bar = s.bossView();
    expect(bar).not.toBeNull();
    expect(bar!.name).toBe('The Wither');
    expect(bar!.cast?.name).toBe('Rising');
    expect(bar!.hp).toBeGreaterThan(0);
    // and it is not kept: the tick runs without it going anywhere strange
    for (let i = 0; i < 40; i++) s.tick(frame());
    expect(s.mobs.mobs.some((m) => m.kind === 'wither')).toBe(true);
  });
});

// ---- the Beacon -----------------------------------------------------------------------------------------------------------

/** A pyramid of `layers` layers of `base` with the beacon on top of it at (x, y, z). */
function buildBeacon(world: HeadlessWorld, x: number, y: number, z: number, layers: number, base = IRON_BLOCK): void {
  for (let layer = 1; layer <= layers; layer++) for (let dz = -layer; dz <= layer; dz++) for (let dx = -layer; dx <= layer; dx++) world.setBlock(x + dx, y - layer, z + dz, base);
  world.setBlock(x, y, z, BEACON);
}

describe('the Beacon\'s pyramid', () => {
  it('counts whole layers of metal under it, and its beam needs a clear sky', () => {
    const { world } = make();
    const y = FLOOR + 6;
    buildBeacon(world, CX, y, CZ, 1);
    expect(pyramidLevel(world, CX, y, CZ)).toBe(1);
    expect(beaconLevel(world, CX, y, CZ)).toBe(1);
    buildBeacon(world, CX, y, CZ, 3, GOLD_BLOCK);
    expect(pyramidLevel(world, CX, y, CZ)).toBe(3);
    buildBeacon(world, CX, y, CZ, 4, DIAMOND_BLOCK);
    expect(beaconLevel(world, CX, y, CZ)).toBe(4);
    // a gap in a layer: it stops there
    world.setBlock(CX + 3, y - 3, CZ + 3, B.STONE);
    expect(pyramidLevel(world, CX, y, CZ)).toBe(2);
    // a roof stops the beam; glass lets it through
    world.setBlock(CX + 3, y - 3, CZ + 3, DIAMOND_BLOCK);
    world.setBlock(CX, y + 4, CZ, B.STONE);
    expect(beaconLevel(world, CX, y, CZ)).toBe(0);
    world.setBlock(CX, y + 4, CZ, B.GLASS);
    expect(beaconLevel(world, CX, y, CZ)).toBe(4);
    // no beacon, no level
    expect(beaconLevel(world, CX + 8, y, CZ)).toBe(0);
  });

  it('opens more effects with more layers, and a second effect only with all four', () => {
    expect(primaryOptions(0)).toEqual([]);
    expect(primaryOptions(1)).toEqual(['speed', 'mining']);
    expect(primaryOptions(2)).toEqual(['speed', 'mining', 'leaping', 'water']);
    expect(primaryOptions(3)).toEqual(['speed', 'mining', 'leaping', 'water', 'fire', 'night', 'wisdom', 'jewels']);
    expect(primaryOptions(4)).toEqual(primaryOptions(3));
    expect(secondaryOptions(3, 'speed')).toEqual([]);
    expect(secondaryOptions(4, '')).toEqual([]);
    expect(secondaryOptions(4, 'speed')).toEqual(['regen', 'speed']);
    expect(secondaryOptions(4, 'regen')).toEqual(['regen']);
    // every effect is one of the potions of the shop, and the stronger form is the large one
    for (const fx of primaryOptions(4)) expect(beaconPower(fx, true)).toBeGreaterThanOrEqual(beaconPower(fx, false));
    expect(beaconPower('speed', true)).toBeGreaterThan(beaconPower('speed', false));
    expect(beaconPower('regen', false)).toBeGreaterThan(0);
    expect(beaconColor('')).not.toBe(beaconColor('speed'));
    expect(beaconRange(4)).toBeGreaterThan(beaconRange(1));
    expect(beaconSeconds(4)).toBeGreaterThan(beaconSeconds(1));
  });

  it('accepts only the choices the layers allow', () => {
    expect(allowedChoice(1, 'speed', '')).toEqual({ primary: 'speed', secondary: '' });
    expect(allowedChoice(1, 'leaping', '')).toBeNull();
    expect(allowedChoice(1, 'speed', 'regen')).toBeNull();
    expect(allowedChoice(4, 'speed', 'regen')).toEqual({ primary: 'speed', secondary: 'regen' });
    expect(allowedChoice(4, 'speed', 'speed')).toEqual({ primary: 'speed', secondary: 'speed' });
    expect(allowedChoice(4, 'speed', 'night')).toBeNull();
    expect(allowedChoice(4, '', 'regen')).toBeNull();
    expect(allowedChoice(4, 'bogus', '')).toEqual({ primary: '', secondary: '' });
  });

  it('is saved with the world and forgotten with its block', () => {
    const be = new BlockEntities();
    be.addBeacon(3, 70, 4);
    expect(be.beaconAt(3, 70, 4)).toEqual({ primary: '', secondary: '' });
    be.setBeacon(3, 70, 4, { primary: 'speed', secondary: 'regen' });
    const copy = new BlockEntities();
    copy.loadJSON(JSON.parse(JSON.stringify(be.toJSON())));
    expect(copy.beaconAt(3, 70, 4)).toEqual({ primary: 'speed', secondary: 'regen' });
    copy.loadJSON({ beacons: { '1,2,3': { primary: 'nope', secondary: 5 }, bad: { primary: 'speed' } } });
    expect(copy.beaconAt(1, 2, 3)).toEqual({ primary: '', secondary: '' });
    expect(copy.beaconList()).toHaveLength(2);
    be.remove(BEACON, 3, 70, 4);
    expect(be.beaconAt(3, 70, 4)).toBeNull();
  });
});

describe('the Beacon in the game', () => {
  const at = { x: CX, y: FLOOR + 6, z: CZ };
  const views = (events: SessionEvent[]) => events.filter((e): e is Extract<SessionEvent, { t: 'beaconView' }> => e.t === 'beaconView');

  it('shows its window with what it has when it is used, and is set down with an empty choice', () => {
    const { s, world } = make('survival');
    buildBeacon(world, at.x, at.y, at.z, 1);
    s.teleport(CX + 4.5, FLOOR + 1, CZ + 0.5, 0, 0);
    s.drainEvents();
    s.clearInventory();
    expect(s.useBlock(at.x, at.y, at.z)).toBe(true);
    const shown = views(s.drainEvents());
    expect(shown).toHaveLength(1);
    expect(shown[0].view).toMatchObject({ ...at, level: 1, primary: '', secondary: '' });
    expect(s.blockEntities.beaconAt(at.x, at.y, at.z)).not.toBeNull();
  });

  it('takes an ingot or a gem to switch on, and nothing for the same choice again', () => {
    const { s, world } = make('survival');
    buildBeacon(world, at.x, at.y, at.z, 1);
    s.teleport(CX + 4.5, FLOOR + 1, CZ + 0.5, 0, 0);
    s.clearInventory();
    s.drainEvents();
    // without payment: nothing happens
    s.apply({ t: 'beacon', ...at, primary: 'speed', secondary: '' });
    expect(s.blockEntities.beaconAt(at.x, at.y, at.z)?.primary ?? '').toBe('');
    s.giveItem(I.EMERALD, 2);
    s.apply({ t: 'beacon', ...at, primary: 'speed', secondary: '' });
    expect(s.blockEntities.beaconAt(at.x, at.y, at.z)).toEqual({ primary: 'speed', secondary: '' });
    expect(s.inventory.countOf(I.EMERALD)).toBe(1);
    // (the window is the client's to close: the server does not open it again)
    expect(views(s.drainEvents())).toHaveLength(0);
    // the same again is free; a change costs one more
    s.apply({ t: 'beacon', ...at, primary: 'speed', secondary: '' });
    expect(s.inventory.countOf(I.EMERALD)).toBe(1);
    s.apply({ t: 'beacon', ...at, primary: 'mining', secondary: '' });
    expect(s.blockEntities.beaconAt(at.x, at.y, at.z)?.primary).toBe('mining');
    expect(s.inventory.countOf(I.EMERALD)).toBe(0);
    // a choice the layers do not allow is refused, and costs nothing
    s.giveItem(I.IRON_INGOT, 1);
    s.apply({ t: 'beacon', ...at, primary: 'jewels', secondary: '' });
    expect(s.blockEntities.beaconAt(at.x, at.y, at.z)?.primary).toBe('mining');
    expect(s.inventory.countOf(I.IRON_INGOT)).toBe(1);
  });

  it('is out of reach for a player who is far away, and for a block that is no beacon', () => {
    const { s, world } = make('survival');
    buildBeacon(world, at.x, at.y, at.z, 1);
    s.clearInventory();
    s.giveItem(I.EMERALD, 1);
    s.teleport(CX + 13.5, FLOOR + 1, CZ + 0.5, 0, 0);
    s.apply({ t: 'beacon', ...at, primary: 'speed', secondary: '' });
    expect(s.blockEntities.beaconAt(at.x, at.y, at.z)?.primary ?? '').toBe('');
    s.teleport(CX + 4.5, FLOOR + 1, CZ + 0.5, 0, 0);
    s.apply({ t: 'beacon', x: CX + 4, y: FLOOR + 1, z: CZ, primary: 'speed', secondary: '' });
    expect(s.inventory.countOf(I.EMERALD)).toBe(1);
  });

  it('gives its effect to every player in its range, and to nobody outside it', () => {
    const { s, world } = make('survival');
    buildBeacon(world, at.x, at.y, at.z, 1);
    s.blockEntities.addBeacon(at.x, at.y, at.z);
    s.blockEntities.setBeacon(at.x, at.y, at.z, { primary: 'speed', secondary: '' });
    s.teleport(CX + 6.5, FLOOR + 1, CZ + 0.5, 0, 0);
    s.realm.pulseBeacons();
    expect(fxLeft(s, 'speed')).toBeGreaterThan(beaconSeconds(1));
    expect(fxPower(s, 'speed')).toBeCloseTo(beaconPower('speed', false));
    // out of range (a level one beacon reaches 20 blocks, a player that far away is outside)
    const far = make('survival');
    buildBeacon(far.world, at.x, at.y, at.z, 1);
    far.s.blockEntities.addBeacon(at.x, at.y, at.z);
    far.s.blockEntities.setBeacon(at.x, at.y, at.z, { primary: 'speed', secondary: '' });
    far.s.teleport(CX + beaconRange(1) + 3, FLOOR + 1, CZ + 0.5, 0, 0);
    far.s.realm.pulseBeacons();
    expect(fxLeft(far.s, 'speed')).toBe(0);
  });

  it('gives nothing when its beam is blocked or its pyramid is broken, and shows no beam then', () => {
    const { s, world } = make('survival');
    buildBeacon(world, at.x, at.y, at.z, 1);
    s.blockEntities.addBeacon(at.x, at.y, at.z);
    s.blockEntities.setBeacon(at.x, at.y, at.z, { primary: 'mining', secondary: '' });
    world.setBlock(at.x, at.y + 3, at.z, B.STONE);
    s.realm.pulseBeacons();
    expect(fxLeft(s, 'mining')).toBe(0);
    expect(s.realm.beaconsAround(at.x, at.z, 30)[0]).toMatchObject({ level: 0 });
    world.setBlock(at.x, at.y + 3, at.z, B.AIR);
    s.realm.pulseBeacons();
    expect(fxLeft(s, 'mining')).toBeGreaterThan(0);
    expect(s.realm.beaconsAround(at.x, at.z, 30)[0]).toMatchObject({ level: 1, fx: 'mining' });
    // far from a beacon the list is empty
    expect(s.realm.beaconsAround(500, 500, 30)).toHaveLength(0);
  });

  it('with four layers gives regeneration as well, or the first effect again, stronger; and never weakens a stronger potion at work', () => {
    const { s, world } = make('survival');
    buildBeacon(world, at.x, at.y, at.z, 4);
    s.teleport(CX + 10.5, FLOOR + 1, CZ + 0.5, 0, 0);
    s.blockEntities.addBeacon(at.x, at.y, at.z);
    s.blockEntities.setBeacon(at.x, at.y, at.z, { primary: 'speed', secondary: 'regen' });
    s.realm.pulseBeacons();
    expect(fxLeft(s, 'speed')).toBeGreaterThan(0);
    expect(fxLeft(s, 'regen')).toBeGreaterThan(0);
    s.blockEntities.setBeacon(at.x, at.y, at.z, { primary: 'speed', secondary: 'speed' });
    s.realm.pulseBeacons();
    expect(fxPower(s, 'speed')).toBeCloseTo(beaconPower('speed', true));
    // a strong potion already at work is kept
    s.blockEntities.setBeacon(at.x, at.y, at.z, { primary: 'speed', secondary: '' });
    s.realm.pulseBeacons();
    expect(fxPower(s, 'speed')).toBeCloseTo(beaconPower('speed', true));
    // the regeneration it gives heals
    s.vitals.health = 5;
    for (let i = 0; i < 100; i++) s.tick(frame());
    expect(s.vitals.health).toBeGreaterThan(5);
  });

  it('is run by the clock of the realm without anyone asking, and the beam drops out when the beacon is broken', () => {
    const { s, world } = make('survival');
    buildBeacon(world, at.x, at.y, at.z, 1);
    s.teleport(CX + 6.5, FLOOR + 1, CZ + 0.5, 0, 0);
    s.blockEntities.addBeacon(at.x, at.y, at.z);
    s.blockEntities.setBeacon(at.x, at.y, at.z, { primary: 'mining', secondary: '' });
    for (let i = 0; i < 100; i++) s.tick(frame());
    expect(fxLeft(s, 'mining')).toBeGreaterThan(0);
    world.setBlock(at.x, at.y, at.z, B.AIR);
    for (let i = 0; i < 100; i++) s.tick(frame());
    expect(s.realm.beaconsAround(at.x, at.z, 30)).toHaveLength(0);
    expect(s.blockEntities.beaconAt(at.x, at.y, at.z)).toBeNull();
  });

  it('is set down by a player as a beacon of its own, and comes over the wire', () => {
    const { s, world } = make('survival');
    s.clearInventory();
    s.giveItem(BEACON, 1);
    s.selectSlot(0);
    expect(s.useOn(CX + 3, FLOOR, CZ - 3, 0, 1, 0)).toBe(true);
    expect(world.getBlock(CX + 3, FLOOR + 1, CZ - 3)).toBe(BEACON);
    expect(s.blockEntities.beaconAt(CX + 3, FLOOR + 1, CZ - 3)).toEqual({ primary: '', secondary: '' });
    expect(parseSessionMessage({ t: 'beacon', x: 1, y: 70, z: 2, primary: 'speed', secondary: '' })).toEqual({ t: 'beacon', x: 1, y: 70, z: 2, primary: 'speed', secondary: '' });
    expect(parseSessionMessage({ t: 'beacon', x: 1, y: 70, z: 2, primary: 5, secondary: '' })).toBeNull();
    expect(parseSessionMessage({ t: 'beacon', x: 'a', y: 70, z: 2, primary: 'speed', secondary: '' })).toBeNull();
    expect(parseSessionMessage({ t: 'beacon', x: 1, y: 70, z: 2, primary: 'x'.repeat(40), secondary: '' })).toBeNull();
    void makeStack;
  });
});
