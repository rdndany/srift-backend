import { describe, expect, it } from 'vitest';
import { B, mulberry32, type NetServerMessage } from '@solrift/shared';
import { CROWD_LINES, Crowd } from './crowd';
import { GameRoom } from './room';

const FLOOR = 100;

function makeRoom(maxPlayers?: number): GameRoom {
  const room = new GameRoom({ seed: 1337, naturalSpawning: false, rand: mulberry32(5), ...(maxPlayers ? { maxPlayers } : {}) });
  for (let x = -40; x <= 60; x++)
    for (let z = -40; z <= 60; z++) {
      for (let y = FLOOR + 1; y < FLOOR + 14; y++) room.world.setBlock(x, y, z, B.AIR);
      room.world.setBlock(x, FLOOR, z, B.STONE);
    }
  return room;
}

class Person {
  messages: NetServerMessage[] = [];
  id: number | null = null;
  conn = { send: (m: NetServerMessage) => this.messages.push(m), close: () => undefined };
  constructor(readonly room: GameRoom, name: string) {
    this.id = room.join(this.conn, name);
    if (this.id !== null) room.player(this.id)!.teleport(8.5, FLOOR + 1, 8.5, 0, 0);
  }
  say(text: string): void {
    this.room.receive(this.id!, { t: 'chat', text });
  }
  chat(): { from: string; text: string }[] {
    return this.messages.filter((m): m is Extract<NetServerMessage, { t: 'chat' }> => m.t === 'chat').map((m) => ({ from: m.from, text: m.text }));
  }
}

const run = (room: GameRoom, crowd: Crowd | null, seconds: number): void => {
  for (let i = 0; i < seconds * 20; i++) {
    room.tick();
    // (they start where the world's spawn is: bring them to the floor that was built)
    if (crowd && i % 20 === 0) for (const id of crowd.ids) if (room.player(id)!.body.y < FLOOR - 1) room.player(id)!.teleport(8.5, FLOOR + 1, 8.5, 0, 0);
  }
};

describe('the crowd', () => {
  it('fills an empty room one by one, and the count includes them and the server says how many are bots', () => {
    const room = makeRoom();
    const crowd = new Crowd(room, { max: 4, fadeAt: 10, rand: mulberry32(1), pace: 8 });
    run(room, crowd, 2);
    expect(crowd.size).toBeGreaterThan(0);
    expect(crowd.size).toBeLessThan(4);
    run(room, crowd, 60);
    expect(crowd.size).toBeGreaterThanOrEqual(4);
    expect(crowd.size).toBeLessThanOrEqual(5);
    expect(room.realCount).toBe(0);
    expect(room.crowdSize).toBe(crowd.size);
    expect(room.playerCount).toBe(crowd.size);
  });

  it('thins out as real players come, and is gone at the fade point', () => {
    const room = makeRoom();
    const crowd = new Crowd(room, { max: 6, fadeAt: 4, rand: mulberry32(2), pace: 8 });
    run(room, crowd, 90);
    expect(crowd.size).toBeGreaterThanOrEqual(5);
    const people = ['Ann', 'Ben', 'Cy', 'Di'].map((n) => new Person(room, n));
    expect(room.realCount).toBe(people.length);
    expect(crowd.target()).toBe(0);
    run(room, crowd, 30);
    expect(crowd.size).toBe(0);
    expect(room.crowdSize).toBe(0);
    // They leave: it comes back as the room empties.
    for (const p of people) room.leave(p.id!);
    run(room, crowd, 60);
    expect(crowd.size).toBeGreaterThan(0);
  });

  it('gives way to a real player when the room is full', () => {
    const room = makeRoom(3);
    const crowd = new Crowd(room, { max: 3, fadeAt: 20, rand: mulberry32(3), pace: 8 });
    run(room, crowd, 80);
    expect(crowd.size).toBe(3);
    const p = new Person(room, 'Real');
    expect(p.id).not.toBeNull();
    expect(room.realCount).toBe(1);
    expect(room.playerCount).toBe(3);
    expect(crowd.size).toBe(2);
    expect(room.crowdSize).toBe(2);
  });

  it('keeps no wallet, no account and no save: they are guests', () => {
    const room = makeRoom();
    const crowd = new Crowd(room, { max: 3, fadeAt: 10, rand: mulberry32(4), pace: 8 });
    run(room, crowd, 30);
    expect(crowd.size).toBeGreaterThan(0);
    for (const id of crowd.ids) {
      expect(room.player(id)!.account).toBeNull();
      expect(room.hasWallet('any')).toBe(false);
    }
  });

  it('walks about and speaks in the public chat', () => {
    const room = makeRoom();
    const crowd = new Crowd(room, { max: 3, fadeAt: 10, rand: mulberry32(6), pace: 12 });
    const watcher = new Person(room, 'Watcher');
    run(room, crowd, 4);
    expect(crowd.size).toBeGreaterThan(0);
    const reach = new Map<number, number>();
    const start = new Map(crowd.ids.map((id) => [id, { x: room.player(id)!.body.x, z: room.player(id)!.body.z }]));
    for (let s = 0; s < 70; s++) {
      run(room, crowd, 1);
      for (const [id, at] of start) {
        const p = room.player(id);
        if (p) reach.set(id, Math.max(reach.get(id) ?? 0, Math.hypot(p.body.x - at.x, p.body.z - at.z)));
      }
    }
    expect(Math.max(...reach.values())).toBeGreaterThan(2);
    expect(watcher.chat().filter((c) => c.from !== 'Watcher').length).toBeGreaterThan(0);
  });

  it('says so when asked whether it is a bot', () => {
    const room = makeRoom();
    const crowd = new Crowd(room, { max: 3, fadeAt: 10, rand: mulberry32(7), pace: 8 });
    const p = new Person(room, 'Curious');
    run(room, crowd, 20);
    expect(crowd.size).toBeGreaterThan(0);
    p.say('are you guys bots?');
    run(room, crowd, 15);
    const answers = p.chat().filter((c) => c.from !== 'Curious' && /bot/i.test(c.text));
    expect(answers.length).toBeGreaterThan(0);
  });

  it('has nothing to say about the token or money', () => {
    const all = [...CROWD_LINES.ambient, ...CROWD_LINES.greetings, ...CROWD_LINES.chatty, ...CROWD_LINES.honest];
    expect(all.length).toBeGreaterThan(30);
    for (const t of all) expect(t.toLowerCase()).not.toMatch(/solrift|token|price|buy|sell|moon|pump|airdrop|wallet|\bsol\b|usd|\$|invest|profit/);
  });
});

describe('the crowd keeps its minimum', () => {
  it('has all of them within a minute of the start, and never fewer after, through their comings and goings', () => {
    const room = makeRoom();
    const crowd = new Crowd(room, { max: 8, fadeAt: 10, rand: mulberry32(11) });
    run(room, crowd, 60);
    expect(crowd.size).toBeGreaterThanOrEqual(7);
    run(room, crowd, 15);
    expect(crowd.size).toBeGreaterThanOrEqual(8);
    // (a stay is 10 to 50 minutes, so a quick pace shows many leave and be replaced)
    const quick = new Crowd(makeRoom(), { max: 8, fadeAt: 10, rand: mulberry32(12), pace: 40 });
    const r = (quick as unknown as { room: GameRoom }).room;
    run(r, quick, 40);
    let least = 99;
    for (let s = 0; s < 120; s++) {
      run(r, quick, 1);
      least = Math.min(least, quick.size);
    }
    expect(least).toBeGreaterThanOrEqual(7);
  });
});
