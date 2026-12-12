import { describe, expect, it, vi } from 'vitest';
import {
  ADVENTURE_SEED,
  ARENA_ENTRY_Z,
  DYE_NAMES,
  ARENA_EXIT_Z,
  ARENA_FLOOR,
  ARENA_HEIGHT,
  ARENA_RADIUS,
  B,
  GATE_AFTER_ENTRY,
  GATE_SECONDS,
  GAUNTLET_DEFS,
  GAUNTLET_KINDS,
  GAUNTLET_MODS,
  GAUNTLET_SLOTS,
  GameSession,
  HeadlessWorld,
  I,
  INSTANCE_SLOTS,
  ITEMS,
  MOBS,
  Player,
  RIFT_GRADES,
  RIFT_KEYS,
  Realm,
  blockIndex,
  getItem,
  isChest,
  makeGenerator,
  makeStack,
  mulberry32,
  riftKeyDrop,
  riftKeyGrade,
  rollGauntletMod,
  tooltipLines,
  woolId,
  type AdventureWorldGenerator,
  type InputFrame,
  type SessionEvent,
} from './index';

vi.setConfig({ testTimeout: 120_000 });

const idle = (over: Partial<InputFrame> = {}): InputFrame => ({ t: 'frame', dt: 1 / 20, locked: true, yaw: 0, pitch: 0, forward: 0, strafe: 0, jump: false, sprint: false, sneak: false, left: false, right: false, ...over });

const generator = makeGenerator(ADVENTURE_SEED, 'adventure') as AdventureWorldGenerator;

/** Open, flat ground a long way from every made place: a floor and air over it, where a gate can stand. */
const FLOOR = 150;
const CX = 700;
const CZ = 700;

function make(seed = 9) {
  const world = new HeadlessWorld(generator);
  for (let x = CX - 14; x <= CX + 14; x++) {
    for (let z = CZ - 14; z <= CZ + 14; z++) {
      for (let y = FLOOR + 1; y <= FLOOR + 14; y++) world.setBlock(x, y, z, B.AIR);
      world.setBlock(x, FLOOR, z, B.STONE);
      world.setBlock(x, FLOOR - 1, z, B.STONE);
    }
  }
  const s = new GameSession({ seed: ADVENTURE_SEED, world, generator, naturalSpawning: false, rand: mulberry32(seed) });
  s.finishLoading();
  s.teleport(CX + 0.5, FLOOR + 1, CZ + 0.5, -Math.PI / 2, 0);
  return { s, world, realm: s.realm };
}

const run = (s: GameSession | Player, realm: Realm, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds * 20); i++) {
    if (s instanceof GameSession) s.tick(idle());
    else realm.update(1 / 20, [s]);
  }
};

/** What a test may look at inside the realm. */
interface Inside {
  gates: Map<number, { key: string; left: number; entered: boolean; cells: { x: number; y: number; z: number; id: number }[]; ret: { x: number; y: number; z: number } }>;
  runs: Map<number, { phase: string; wave: number; mobs: { dead: boolean }[]; mod: string }>;
}
const inside = (realm: Realm): Inside => realm as unknown as Inside;

const count = (world: HeadlessWorld, id: number, x0 = CX - 14, x1 = CX + 14, z0 = CZ - 14, z1 = CZ + 14): number => {
  let n = 0;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = FLOOR; y <= FLOOR + 8; y++) if (world.getBlock(x, y, z) === id) n++;
  return n;
};

const toasts = (events: SessionEvent[]): string[] => events.flatMap((e) => (e.t === 'toast' ? [e.text] : []));

describe('the keys', () => {
  it('are three items, one for each grade of rift, that are used with a right-click', () => {
    for (const g of RIFT_GRADES) {
      const id = RIFT_KEYS[g];
      expect(ITEMS.has(id)).toBe(true);
      expect(getItem(id).use).toBe('rift_key');
      expect(riftKeyGrade(id)).toBe(g);
    }
    expect(new Set(Object.values(RIFT_KEYS)).size).toBe(3);
    expect(riftKeyGrade(I.HOLLOW_SIGIL)).toBeNull();
    const text = tooltipLines(makeStack(I.UNSTABLE_RIFT_KEY, 1)).map((l) => l.text).join(' ');
    expect(text).toContain('Right-click');
    expect(text).toContain('5 waves');
  });

  it('every monster of the waves exists and is hostile, and the last wave of each grade has a warden', () => {
    for (const k of GAUNTLET_KINDS) {
      expect(MOBS[k], k).toBeDefined();
      expect(MOBS[k].hostile, k).toBe(true);
    }
    for (const g of RIFT_GRADES) {
      const waves = GAUNTLET_DEFS[g].waves;
      expect(waves.length).toBeGreaterThanOrEqual(4);
      expect(waves[waves.length - 1].some((s) => s.elite)).toBe(true);
    }
  });

  it('drop from hostile monsters only, better ones from stronger monsters, and more often from strong ones', () => {
    const rate = (kind: Parameters<typeof riftKeyDrop>[0], opts: Parameters<typeof riftKeyDrop>[2] = {}, seed = 3): Record<number, number> => {
      const rand = mulberry32(seed);
      const out: Record<number, number> = {};
      for (let i = 0; i < 20000; i++) {
        const id = riftKeyDrop(kind, MOBS[kind].hostile, opts, rand);
        if (id !== null) out[id] = (out[id] ?? 0) + 1;
      }
      return out;
    };
    expect(rate('pig')).toEqual({});
    expect(rate('villager')).toEqual({});
    // A zombie (uncommon) leaves faint keys only; a creeper (rare) faint and unstable; a hollow priest (epic) all three.
    expect(Object.keys(rate('zombie')).map(Number)).toEqual([I.FAINT_RIFT_KEY]);
    expect(Object.keys(rate('creeper')).map(Number).sort()).toEqual([I.FAINT_RIFT_KEY, I.UNSTABLE_RIFT_KEY].sort());
    expect(Object.keys(rate('hollow_priest')).map(Number).sort()).toEqual([I.FAINT_RIFT_KEY, I.UNSTABLE_RIFT_KEY, I.RAGING_RIFT_KEY].sort());
    const plain = rate('zombie')[I.FAINT_RIFT_KEY] ?? 0;
    const elite = rate('zombie', { elite: true })[I.FAINT_RIFT_KEY] ?? 0;
    const rift = rate('zombie', { rift: true })[I.FAINT_RIFT_KEY] ?? 0;
    expect(elite).toBeGreaterThan(plain * 2);
    expect(rift).toBeGreaterThan(plain * 1.4);
    // Not a flood: a plain zombie leaves one in about a hundred.
    expect(plain).toBeGreaterThan(100);
    expect(plain).toBeLessThan(350);
  });

  it('roll a twist for the gate now and then, and a twist is worth the trouble', () => {
    const rand = mulberry32(11);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) seen.add(rollGauntletMod(rand));
    expect([...seen].sort()).toEqual(['brutal', 'none', 'swarm']);
    for (const m of ['swarm', 'brutal'] as const) {
      expect(GAUNTLET_MODS[m].pay).toBeGreaterThan(1);
      expect(GAUNTLET_MODS[m].chests).toBeGreaterThan(0);
    }
  });
});

describe('the arenas', () => {
  const arena = (k: number) => generator.gauntletArena(INSTANCE_SLOTS + k)!;
  const chunkOf = (x: number, z: number) => generator.generateChunk(x >> 4, z >> 4);
  const at = (x: number, y: number, z: number): number => chunkOf(x, z)[blockIndex(x & 15, y, z & 15)];

  it('follow the dungeon copies, each a kind of its own, and nothing else has an arena', () => {
    expect(generator.instanceCount()).toBe(INSTANCE_SLOTS + GAUNTLET_SLOTS);
    expect(generator.instanceKind(0)).toBe('dungeon');
    expect(generator.instanceKind(INSTANCE_SLOTS - 1)).toBe('dungeon');
    for (let k = 0; k < GAUNTLET_SLOTS; k++) {
      const slot = INSTANCE_SLOTS + k;
      expect(generator.instanceKind(slot)).toBe('gauntlet');
      const a = generator.gauntletArena(slot)!;
      expect(generator.instanceAt(a.x, a.z)).toBe(slot);
      const b = generator.instanceBounds(slot)!;
      expect(a.x - ARENA_RADIUS).toBeGreaterThanOrEqual(b.x0);
      expect(a.x + ARENA_RADIUS).toBeLessThanOrEqual(b.x1);
      expect(a.z - ARENA_RADIUS).toBeGreaterThanOrEqual(b.z0);
      expect(a.z + ARENA_RADIUS).toBeLessThanOrEqual(b.z1);
      expect(generator.zoneAt(a.x, a.floor + 1, a.z)).toBe('rift_gauntlet');
    }
    expect(generator.gauntletArena(0)).toBeNull();
    expect(generator.gauntletArena(INSTANCE_SLOTS + GAUNTLET_SLOTS)).toBeNull();
    expect(makeGenerator(5).gauntletArena(INSTANCE_SLOTS)).toBeNull();
  });

  it('are a round hall in the rock: a floor, air over it, rock all round and a lit roof of stone', () => {
    const a = arena(0);
    // The dais in the middle is obsidian, the floor stone bricks, and the air goes up to the roof.
    expect(at(a.x, ARENA_FLOOR, a.z)).toBe(B.OBSIDIAN);
    expect(at(a.x + 9, ARENA_FLOOR, a.z + 4)).toBe(B.STONE_BRICKS);
    for (let y = ARENA_FLOOR + 1; y <= ARENA_FLOOR + ARENA_HEIGHT; y++) expect(at(a.x + 7, y, a.z + 3), `air at ${y}`).toBe(B.AIR);
    expect(at(a.x + 7, ARENA_FLOOR + ARENA_HEIGHT + 1, a.z + 3)).toBe(B.STONE);
    // Outside the hall it is solid rock.
    expect(at(a.x + ARENA_RADIUS + 1, ARENA_FLOOR + 3, a.z)).toBe(B.STONE);
    expect(at(a.x, ARENA_FLOOR + 3, a.z - ARENA_RADIUS - 1)).toBe(B.STONE);
    // The way out: portal blocks three by three in a frame in the south wall.
    for (let dx = -1; dx <= 1; dx++) for (let dy = 1; dy <= 3; dy++) expect(at(a.x + dx, ARENA_FLOOR + dy, a.z + ARENA_EXIT_Z), `portal ${dx},${dy}`).toBe(B.PORTAL);
    expect(at(a.x - 2, ARENA_FLOOR + 2, a.z + ARENA_EXIT_Z)).toBe(B.OBSIDIAN);
    expect(at(a.x + 2, ARENA_FLOOR + 4, a.z + ARENA_EXIT_Z)).toBe(B.OBSIDIAN);
  });

  it('put the players in front of the way out, standing on the floor, and nobody can dig or build in them', () => {
    for (let k = 0; k < GAUNTLET_SLOTS; k += 5) {
      const slot = INSTANCE_SLOTS + k;
      const a = arena(k);
      const e = generator.instanceEntry(slot)!;
      expect(generator.instanceAt(e.x, e.z)).toBe(slot);
      expect(e.y).toBe(ARENA_FLOOR + 1);
      expect(Math.floor(e.z) - a.z).toBe(ARENA_ENTRY_Z);
      expect(generator.isProtected(a.x + 6, ARENA_FLOOR + 2, a.z + 3)).toBe(true);
      expect(generator.isProtected(a.x + ARENA_RADIUS + 5, ARENA_FLOOR - 5, a.z)).toBe(true);
    }
    expect(generator.instanceEntry(INSTANCE_SLOTS + GAUNTLET_SLOTS)).toBeNull();
  });

  it('are the same hall every time, shifted', () => {
    const a = arena(0);
    const b = arena(4);
    for (const [dx, dz] of [[0, 0], [5, 7], [-9, 3], [13, 0], [0, ARENA_EXIT_Z], [21, -2]]) {
      for (const y of [ARENA_FLOOR, ARENA_FLOOR + 1, ARENA_FLOOR + 3, ARENA_FLOOR + 8]) expect(at(a.x + dx, y, a.z + dz), `${dx},${dz},${y}`).toBe(at(b.x + dx, y, b.z + dz));
    }
  });
});

describe('opening a gate', () => {
  it('needs open ground: a key does nothing in a town, in a dungeon, or where there is no room', () => {
    const { s, world } = make();
    s.inventory.set(0, makeStack(I.FAINT_RIFT_KEY, 3));
    // In Dawnwatch (a safe place).
    s.teleport(0.5, generator.hubY + 1, 0.5, -Math.PI / 2, 0);
    s.drainEvents();
    expect(s.useRiftKey(0)).toBe(true);
    expect(toasts(s.drainEvents()).join(' ')).toContain('safe place');
    expect(s.inventory.get(0)!.count).toBe(3);
    // In a copy of the dungeon.
    s.teleport(4096 + 8.5, generator.cellarY + 1, generator.roomZ + 0.5, 0, 0);
    s.drainEvents();
    expect(s.useRiftKey(0)).toBe(true);
    expect(toasts(s.drainEvents()).join(' ')).toContain('in here');
    expect(s.inventory.get(0)!.count).toBe(3);
    // Standing in a hole: no room.
    s.teleport(CX + 0.5, FLOOR + 1, CZ + 0.5, -Math.PI / 2, 0);
    for (let x = CX + 2; x <= CX + 9; x++) for (let z = CZ - 4; z <= CZ + 4; z++) for (let y = FLOOR + 1; y <= FLOOR + 4; y++) world.setBlock(x, y, z, B.STONE);
    s.drainEvents();
    expect(s.useRiftKey(0)).toBe(true);
    expect(toasts(s.drainEvents()).join(' ')).toContain('no room');
    expect(s.inventory.get(0)!.count).toBe(3);
    // Not a key: not used.
    s.inventory.set(1, makeStack(I.HOLLOW_SIGIL, 1));
    expect(s.useRiftKey(1)).toBe(false);
  });

  it('puts up a frame of obsidian with a portal in it in front of the player, uses the key up, and takes it down again after a while', () => {
    const { s, world, realm } = make();
    s.inventory.set(0, makeStack(I.FAINT_RIFT_KEY, 2));
    s.drainEvents();
    expect(s.useRiftKey(0)).toBe(true);
    expect(s.inventory.get(0)!.count).toBe(1);
    const ev = s.drainEvents();
    expect(ev.some((e) => e.t === 'rift' && e.what === 'open' && e.grade === 'uncommon')).toBe(true);
    expect(count(world, B.PORTAL_FAINT)).toBe(12);
    expect(count(world, B.OBSIDIAN)).toBe(13);
    // (with pillars and a platform of stone bricks, and the grade's colour in the keystone)
    expect(count(world, B.STONE_BRICKS)).toBeGreaterThan(20);
    expect(count(world, woolId(DYE_NAMES.indexOf('cyan')))).toBeGreaterThanOrEqual(3);
    expect(count(world, B.GLOWSTONE)).toBe(1);
    const gates = [...inside(realm).gates.values()];
    expect(gates).toHaveLength(1);
    const g = gates[0];
    // In front of the player (east of them), on their own side of it again for the way back.
    expect(g.cells.every((c) => c.x > CX)).toBe(true);
    expect(g.ret.x).toBeLessThan(Math.min(...g.cells.map((c) => c.x)));
    expect(g.left).toBeCloseTo(GATE_SECONDS, 0);

    // One at a time.
    s.drainEvents();
    expect(s.useRiftKey(0)).toBe(true);
    expect(toasts(s.drainEvents()).join(' ')).toContain('already open');
    expect(s.inventory.get(0)!.count).toBe(1);

    // Left alone, it closes: the ground is as it was.
    // (the frames of `run` look north)
    s.teleport(CX - 8.5, FLOOR + 1, CZ + 8.5, 0, 0);
    run(s, realm, GATE_SECONDS + 2);
    expect(inside(realm).gates.size).toBe(0);
    expect(count(world, B.PORTAL_FAINT)).toBe(0);
    expect(count(world, B.OBSIDIAN)).toBe(0);
    expect(count(world, B.STONE_BRICKS)).toBe(0);
    expect(count(world, B.GLOWSTONE)).toBe(0);
    // (and a new gate can be opened)
    expect(s.useRiftKey(0)).toBe(true);
    expect(inside(realm).gates.size).toBe(1);
  });

  it('a creative player keeps the key', () => {
    const { s } = make();
    s.setMode('creative');
    s.inventory.set(0, makeStack(I.RAGING_RIFT_KEY, 1));
    expect(s.useRiftKey(0)).toBe(true);
    expect(s.inventory.get(0)!.count).toBe(1);
  });

  it('works with the held key too: right-click with it in the hand', () => {
    const { s, realm } = make();
    s.inventory.set(0, makeStack(I.FAINT_RIFT_KEY, 1));
    s.selectSlot(0);
    for (let i = 0; i < 6 && inside(realm).gates.size === 0; i++) s.tick(idle({ right: true, yaw: -Math.PI / 2 }));
    expect(inside(realm).gates.size).toBe(1);
    expect(s.inventory.get(0)).toBeNull();
  });
});

describe('the gauntlet', () => {
  /** Open a gate and walk into it. */
  function enter(grade: 'FAINT' | 'UNSTABLE' | 'RAGING' = 'FAINT') {
    const made = make();
    const { s, realm } = made;
    s.inventory.set(0, makeStack(I[`${grade}_RIFT_KEY` as const], 1));
    s.useRiftKey(0);
    const g = [...inside(realm).gates.values()][0];
    const cell = g.cells.find((c) => c.id === B.PORTAL_FAINT)!;
    s.teleport(cell.x + 0.5, cell.y, cell.z + 0.5, -Math.PI / 2, 0);
    s.drainEvents();
    run(s, realm, 0.3);
    return { ...made, gate: g, slot: realm.copyAt(s) };
  }

  /** The monsters of the wave that is out, killed on the spot. */
  const killWave = (realm: Realm, slot: number): number => {
    const r = inside(realm).runs.get(slot)!;
    const n = r.mobs.filter((m) => !m.dead).length;
    for (const m of r.mobs) m.dead = true;
    return n;
  };

  it('takes whoever walks into the gate to an arena of their own, in front of the way out, and starts the countdown', () => {
    const { s, realm, slot } = enter();
    expect(slot).toBeGreaterThanOrEqual(INSTANCE_SLOTS);
    expect(generator.instanceKind(slot)).toBe('gauntlet');
    const e = generator.instanceEntry(slot)!;
    expect(Math.hypot(s.body.x - e.x, s.body.z - e.z)).toBeLessThan(1);
    expect(realm.copyOwner(slot)).toBe(`rift:${s.instanceKey()}`);
    expect(inside(realm).runs.get(slot)!.phase).toBe('omen');
    expect(realm.dungeonViewFor(s)).toBeNull();
    const view = realm.riftViewFor(s)!;
    expect(view.phase).toBe('omen');
    expect(view.waves).toBe(GAUNTLET_DEFS.uncommon.waves.length);
    // The gate shuts soon after the first one is through.
    const gate = [...inside(realm).gates.values()][0];
    expect(gate.entered).toBe(true);
    expect(gate.left).toBeLessThanOrEqual(GATE_AFTER_ENTRY);
    // The first wave comes after the countdown.
    expect(inside(realm).runs.get(slot)!.mobs).toHaveLength(0);
    run(s, realm, 9);
    const r = inside(realm).runs.get(slot)!;
    expect(r.phase).toBe('fighting');
    expect(r.wave).toBe(0);
    expect(r.mobs.length).toBeGreaterThanOrEqual(8);
  });

  it('is fought wave after wave, and when the warden falls it pays, leaves chests and opens the way back', () => {
    const { s, world, realm, slot } = enter('FAINT');
    const def = GAUNTLET_DEFS.uncommon;
    const xp0 = s.xp.total;
    s.vitals.health = 1000;
    run(s, realm, 9);
    for (let wave = 0; wave < def.waves.length; wave++) {
      const r = inside(realm).runs.get(slot)!;
      expect(r.wave).toBe(wave);
      expect(r.mobs.length).toBeGreaterThan(0);
      // The monsters are in the arena and are the wave's.
      const a = generator.gauntletArena(slot)!;
      for (const m of realm.mobs.mobs) if (!m.dead) expect(Math.hypot(m.body.x - a.x, m.body.z - a.z)).toBeLessThan(ARENA_RADIUS);
      if (wave === def.waves.length - 1) expect(realm.mobs.mobs.some((m) => m.elite)).toBe(true);
      killWave(realm, slot);
      s.vitals.health = 1000;
      run(s, realm, 7);
    }
    const r = inside(realm).runs.get(slot)!;
    expect(r.phase).toBe('sealed');
    const a = generator.gauntletArena(slot)!;
    let chests = 0;
    for (let x = a.x - 8; x <= a.x + 8; x++) for (let z = a.z - 8; z <= a.z + 8; z++) if (isChest(world.getBlock(x, ARENA_FLOOR + 1, z))) chests++;
    expect(chests).toBeGreaterThanOrEqual(def.chests);
    expect(s.xp.total).toBeGreaterThan(xp0);
    const text = toasts(s.drainEvents()).join(' ');
    expect(text).toContain('xp');
    expect(realm.riftViewFor(s)!.phase).toBe('sealed');

    // Through the portal in the south wall, back to the gate.
    const gate = [...inside(realm).gates.values()][0];
    s.teleport(a.x + 0.5, ARENA_FLOOR + 1, a.z + ARENA_EXIT_Z + 0.5, 0, 0);
    s.drainEvents();
    run(s, realm, 0.3);
    expect(realm.copyAt(s)).toBe(-1);
    if (gate) expect(Math.hypot(s.body.x - gate.ret.x, s.body.z - gate.ret.z)).toBeLessThan(1.5);
    expect(realm.riftViewFor(s)).toBeNull();
  });

  it('is wiped and given back when it is over, and a lost one (everybody gone) collapses', () => {
    const { s, realm, slot } = enter();
    run(s, realm, 9);
    expect(realm.copiesInUse).toBe(1);
    // Walk out through the portal in the arena before it is over.
    const a = generator.gauntletArena(slot)!;
    s.teleport(a.x + 0.5, ARENA_FLOOR + 1, a.z + ARENA_EXIT_Z + 0.5, 0, 0);
    run(s, realm, 0.3);
    expect(realm.copyAt(s)).toBe(-1);
    // Nobody in it for a while: it is let go (with its monsters) and the key is not coming back.
    run(s, realm, Realm.COPY_KEEP + 3);
    expect(realm.copiesInUse).toBe(0);
    expect(inside(realm).runs.size).toBe(0);
    expect(realm.mobs.mobs.filter((m) => !m.dead && realm.generator.instanceAt(m.body.x, m.body.z) >= 0)).toHaveLength(0);
  });

  it('is shared by a party: the others come in by the same gate to the same arena; a stranger is turned back', () => {
    const { s, realm, slot, gate } = enter();
    const mate = new Player(realm, { mode: 'survival', name: 'Bree' });
    mate.finishLoading();
    realm.parties.run(s, 'invite', 'Bree');
    realm.parties.run(mate, 'accept');
    expect(mate.instanceKey()).toBe(s.instanceKey());
    // (the gate and the arena went with the party)
    expect(gate.key).toBe(s.instanceKey());
    expect(realm.copyOwner(slot)).toBe(`rift:${s.instanceKey()}`);
    const cell = gate.cells.find((c) => c.id === B.PORTAL_FAINT)!;
    mate.teleport(cell.x + 0.5, cell.y, cell.z + 0.5, -Math.PI / 2, 0);
    realm.update(1 / 20, [mate]);
    expect(realm.copyAt(mate)).toBe(slot);

    const stranger = new Player(realm, { mode: 'survival', name: 'Colm' });
    stranger.finishLoading();
    stranger.teleport(cell.x + 0.5, cell.y, cell.z + 0.5, -Math.PI / 2, 0);
    realm.update(1 / 20, [stranger]);
    expect(realm.copyAt(stranger)).toBe(-1);
    expect(toasts(stranger.drainEvents()).join(' ')).toContain('gate is');
    expect(Math.hypot(stranger.body.x - gate.ret.x, stranger.body.z - gate.ret.z)).toBeLessThan(1);
  });

  it('closes the gate a little after the first one is through, but the arena stays', () => {
    const { s, world, realm, slot } = enter();
    run(s, realm, GATE_AFTER_ENTRY + 2);
    expect(inside(realm).gates.size).toBe(0);
    expect(count(world, B.PORTAL_FAINT)).toBe(0);
    expect(realm.copyAt(s)).toBe(slot);
    expect(inside(realm).runs.has(slot)).toBe(true);
  });

  it('uses no dungeon copy and leaves the dungeon\'s own portal alone', () => {
    const { s, realm } = make();
    s.inventory.set(0, makeStack(I.FAINT_RIFT_KEY, 1));
    s.inventory.collect(makeStack(I.HOLLOW_SIGIL, 1));
    s.useRiftKey(0);
    const cell = [...inside(realm).gates.values()][0].cells.find((c) => c.id === B.PORTAL_FAINT)!;
    s.teleport(cell.x + 0.5, cell.y, cell.z + 0.5, -Math.PI / 2, 0);
    run(s, realm, 0.3);
    expect(generator.instanceKind(realm.copyAt(s))).toBe('gauntlet');
    // The sigil was not spent: that is the dungeon's.
    expect(s.inventory.countOf(I.HOLLOW_SIGIL)).toBe(1);
  });

  it('shimmers in the colour of its grade, and the gate of each grade is its own', () => {
    for (const [key, portal, wool] of [[I.FAINT_RIFT_KEY, B.PORTAL_FAINT, 'cyan'], [I.UNSTABLE_RIFT_KEY, B.PORTAL_UNSTABLE, 'purple'], [I.RAGING_RIFT_KEY, B.PORTAL_RAGING, 'red']] as const) {
      const { s, world, realm } = make();
      s.inventory.set(0, makeStack(key, 1));
      s.useRiftKey(0);
      expect(count(world, portal), wool).toBe(12);
      expect(count(world, woolId(DYE_NAMES.indexOf(wool))), wool).toBeGreaterThanOrEqual(3);
      expect(realm.copiesInUse).toBe(0);
      // Every one of them carries the party to an arena.
      const cell = [...inside(realm).gates.values()][0].cells.find((c) => c.id === portal)!;
      s.teleport(cell.x + 0.5, cell.y, cell.z + 0.5, -Math.PI / 2, 0);
      run(s, realm, 0.3);
      expect(generator.instanceKind(realm.copyAt(s)), wool).toBe('gauntlet');
    }
  });

  it('is built where there is room, and the platform and pillars wait for none: a hill beside it does not stop it', () => {
    const { s, world, realm } = make();
    // A wall of stone where a pillar would stand, and a wall over the platform at one side.
    for (let y = FLOOR + 1; y <= FLOOR + 8; y++) for (const dz of [-3, 3]) world.setBlock(CX + 4, y, CZ + dz, B.STONE);
    s.inventory.set(0, makeStack(I.FAINT_RIFT_KEY, 1));
    s.useRiftKey(0);
    const gate = [...inside(realm).gates.values()][0];
    expect(gate).toBeDefined();
    expect(count(world, B.PORTAL_FAINT)).toBe(12);
    // (the walls are as they were, and the pillars that had no room are missing)
    expect(world.getBlock(CX + 4, FLOOR + 3, CZ + 3)).toBe(B.STONE);
    run(s, realm, GATE_SECONDS + 2);
    expect(world.getBlock(CX + 4, FLOOR + 3, CZ + 3)).toBe(B.STONE);
    expect(world.getBlock(CX + 4, FLOOR + 3, CZ - 3)).toBe(B.STONE);
  });

  it('takes the gate down when somebody steps out of a sealed gauntlet, even though it had time left', () => {
    const { s, world, realm, slot } = enter();
    // (the gate is held open past the minute it gives the party)
    const keep = (): void => {
      for (const g of inside(realm).gates.values()) g.left = 100000;
    };
    keep();
    s.vitals.health = 1000;
    run(s, realm, 9);
    for (let wave = 0; wave < GAUNTLET_DEFS.uncommon.waves.length; wave++) {
      keep();
      killWave(realm, slot);
      s.vitals.health = 1000;
      run(s, realm, 7);
    }
    keep();
    expect(inside(realm).runs.get(slot)!.phase).toBe('sealed');
    expect(inside(realm).gates.size).toBe(1);
    expect(count(world, B.PORTAL_FAINT)).toBe(12);
    const a = generator.gauntletArena(slot)!;
    s.teleport(a.x + 0.5, ARENA_FLOOR + 1, a.z + ARENA_EXIT_Z + 0.5, 0, 0);
    run(s, realm, 0.3);
    expect(realm.copyAt(s)).toBe(-1);
    expect(inside(realm).gates.size).toBe(0);
    expect(count(world, B.PORTAL_FAINT)).toBe(0);
    expect(count(world, B.OBSIDIAN)).toBe(0);
    expect(count(world, B.STONE_BRICKS)).toBe(0);
  });

  it('leaves the gate standing if somebody steps out while the fight is still on', () => {
    const { s, world, realm, slot } = enter();
    for (const g of inside(realm).gates.values()) g.left = 100000;
    run(s, realm, 9);
    expect(inside(realm).runs.get(slot)!.phase).toBe('fighting');
    const a = generator.gauntletArena(slot)!;
    s.teleport(a.x + 0.5, ARENA_FLOOR + 1, a.z + ARENA_EXIT_Z + 0.5, 0, 0);
    run(s, realm, 0.3);
    expect(realm.copyAt(s)).toBe(-1);
    expect(inside(realm).gates.size).toBe(1);
    expect(count(world, B.PORTAL_FAINT)).toBe(12);
  });

  it('clears a gate that no longer has an owner (the server stopped with it open) when somebody comes out of a finished gauntlet by it', () => {
    const made = enter();
    const { world, realm, s, slot } = made;
    // The server "restarts": no gate is known, the blocks are all that is left.
    inside(realm).gates.clear();
    expect(count(world, B.PORTAL_FAINT)).toBe(12);
    s.vitals.health = 1000;
    run(s, realm, 9);
    for (let wave = 0; wave < GAUNTLET_DEFS.uncommon.waves.length; wave++) {
      killWave(realm, slot);
      s.vitals.health = 1000;
      run(s, realm, 7);
    }
    const a = generator.gauntletArena(slot)!;
    s.teleport(a.x + 0.5, ARENA_FLOOR + 1, a.z + ARENA_EXIT_Z + 0.5, 0, 0);
    run(s, realm, 0.3);
    expect(realm.copyAt(s)).toBe(-1);
    expect(count(world, B.PORTAL_FAINT)).toBe(0);
  });

  it('clears a portal that no gate owns (what an open gate leaves when the server stops)', () => {
    const { s, world, realm } = make();
    for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy <= 2; dy++) world.setBlock(CX + 4, FLOOR + 1 + dy, CZ + dz, B.PORTAL);
    for (let dz = -2; dz <= 2; dz++) for (const dy of [-1, 3]) world.setBlock(CX + 4, FLOOR + 1 + dy, CZ + dz, B.OBSIDIAN);
    s.teleport(CX + 4.5, FLOOR + 1, CZ + 0.5, -Math.PI / 2, 0);
    run(s, realm, 0.3);
    expect(realm.copyAt(s)).toBe(-1);
    expect(count(world, B.PORTAL)).toBe(0);
  });
});
