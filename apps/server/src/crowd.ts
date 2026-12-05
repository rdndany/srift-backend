import { CLASS_IDS, STEP, type ClassId, type NetInput, type NetServerMessage } from '@solrift/shared';
import type { GameRoom, RoomConnection } from './room';

/**
 * The crowd: a few of the server's own characters that walk about and talk, so a quiet server is not an empty one.
 *
 * What they are, and are not:
 *  - They are guests. No wallet, no account: they cannot earn $SOLRIFT, win an achievement, be on a leaderboard, use the
 *    Auction House or keep anything (nothing of theirs is ever saved).
 *  - They give way. The more real players there are, the fewer of them (none at `fadeAt` real players), and a real player
 *    who finds the room full takes the place of one of them.
 *  - They are counted in the number of players the server reports (`GameRoom.playerCount`), and the server says how many of those are
 *    bots (`bots` in its health, welcome and market replies). The whitepaper (Fair play) says the server runs bots.
 *  - They say nothing about the token, about money or about anything that is true of the game only if it is checked.
 *  - Asked whether they are bots, they say so.
 *
 * Off unless `BOTS=1`. They are driven from the room's own tick, with the same input a browser would send.
 */
export interface CrowdOptions {
  /** Most that are ever in the room at once. */
  max: number;
  /** The number of real players at which the crowd is gone. */
  fadeAt: number;
  rand?: () => number;
  /** How fast they come, go and talk, as a multiple of the usual pace (tests use more than 1). Default 1. */
  pace?: number;
}

// ---- who they are -------------------------------------------------------------------------------------------------

const FIRST = [
  'Kael', 'Mira', 'Tobi', 'Nyx', 'Ravi', 'Lena', 'Orin', 'Jules', 'Sana', 'Dex', 'Iris', 'Bram', 'Zara', 'Finn', 'Luka', 'Wren',
  'Elio', 'Maya', 'Kiro', 'Alma', 'Soren', 'Pia', 'Ivo', 'Noor', 'Cass', 'Teo', 'Ada', 'Rook', 'Vera', 'Milo', 'Hana', 'Arlo',
  'Dara', 'Nico', 'Sage', 'Lior', 'Tess', 'Ezra', 'Yuki', 'Otto', 'Remy', 'Juno', 'Cato', 'Lux', 'Pax', 'Moss', 'Ember', 'Rho',
];
const TAIL = ['', '', '', '_', '.', 'x', '99', '7', '42', '_gg', 'xo', '_mc', 'plays', 'Z', '88', '_', 'official', 'tv'];

// ---- what they say ------------------------------------------------------------------------------------------------

/** Idle talk. Only things that are always true or are plain talk: no facts about the game that could be wrong, nothing about the token. */
const AMBIENT = [
  'o/', 'hey all', 'hello', 'gm', 'hi hi', 'lol', 'haha', 'nice', 'gg', 'brb', 'back', 'ok', 'hmm', 'wait what',
  'this town looks good at night', 'the sunset here is so nice', 'night is rough without a torch', 'anyone else love the music here',
  'i keep getting lost lol', 'forgot where i put my stuff again', 'my bag is always full', 'ugh so much to craft',
  'just exploring for a bit', 'the lamps look really nice', 'love the houses here', 'is it just me or is it dark already',
  'how is everyone doing', 'quiet in here today', 'chill evening', 'good vibes', 'okay one more run then bed',
  'lag spike for a sec', 'ping is fine for me', 'who made this town its so cozy', 'taking a break', 'what are you all up to',
];

export const CROWD_LINES = { ambient: AMBIENT, greetings: [] as string[], chatty: [] as string[], honest: [] as string[] };
const GREETINGS = ['hey', 'hi', 'hello', 'welcome', 'o/', 'hey there', 'hi!', 'welcome in', 'sup'];
const CHATTY = ['lol', 'haha yeah', 'true', 'same', 'ha', 'fair', 'hmm maybe', 'yeah', 'nice', 'oh nice', 'for real', 'agreed'];
const HONEST = [
  'yeah, im one of the server bots',
  'yep, a bot. the server keeps a few of us around so it is not empty',
  'im a bot yeah, here to keep the place company',
];
CROWD_LINES.greetings = GREETINGS;
CROWD_LINES.chatty = CHATTY;
CROWD_LINES.honest = HONEST;
/** A line that asks whether somebody is a bot, a person or an AI. */
const ASKS_BOT = /\b(bot|bots|npc|ai|real|human|robot|person|fake)\b/i;
const ASKS_YOU = /\b(are|r|u|you|ur|is)\b/i;

// ---- one of them ---------------------------------------------------------------------------------------------------

type Mood = 'walk' | 'stand' | 'look';

interface Bot {
  name: string;
  cls: ClassId;
  id: number | null;
  conn: RoomConnection;
  seq: number;
  /** Where it was last told it stood (from its own snapshots, as a browser would know). */
  x: number;
  z: number;
  dead: boolean;
  yaw: number;
  mood: Mood;
  /** Ticks left in this mood. */
  moodLeft: number;
  /** Where it stood when it was last checked, to notice a wall. */
  lastX: number;
  lastZ: number;
  stuck: number;
  jumpLeft: number;
  nextTalk: number;
  /** What it will say, and the tick to say it. */
  said: { at: number; text: string }[];
  /** The tick it leaves at (-1: not leaving). */
  leaveAt: number;
  /** The tick its stay ends at. */
  stayUntil: number;
}

function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length) % list.length]!;
}

export class Crowd {
  private readonly bots: Bot[] = [];
  private readonly rand: () => number;
  private tickNo = 0;
  private nextJoin = 0;
  /** Where they stay around: where the first one stood once it was in the world. */
  private home: { x: number; z: number } | null = null;
  private readonly framesPerTick: number;
  /** How far from `home` they wander. */
  private readonly radius = 34;
  private lastSay = 0;

  constructor(
    private readonly room: GameRoom,
    private readonly opts: CrowdOptions,
  ) {
    this.rand = opts.rand ?? Math.random;
    this.framesPerTick = Math.max(1, Math.round(1 / STEP / room.tickHz));
    room.onTick(() => this.tick());
  }

  /** The room ids of the ones that are in (for tests and logs). */
  get ids(): number[] {
    return this.bots.flatMap((b) => (b.id === null ? [] : [b.id]));
  }

  get size(): number {
    return this.bots.filter((b) => b.id !== null).length;
  }

  /** How many there should be: all of them (`max`, which is also the least) until `fadeAt` real players are here, then none. */
  target(): number {
    return this.room.realCount >= this.opts.fadeAt ? 0 : this.opts.max;
  }

  /** Seconds of the game's own clock, whatever the pace (what the body does: walking, turning, jumping). */
  private real(s: number): number {
    return Math.max(1, Math.round(s * this.room.tickHz));
  }

  /** Seconds of the crowd's own life (coming, going, talking): the pace speeds these up in tests. */
  private secs(s: number): number {
    return Math.max(1, Math.round((s * this.room.tickHz) / (this.opts.pace ?? 1)));
  }

  private tick(): void {
    this.tickNo++;
    if (this.tickNo % this.room.tickHz === 0) this.manage();
    for (const b of this.bots) if (b.id !== null) this.act(b);
  }

  // ---- coming and going -------------------------------------------------------------------------------------------

  private manage(): void {
    const target = this.target();
    const here = this.bots.filter((b) => b.leaveAt < 0);
    // Too many: somebody leaves, a little after the others notice (never all at once).
    if (here.length > target) {
      const who = pick(this.rand, here);
      who.leaveAt = this.tickNo + this.secs(4 + this.rand() * 26);
    }
    // Their stay is over (leaving only when the others are enough that the place is not left bare: a new one comes soon after).
    for (const b of this.bots) if (b.leaveAt < 0 && b.id !== null && this.tickNo >= b.stayUntil) b.leaveAt = this.tickNo + this.secs(2 + this.rand() * 10);
    for (const b of [...this.bots]) {
      if (b.leaveAt >= 0 && this.tickNo >= b.leaveAt) this.remove(b);
    }
    // Too few: one comes in every few seconds while the room is far short (a start, or a lot left), then now and then to replace one.
    const staying = this.bots.filter((b) => b.leaveAt < 0).length;
    if (staying < target && this.tickNo >= this.nextJoin) {
      this.add();
      this.nextJoin = this.tickNo + (staying < target - 1 ? this.secs(1 + this.rand() * 3) : this.secs(6 + this.rand() * 20));
    }
  }

  private makeName(): string {
    const taken = new Set([...this.bots.map((b) => b.name.toLowerCase())]);
    for (let n = 0; n < 40; n++) {
      const name = `${pick(this.rand, FIRST)}${pick(this.rand, TAIL)}`.slice(0, 16);
      if (!taken.has(name.toLowerCase())) return name;
    }
    return `${pick(this.rand, FIRST)}${Math.floor(this.rand() * 900 + 100)}`;
  }

  private add(): void {
    const bot: Bot = {
      name: this.makeName(),
      cls: pick(this.rand, CLASS_IDS),
      id: null,
      conn: undefined as unknown as RoomConnection,
      seq: 0,
      x: 0,
      z: 0,
      dead: false,
      yaw: this.rand() * Math.PI * 2,
      mood: 'stand',
      moodLeft: this.secs(1 + this.rand() * 4),
      lastX: 0,
      lastZ: 0,
      stuck: 0,
      jumpLeft: 0,
      nextTalk: this.tickNo + this.secs(20 + this.rand() * 120),
      said: [],
      leaveAt: -1,
      stayUntil: this.tickNo + this.secs(600 + this.rand() * 2400),
    };
    bot.conn = {
      send: (m: NetServerMessage) => this.hear(bot, m),
      close: () => {
        // The room put it out (full, or a restart): forget it.
        const at = this.bots.indexOf(bot);
        if (at >= 0) this.bots.splice(at, 1);
        bot.id = null;
      },
    };
    this.bots.push(bot);
    const id = this.room.joinCrowd(bot.conn, bot.name, bot.cls);
    if (id === null) {
      const at = this.bots.indexOf(bot);
      if (at >= 0) this.bots.splice(at, 1);
      return;
    }
    bot.id = id;
  }

  private remove(bot: Bot): void {
    const at = this.bots.indexOf(bot);
    if (at >= 0) this.bots.splice(at, 1);
    if (bot.id !== null) this.room.leave(bot.id);
    bot.id = null;
  }

  /** Take them all out (the server is stopping, or the crowd is switched off). */
  clear(): void {
    for (const b of [...this.bots]) this.remove(b);
  }

  // ---- what it hears -----------------------------------------------------------------------------------------------

  private hear(bot: Bot, m: NetServerMessage): void {
    if (m.t === 'snap') {
      bot.x = m.you.x;
      bot.z = m.you.z;
      bot.dead = m.you.screen === 'dead';
      if (!this.home && !bot.dead) this.home = { x: m.you.x, z: m.you.z };
      return;
    }
    // Every one of them is sent the same chat: only the first of them listens, and picks who answers.
    const live = this.bots.filter((b) => b.id !== null);
    if (live[0] !== bot) return;
    const speaker = (): Bot => pick(this.rand, live);
    if (m.t === 'notice') {
      // A real person came in (the crowd's own comings and goings, and "left", are not greeted).
      const joined = /^(.+) joined$/.exec(m.text);
      if (joined && !this.bots.some((b) => b.name === joined[1]) && this.rand() < 0.6) this.say(speaker(), pick(this.rand, GREETINGS), 3 + this.rand() * 10);
      return;
    }
    if (m.t === 'chat' && (m.ch === 'say' || m.ch === undefined)) {
      if (this.bots.some((b) => b.name === m.from)) return; // one of them talking: nothing to answer
      const named = live.find((b) => new RegExp(`\\b${b.name.replace(/[^\p{L}\p{N}]/gu, '.')}\\b`, 'iu').test(m.text));
      // Asked whether somebody is a bot: it says so, and always truthfully.
      if (ASKS_BOT.test(m.text) && ASKS_YOU.test(m.text)) {
        this.say(named ?? speaker(), pick(this.rand, HONEST), 2 + this.rand() * 4);
        return;
      }
      if (named) this.say(named, pick(this.rand, CHATTY), 3 + this.rand() * 6);
      else if (/\b(hi|hello|hey|gm|yo|sup)\b/i.test(m.text) && this.rand() < 0.4) this.say(speaker(), pick(this.rand, GREETINGS), 3 + this.rand() * 8);
    }
  }

  private say(bot: Bot, text: string, afterSeconds: number): void {
    // One voice at a time: a second one waits for the first.
    const last = this.lastSay;
    const at = Math.max(this.tickNo + this.secs(afterSeconds), last + this.secs(2));
    this.lastSay = at;
    bot.said.push({ at, text });
  }

  // ---- what it does ------------------------------------------------------------------------------------------------

  private act(bot: Bot): void {
    if (bot.id === null) return;
    // Words first.
    if (bot.said.length > 0 && this.tickNo >= bot.said[0]!.at) {
      const line = bot.said.shift()!;
      this.room.receive(bot.id, { t: 'chat', text: line.text });
    } else if (bot.said.length === 0 && this.tickNo >= bot.nextTalk && bot.leaveAt < 0) {
      this.say(bot, pick(this.rand, AMBIENT), 0);
      bot.nextTalk = this.tickNo + this.secs(90 + this.rand() * 420);
    }
    if (bot.dead) {
      if (this.tickNo % this.real(3) === 0) this.room.receive(bot.id, { t: 'cmd', c: { t: 'respawn' } });
      return;
    }
    // Where to next.
    if (--bot.moodLeft <= 0) this.newMood(bot);
    const walking = bot.mood === 'walk';
    if (walking && this.tickNo % this.real(1) === 0) {
      const moved = Math.hypot(bot.x - bot.lastX, bot.z - bot.lastZ);
      bot.stuck = moved < 0.8 ? bot.stuck + 1 : 0;
      bot.lastX = bot.x;
      bot.lastZ = bot.z;
      if (bot.stuck >= 1) {
        // A wall or a drop: turn about, and jump.
        bot.yaw += Math.PI * (0.5 + this.rand());
        bot.jumpLeft = this.real(0.4);
        bot.stuck = 0;
      }
    }
    // Too far from where they stay: come back.
    if (this.home && walking && this.tickNo % this.real(2) === 0) {
      const dx = this.home.x - bot.x;
      const dz = this.home.z - bot.z;
      if (Math.hypot(dx, dz) > this.radius) bot.yaw = Math.atan2(-dx, -dz) + (this.rand() - 0.5) * 0.6;
    }
    const frames: NetInput[] = [];
    for (let i = 0; i < this.framesPerTick; i++) {
      const jump = bot.jumpLeft > 0;
      frames.push({
        seq: ++bot.seq,
        yaw: bot.yaw,
        pitch: bot.mood === 'look' ? -0.15 : 0,
        forward: walking ? 1 : 0,
        strafe: 0,
        jump,
        sprint: false,
        sneak: false,
        left: false,
        right: false,
      });
    }
    if (bot.jumpLeft > 0) bot.jumpLeft--;
    this.room.receive(bot.id, { t: 'input', frames });
  }

  private newMood(bot: Bot): void {
    const r = this.rand();
    if (r < 0.5) {
      bot.mood = 'walk';
      bot.moodLeft = this.real(3 + this.rand() * 9);
      bot.yaw = this.rand() * Math.PI * 2;
    } else if (r < 0.8) {
      bot.mood = 'stand';
      bot.moodLeft = this.real(3 + this.rand() * 20);
    } else {
      bot.mood = 'look';
      bot.yaw += (this.rand() - 0.5) * 2;
      bot.moodLeft = this.real(2 + this.rand() * 6);
    }
  }
}
