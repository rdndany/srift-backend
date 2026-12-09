import { describe, expect, it } from 'vitest';
import {
  ADVENTURE_SEED,
  AdventureWorldGenerator,
  B,
  CHUNK_SIZE,
  GameSession,
  PLAYER_WIDTH,
  createBody,
  stepPlayer,
  HeadlessWorld,
  Player,
  TownWheels,
  WHEEL_MAX_BET,
  WHEEL_MIN_BET,
  WHEEL_NUMBERS,
  WHEEL_SLICES,
  WHEEL_STONE,
  WorldGenerator,
  blockIndex,
  makeGenerator,
  outpostById,
  parseSessionMessage,
  unpackWheels,
  wheelPayout,
  wheelRoll,
  wheelSeat,
  wheelSolid,
} from './index';

const SEED = 1337;
const FLOOR = 100;
const STONE = { x: 8, y: FLOOR + 1, z: 8 };

function make(rand: () => number = () => 0) {
  const generator = new WorldGenerator(SEED);
  const world = new HeadlessWorld(generator);
  for (let x = -4; x <= 40; x++)
    for (let z = -8; z <= 20; z++) {
      for (let y = FLOOR + 1; y < FLOOR + 16; y++) world.setBlock(x, y, z, B.AIR);
      world.setBlock(x, FLOOR, z, B.STONE);
    }
  world.setBlock(STONE.x, STONE.y, STONE.z, WHEEL_STONE);
  const s = new GameSession({ seed: SEED, world, generator, naturalSpawning: false, rand, mode: 'survival' });
  s.finishLoading();
  s.teleport(STONE.x + 0.5, FLOOR + 1, STONE.z + 1.5, 0, 0);
  s.realm.wheels.load([{ id: 'test', x: STONE.x, y: STONE.y, z: STONE.z - 2, terminals: [STONE] }], 1_000);
  s.realm.clock = () => 1_000;
  s.drainEvents();
  return s;
}

describe('the town wheel', () => {
  it('has the twenty-five slices of the Rust wheel', () => {
    expect(WHEEL_SLICES).toHaveLength(25);
    const count = (n: number) => WHEEL_SLICES.filter((m) => m === n).length;
    expect(count(1)).toBe(12);
    expect(count(3)).toBe(6);
    expect(count(5)).toBe(4);
    expect(count(10)).toBe(2);
    expect(count(20)).toBe(1);
    for (let i = 0; i < WHEEL_SLICES.length; i++) {
      if (WHEEL_SLICES[i] === 3) expect(WHEEL_SLICES[(i + 1) % WHEEL_SLICES.length]).not.toBe(3);
    }
    expect([...WHEEL_SLICES]).toEqual([1, 3, 1, 10, 1, 3, 1, 5, 1, 5, 3, 1, 10, 1, 3, 1, 5, 1, 3, 1, 20, 1, 3, 1, 5]);
    expect(WHEEL_NUMBERS).toEqual([1, 3, 5, 10, 20]);
    expect(wheelPayout(100, 1)).toBe(200);
    expect(wheelPayout(100, 3)).toBe(400);
    expect(wheelPayout(100, 10)).toBe(1100);
    expect(wheelRoll(() => 0)).toBe(0);
  });

  it('stops the pointer near an edge of the slice, never on the line between two', () => {
    const seq = (...values: number[]) => {
      let i = 0;
      return () => values[i++] ?? 0;
    };
    expect(wheelSeat(seq(0, 0))).toBeCloseTo(0.14);
    expect(wheelSeat(seq(0, 0.6))).toBeCloseTo(0.86);
    for (let i = 0; i < 40; i++) {
      const seat = wheelSeat(Math.random);
      expect(seat).toBeGreaterThanOrEqual(0.14);
      expect(seat).toBeLessThanOrEqual(0.86);
      expect(seat <= 0.32 || seat >= 0.68).toBe(true);
    }
    const wheels = new TownWheels([{ id: 't', x: 0, y: 1, z: 0, terminals: [{ x: 1, y: 1, z: 1 }] }], 1_000);
    wheels.tick(21_000, () => 0);
    const view = wheels.views(21_000)[0];
    expect(view.seat).toBeCloseTo(0.14);
    const back = unpackWheels(wheels.pack(21_000, 0, 0, 80));
    expect(back[0]).toMatchObject({ index: 0, seat: 0.14 });
  });

  it('pays only the players who backed the number it stops on', () => {
    let now = 1_000;
    const wheels = new TownWheels([{ id: 't', x: 0, y: 1, z: 0, terminals: [{ x: 1, y: 1, z: 1 }] }], now);
    expect(wheels.addBet(1, 1, 1, 'Ada', 1, 100, now)).toBeNull();
    expect(wheels.addBet(1, 1, 1, 'Ada', 1, 40, now)).toBeNull();
    expect(wheels.addBet(1, 1, 1, 'Ada', 3, 10, now)).toBeNull();
    expect(wheels.addBet(1, 1, 1, 'Bo', 20, 50, now)).toBeNull();
    expect(wheels.window(1, 1, 1, 'Ada', now)?.bets).toEqual([
      { mult: 1, amount: 140 },
      { mult: 3, amount: 10 },
    ]);
    now += 20_000;
    const rounds = wheels.tick(now, () => 0);
    expect(rounds).toHaveLength(1);
    expect(rounds[0].mult).toBe(1);
    expect(rounds[0].wins).toEqual([{ name: 'Ada', payout: 280 }]);
    expect(rounds[0].losses).toEqual([
      { name: 'Ada', amount: 10, mult: 3 },
      { name: 'Bo', amount: 50, mult: 20 },
    ]);
    expect(wheels.window(1, 1, 1, 'Ada', now)?.history).toEqual([1]);
    expect(wheels.addBet(1, 1, 1, 'Ada', 5, 10, now)).toBe('The wheel is turning.');
  });

  it('takes the stake when you bet, and a 1× hit on the next spin returns 200', () => {
    const s = make();
    s.addCoins(100);
    s.drainEvents();
    s.apply({ t: 'wheel', amount: 100, mult: 1, ...STONE });
    expect(s.coins).toBe(0);
    s.realm.clock = () => 21_000;
    s.realm.wheelRand = () => 0;
    const rounds = s.realm.wheels.tick(21_000, s.realm.wheelRand);
    expect(rounds[0].wins).toEqual([{ name: s.name, payout: 200 }]);
    s.addCoins(rounds[0].wins[0].payout);
    expect(s.coins).toBe(200);
  });

  it('keeps the win in hand until the wheel has stopped', () => {
    const s = make();
    s.addCoins(100);
    s.apply({ t: 'wheel', amount: 100, mult: 1, ...STONE });
    s.realm.wheelRand = () => 0;
    s.realm.clock = () => 21_000;
    s.realm.update(0.05, [s]);
    expect(s.coins).toBe(0);
    s.realm.clock = () => 27_000;
    s.realm.update(0.05, [s]);
    expect(s.coins).toBe(200);
    expect(s.drainEvents().some((e) => e.t === 'toast' && e.text.includes('200'))).toBe(true);
  });

  it('keeps the stake when the wheel stops on a different number', () => {
    const s = make();
    s.addCoins(100);
    s.apply({ t: 'wheel', amount: 100, mult: 20, ...STONE });
    expect(s.coins).toBe(0);
    const rounds = s.realm.wheels.tick(21_000, () => 0);
    expect(rounds[0].mult).toBe(1);
    expect(rounds[0].wins).toEqual([]);
    expect(rounds[0].losses).toEqual([{ name: s.name, amount: 100, mult: 20 }]);
    expect(s.coins).toBe(0);
  });

  it('refuses a guest, a stake you do not have, and a number that is not on the wheel', () => {
    const s = make();
    s.addCoins(50);
    s.apply({ t: 'wheel', amount: 100, mult: 1, ...STONE });
    expect(s.coins).toBe(50);
    expect(parseSessionMessage({ t: 'wheel', amount: 100, mult: 7, ...STONE })).toBeNull();
    expect(parseSessionMessage({ t: 'wheel', amount: 37, mult: 5, ...STONE })).toMatchObject({ t: 'wheel', amount: 37, mult: 5 });
    expect(parseSessionMessage({ t: 'wheel', amount: 0, mult: 1, ...STONE })).toBeNull();
    expect(parseSessionMessage({ t: 'wheel', amount: WHEEL_MAX_BET + 1, mult: 1, ...STONE })).toBeNull();
    expect(WHEEL_MIN_BET).toBe(1);
    const guest = new Player(s.realm, { account: null, name: 'Bot', mode: 'survival' });
    guest.finishLoading();
    guest.addCoins(100);
    guest.teleport(STONE.x + 0.5, FLOOR + 1, STONE.z + 1.5, 0, 0);
    guest.apply({ t: 'wheel', amount: 100, mult: 1, ...STONE });
    expect(guest.coins).toBe(100);
  });

  it('stops a body that walks into the wheel', () => {
    const floor = { getBlock: (_x: number, y: number, _z: number): number => (y < 1 ? B.STONE : B.AIR) };
    const solid = wheelSolid(8, 1, 8);
    const walk = { forward: 1, strafe: 0, jump: false, sprint: false, sneak: false, fly: false, flyDown: false, yaw: Math.PI, solids: [solid] };
    const into = createBody(8.5, 1, 5);
    for (let i = 0; i < 200; i++) stepPlayer(floor, into, walk, 1 / 20);
    expect(into.z).toBeLessThan(8.5 - 0.2);
    expect(into.z).toBeGreaterThan(6);
    const past = createBody(8.5, 1, 5);
    for (let i = 0; i < 200; i++) stepPlayer(floor, past, { ...walk, solids: undefined }, 1 / 20);
    expect(past.z).toBeGreaterThan(into.z + 2);
    const beside = createBody(8.5 + 2.4, 1, 5);
    for (let i = 0; i < 200; i++) stepPlayer(floor, beside, walk, 1 / 20);
    expect(beside.z).toBeGreaterThan(10);
    expect(solid.reach ?? 0).toBeGreaterThan(PLAYER_WIDTH);
  });

  it('stands in Dawnwatch and Highmarket, and not in Ashbrook', () => {
    const gen = makeGenerator(ADVENTURE_SEED, 'adventure') as AdventureWorldGenerator;
    const ash = outpostById('ashbrook')!;
    const tables = gen.wheelTables();
    expect(tables.map((t) => t.id)).toEqual(['dawnwatch', 'highmarket']);
    const cache = new Map<string, Uint16Array>();
    const at = (x: number, y: number, z: number): number => {
      const cx = Math.floor(x / CHUNK_SIZE);
      const cz = Math.floor(z / CHUNK_SIZE);
      const k = `${cx},${cz}`;
      let c = cache.get(k);
      if (!c) cache.set(k, (c = gen.generateChunk(cx, cz)));
      return c[blockIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)];
    };
    for (const table of tables) {
      expect(Math.hypot(table.x - ash.x, table.z - ash.z)).toBeGreaterThan(40);
      expect(at(table.x, table.y, table.z)).toBe(B.AIR);
      for (const spot of table.terminals) {
        expect(Math.hypot(spot.x - ash.x, spot.z - ash.z)).toBeGreaterThan(40);
        expect(at(spot.x, spot.y, spot.z)).toBe(WHEEL_STONE);
      }
    }
  });
});
