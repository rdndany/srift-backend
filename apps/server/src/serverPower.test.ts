import { describe, expect, it } from 'vitest';
import type { NetServerMessage } from '@solrift/shared';
import { GameRoom } from './room';
import { MemoryRoomStore } from './roomStore';
import { ServerPower } from './serverPower';

const OWNER = 'OwnerWallet1111111111111111111111111111111';

class Client {
  messages: NetServerMessage[] = [];
  closed: string | null = null;
  conn = {
    send: (m: NetServerMessage) => this.messages.push(m),
    close: (r: string) => (this.closed = r),
  };
  constructor(readonly room: GameRoom) {}
  join(name: string, accountId: string | null, wallet: string | null): number | null {
    return this.room.join(this.conn, name, accountId, null, null, wallet);
  }
  notices(): string[] {
    return this.messages.filter((m): m is Extract<NetServerMessage, { t: 'notice' }> => m.t === 'notice').map((m) => m.text);
  }
}

function world() {
  const room = new GameRoom({ seed: 1, naturalSpawning: false, store: new MemoryRoomStore(), admins: { wallets: [OWNER] } });
  const hero = new Client(room);
  hero.join('Ada', 'acct-ada', OWNER);
  return { room, hero };
}

describe('admin shutdown, start and restart', () => {
  it('tells the game every second, then closes the world and keeps an admin out', () => {
    const { room, hero } = world();
    const power = new ServerPower(room, () => {}, false);
    expect(power.begin('shutdown')).toMatchObject({ ok: true, message: 'The server will shut down in 30 seconds.' });
    expect(power.status()).toEqual({ state: 'countdown', action: 'shutdown', seconds: 30 });
    for (let i = 0; i < 29; i++) power.tick();
    expect(room.closed).toBe(false);
    expect(hero.closed).toBeNull();
    expect(hero.notices().at(-1)).toBe('[Admin] The server will shut down in 1 second.');
    power.tick();
    expect(room.closed).toBe(true);
    expect(hero.closed).toBe('The server has shut down.');
    expect(hero.notices()[0]).toBe('[Admin] The server will shut down in 30 seconds.');
    expect(hero.notices().at(-1)).toBe('[Admin] The server is shutting down.');
    expect(power.begin('shutdown').ok).toBe(false);
    const late = new Client(room);
    expect(late.join('Late', 'acct-late', null)).toBeNull();
    expect(late.messages.some((m) => m.t === 'kicked' && 'reason' in m && m.reason === 'The server is shut down.')).toBe(true);
    expect(power.start()).toMatchObject({ ok: true, message: 'The server is open.' });
    expect(room.closed).toBe(false);
    expect(power.status().state).toBe('up');
    const back = new Client(room);
    expect(back.join('Back', 'acct-back', null)).not.toBeNull();
    room.stop();
  });

  it('restarts only after the full countdown, and start cancels it', () => {
    const { room, hero } = world();
    let exits = 0;
    const power = new ServerPower(room, () => exits++, false);
    expect(power.begin('restart').ok).toBe(true);
    expect(power.begin('shutdown')).toMatchObject({ ok: false, error: 'A countdown is already running.' });
    power.tick();
    expect(power.start()).toMatchObject({ ok: true, message: 'The countdown was cancelled. The server stays open.' });
    expect(hero.notices().at(-1)).toContain('stays open');
    for (let i = 0; i < 40; i++) power.tick();
    expect(exits).toBe(0);
    expect(room.closed).toBe(false);

    power.begin('restart');
    for (let i = 0; i < 29; i++) power.tick();
    expect(exits).toBe(0);
    power.tick();
    expect(exits).toBe(1);
    expect(room.closed).toBe(false);
    expect(hero.closed).toBeNull();
    expect(hero.notices().at(-1)).toBe('[Admin] The server is restarting.');
    room.stop();
  });

  it('drops a countdown when the process itself stops', () => {
    const { room } = world();
    let exits = 0;
    const power = new ServerPower(room, () => exits++, false);
    power.begin('restart');
    power.dispose();
    power.tick();
    expect(exits).toBe(0);
    expect(power.status().state).toBe('up');
    room.stop();
  });
});
