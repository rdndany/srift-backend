/**
 * The town wheel, played the way Rust's Big Wheel is. One wheel stands in the town. Anyone at a
 * terminal puts Auren on 1, 3, 5, 10 or 20. The wheel spins for everyone at once. You are paid
 * only when it stops on your number: your stake back, plus the stake once for that number
 * (100 on 1 is 200, 100 on 3 is 400). Anyone else loses the stake. The server pays the win.
 * Nobody's purse is taken to pay someone else.
 *
 * Twenty-five slices, clockwise from the top: twelve 1s, six 3s, four 5s, two 10s and one 20. A 3 never
 * sits beside another 3. Every slice is a number you can bet on.
 */
import type { Solid, SolidBox } from './physics';

export const WHEEL_SLICES = [1, 3, 1, 10, 1, 3, 1, 5, 1, 5, 3, 1, 10, 1, 3, 1, 5, 1, 3, 1, 20, 1, 3, 1, 5] as const;

export const WHEEL_NUMBERS = [1, 3, 5, 10, 20] as const;

/** Any whole amount in this range. The purse still has to cover it. */
export const WHEEL_MIN_BET = 1;
export const WHEEL_MAX_BET = 1_000_000;

/** How long the terminals take bets, then how long the wheel takes to stop. */
export const WHEEL_EVERY_SEC = 20;
export const WHEEL_TURN_SEC = 6;

/** Paint of each number: yellow 1, green 3, blue 5, purple 10, red-orange 20. */
export const WHEEL_COLORS: Readonly<Record<number, string>> = {
  1: '#e2c14a',
  3: '#3e9a46',
  5: '#3b78d0',
  10: '#8b46c8',
  20: '#e15a2a',
};

/**
 * A wheel court: a fenced, paved place of its own in a town (like the training yard) with the wheel at the back, the three betting stones
 * in a row in front of it, and a gate with a gravel path to the street. Blocks, inclusive. The wheel faces north (world -Z), so the
 * stones stand to the north of it and the gate leads in from the north or the west.
 */
export interface WheelCourt {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Which fence has the gate, and the coordinate along that fence of the middle of the three-block opening. */
  gate: 'n' | 'w';
  gateAt: number;
  /** The gravel path from the gate to the street. */
  path: { x0: number; z0: number; x1: number; z1: number };
}

/** The Dawnwatch court: east of the Landing, so it is the first thing a new arrival sees. World x and z. */
export const DAWNWATCH_COURT: WheelCourt = { x0: 12, z0: 19, x1: 26, z1: 33, gate: 'w', gateAt: 25, path: { x0: 7, z0: 25, x1: 11, z1: 25 } };

/** The Highmarket court, inside the north gate of the town. Measured from the middle of the outpost. */
export const HIGHMARKET_COURT: WheelCourt = { x0: 4, z0: -14, x1: 14, z1: -3, gate: 'n', gateAt: 9, path: { x0: 5, z0: -15, x1: 9, z1: -15 } };

/** Where the wheel's block is in a court: in the middle, with room behind it for its stand and the fence. */
export const courtWheel = (c: WheelCourt): { x: number; z: number } => ({ x: Math.floor((c.x0 + c.x1) / 2), z: c.z1 - 3 });

/** The three betting stones of a court: a row two blocks north of the wheel. */
export const courtTerminals = (c: WheelCourt): { x: number; z: number }[] => {
  const w = courtWheel(c);
  return [-3, 0, 3].map((dx) => ({ x: w.x + dx, z: w.z - 2 }));
};
export interface WheelTerminal {
  x: number;
  y: number;
  z: number;
}

/** One wheel and the terminals that bet on it. */
export interface WheelTableDef {
  id: string;
  x: number;
  y: number;
  z: number;
  terminals: WheelTerminal[];
}

/** What the client draws, and what a terminal's window is told. */
export interface WheelView {
  x: number;
  y: number;
  z: number;
  /** The slice it rests on, or the one it is spinning toward. */
  index: number;
  /**
   * Where the pointer sits inside that slice, 0 at one edge and 1 at the other.
   * It catches near an edge and stays off the line between two slices.
   */
  seat: number;
  /** 0..1 through the spin. 0 while it is still and taking bets. */
  spin: number;
  /** Seconds until the next spin. 0 while it is spinning. */
  wait: number;
}

/** One number this player has money on for the next spin. A second stake on the same number is added to it. */
export interface WheelStake {
  mult: number;
  amount: number;
}

export interface WheelWindowView {
  x: number;
  y: number;
  z: number;
  wait: number;
  spinning: boolean;
  /** This player's stakes on the next spin, one line per number. */
  bets: WheelStake[];
  /** The numbers the wheel has stopped on, newest first. */
  history: number[];
}

/** How many finished spins the terminal remembers. */
const WHEEL_HISTORY = 8;

interface PlacedBet {
  name: string;
  mult: number;
  amount: number;
}

interface Table {
  def: WheelTableDef;
  spinAt: number;
  turnUntil: number;
  index: number;
  /** Where the pointer rests inside `index`. See `wheelSeat`. */
  seat: number;
  bets: PlacedBet[];
  /** Newest first. */
  history: number[];
}

export interface WheelRound {
  x: number;
  y: number;
  z: number;
  index: number;
  mult: number;
  wins: { name: string; payout: number }[];
  losses: { name: string; amount: number; mult: number }[];
}

export function isWheelBet(n: number): boolean {
  return Number.isInteger(n) && n >= WHEEL_MIN_BET && n <= WHEEL_MAX_BET;
}

export function isWheelNumber(n: number): boolean {
  return (WHEEL_NUMBERS as readonly number[]).includes(n);
}

/** What a hit pays: the stake back, plus the stake once for the number. A miss pays nothing. */
export function wheelPayout(bet: number, mult: number): number {
  return bet + bet * mult;
}

/** Which slice a spin lands on. `rand` returns a number in [0, 1). */
export function wheelRoll(rand: () => number): number {
  const n = WHEEL_SLICES.length;
  return Math.min(n - 1, Math.floor(rand() * n));
}

/**
 * The wheel as something a body cannot walk through. The disc is a vertical circle facing the
 * terminals (world -Z). The post and the foot sit behind it. `x, y, z` is the wheel's block.
 */
export function wheelSolid(x: number, y: number, z: number): Solid {
  const rise = 2.55;
  const discZ = -0.06;
  const thick = 0.7;
  const R = 1.22;
  const boxes: SolidBox[] = [];
  for (let i = -4; i <= 4; i++) {
    const dy = i * 0.28;
    const hx = Math.sqrt(Math.max(0, R * R - dy * dy)) * 0.96;
    boxes.push([0, rise + dy, discZ, hx * 2, 0.3, thick]);
  }
  boxes.push([0, rise - 1.2, 0.24, 0.34, 2.4, 0.22]);
  boxes.push([0, rise - 2.45, 0.5, 1.0, 0.28, 1.05]);
  boxes.push([0, rise - 1.85, 0.24, 0.9, 1.0, 0.14]);
  return { x: x + 0.5, y, z: z + 0.5, r: 0.02, h: 0.05, reach: 1.8, boxes };
}

/**
 * Where the pointer rests inside the slice. Rust's flapper stops on a peg, so this is near one
 * edge or the other, and far enough in that it is never on the line between two slices.
 * `rand` returns a number in [0, 1).
 */
export function wheelSeat(rand: () => number): number {
  const inset = 0.14 + rand() * 0.18;
  return rand() < 0.5 ? inset : 1 - inset;
}

/**
 * Every town wheel. Bets are taken until `spinAt`, then one spin pays whoever backed the number
 * it stops on. A player may stake several numbers, and a second stake on a number is added to the first.
 */
export class TownWheels {
  private tables: Table[] = [];

  constructor(defs: readonly WheelTableDef[], now: number) {
    this.load(defs, now);
  }

  load(defs: readonly WheelTableDef[], now: number): void {
    this.tables = defs.map((def) => ({ def, spinAt: now + WHEEL_EVERY_SEC * 1000, turnUntil: 0, index: 0, seat: 0.18, bets: [], history: [] }));
  }

  private tableAt(x: number, y: number, z: number): Table | null {
    return this.tables.find((t) => t.def.terminals.some((s) => s.x === x && s.y === y && s.z === z)) ?? null;
  }

  /** Put `amount` on `mult` for the next spin. A string is why it was refused (nothing was recorded). */
  addBet(x: number, y: number, z: number, name: string, mult: number, amount: number, now: number): string | null {
    const t = this.tableAt(x, y, z);
    if (!t) return 'There is no wheel here.';
    if (t.turnUntil > now) return 'The wheel is turning.';
    const same = t.bets.find((b) => b.name === name && b.mult === mult);
    const next = (same?.amount ?? 0) + amount;
    if (next > WHEEL_MAX_BET) return 'That number cannot hold more than 1,000,000 Auren.';
    if (same) same.amount = next;
    else t.bets.push({ name, mult, amount });
    return null;
  }

  /** What this player has on the next spin here, if anything. */
  betOf(x: number, y: number, z: number, name: string): PlacedBet | null {
    return this.tableAt(x, y, z)?.bets.find((b) => b.name === name) ?? null;
  }

  /** What the terminal's window shows. Null when this block is not a terminal. */
  window(x: number, y: number, z: number, name: string, now: number): WheelWindowView | null {
    const t = this.tableAt(x, y, z);
    if (!t) return null;
    const spinning = t.turnUntil > now;
    const bets = t.bets
      .filter((b) => b.name === name)
      .map((b) => ({ mult: b.mult, amount: b.amount }))
      .sort((a, b) => a.mult - b.mult);
    return {
      x, y, z,
      wait: spinning ? 0 : Math.max(0, (t.spinAt - now) / 1000),
      spinning,
      bets,
      history: t.history.slice(),
    };
  }

  /**
   * Start any spin that is due. The bets on it are cleared here; the caller pays `wins` and tells
   * `losses` they missed.
   */
  tick(now: number, rand: () => number): WheelRound[] {
    const out: WheelRound[] = [];
    for (const t of this.tables) {
      if (t.turnUntil > 0) {
        if (now >= t.turnUntil) t.turnUntil = 0;
        continue;
      }
      if (now < t.spinAt) continue;
      const index = wheelRoll(rand);
      const seat = wheelSeat(rand);
      const mult = WHEEL_SLICES[index];
      const wins: WheelRound['wins'] = [];
      const losses: WheelRound['losses'] = [];
      for (const b of t.bets) {
        if (b.mult === mult) wins.push({ name: b.name, payout: wheelPayout(b.amount, b.mult) });
        else losses.push({ name: b.name, amount: b.amount, mult: b.mult });
      }
      t.bets = [];
      t.history = [mult, ...t.history].slice(0, WHEEL_HISTORY);
      t.index = index;
      t.seat = seat;
      t.turnUntil = now + WHEEL_TURN_SEC * 1000;
      t.spinAt = t.turnUntil + WHEEL_EVERY_SEC * 1000;
      out.push({ x: t.def.x, y: t.def.y, z: t.def.z, index, mult, wins, losses });
    }
    return out;
  }

  /** Every wheel a client should draw. */
  views(now: number): WheelView[] {
    return this.tables.map((t) => {
      const spinning = t.turnUntil > now;
      return {
        x: t.def.x,
        y: t.def.y,
        z: t.def.z,
        index: t.index,
        seat: t.seat,
        spin: spinning ? 1 - (t.turnUntil - now) / (WHEEL_TURN_SEC * 1000) : 0,
        wait: spinning ? 0 : Math.max(0, (t.spinAt - now) / 1000),
      };
    });
  }

  /** Packed `x, y, z, index, seat percent, spin percent, wait in tenths of a second` for a snapshot. */
  pack(now: number, x: number, z: number, range: number): number[] {
    const out: number[] = [];
    for (const v of this.views(now)) {
      if (Math.abs(v.x - x) > range || Math.abs(v.z - z) > range) continue;
      out.push(
        v.x, v.y, v.z, v.index,
        Math.round(Math.min(0.92, Math.max(0.08, v.seat)) * 100),
        Math.round(Math.min(1, Math.max(0, v.spin)) * 100),
        Math.round(v.wait * 10),
      );
    }
    return out;
  }
}

/** Read a packed snapshot list back into views. */
export function unpackWheels(packed: readonly number[]): WheelView[] {
  const out: WheelView[] = [];
  for (let i = 0; i + 6 < packed.length; i += 7) {
    out.push({
      x: packed[i],
      y: packed[i + 1],
      z: packed[i + 2],
      index: packed[i + 3],
      seat: packed[i + 4] / 100,
      spin: packed[i + 5] / 100,
      wait: packed[i + 6] / 10,
    });
  }
  return out;
}
