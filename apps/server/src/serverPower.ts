import type { GameRoom } from './room';

/** How long players are warned before a shutdown or a restart. */
export const POWER_SECONDS = 30;
/**
 * Exit code of an admin restart. systemd is set to start the process again after this
 * (`Restart=always` already does; `RestartForceExitStatus=75` keeps that if the unit is later set to restart only on failure).
 */
export const RESTART_EXIT = 75;

export interface ServerPowerStatus {
  state: 'up' | 'down' | 'countdown';
  action: 'shutdown' | 'restart' | null;
  seconds: number;
}

type Answer = { ok: true; message: string } | { ok: false; error: string };

/**
 * Shutdown, start and restart from the admin page.
 *
 * Shutdown closes the world and puts everyone out, but leaves this process running so Start can open the world again.
 * Restart saves, tells the players, then asks the process to exit (`onRestart`); the machine starts it again.
 * Both wait `POWER_SECONDS`, and say so in the game once a second.
 */
export class ServerPower {
  private timer: ReturnType<typeof setInterval> | null = null;
  private action: 'shutdown' | 'restart' | null = null;
  private left = 0;

  constructor(
    private readonly room: GameRoom,
    private readonly onRestart: () => void,
    private readonly clock = true,
  ) {}

  status(): ServerPowerStatus {
    if (this.action) return { state: 'countdown', action: this.action, seconds: this.left };
    return { state: this.room.closed ? 'down' : 'up', action: null, seconds: 0 };
  }

  /** Begin the 30 second warning. An error string means nothing was started. */
  begin(action: 'shutdown' | 'restart'): Answer {
    if (this.action) return { ok: false, error: 'A countdown is already running.' };
    if (action === 'shutdown' && this.room.closed) return { ok: false, error: 'The server is already shut down.' };
    this.action = action;
    this.left = POWER_SECONDS;
    this.say();
    if (this.clock) {
      this.timer = setInterval(() => this.tick(), 1000);
      this.timer.unref?.();
    }
    const verb = action === 'restart' ? 'restart' : 'shut down';
    return { ok: true, message: `The server will ${verb} in ${POWER_SECONDS} seconds.` };
  }

  /** One second of the countdown. The clock calls this; tests call it instead of waiting. */
  tick(): void {
    if (!this.action) return;
    this.left -= 1;
    if (this.left > 0) {
      this.say();
      return;
    }
    this.fire();
  }

  /**
   * Open a shut-down world, or cancel a countdown that has not finished.
   * Starting a world that is already open is refused.
   */
  start(): Answer {
    if (this.action) {
      const closed = this.room.closed;
      this.clear();
      if (closed) return { ok: true, message: 'The countdown was cancelled. The server stays shut down.' };
      this.room.noticeAll('[Admin] The countdown was cancelled. The server stays open.');
      return { ok: true, message: 'The countdown was cancelled. The server stays open.' };
    }
    if (!this.room.closed) return { ok: false, error: 'The server is already running.' };
    this.room.openAgain();
    this.room.noticeAll('[Admin] The server is open.');
    return { ok: true, message: 'The server is open.' };
  }

  /** Drop a countdown without saying so (the process itself is stopping). */
  dispose(): void {
    this.clear();
  }

  private say(): void {
    if (!this.action || this.left <= 0) return;
    const verb = this.action === 'restart' ? 'restart' : 'shut down';
    const n = this.left;
    this.room.noticeAll(`[Admin] The server will ${verb} in ${n} ${n === 1 ? 'second' : 'seconds'}.`);
  }

  private fire(): void {
    const action = this.action;
    this.clear();
    if (action === 'restart') {
      this.room.save();
      this.room.noticeAll('[Admin] The server is restarting.');
      this.onRestart();
      return;
    }
    this.room.noticeAll('[Admin] The server is shutting down.');
    this.room.shutDown('The server has shut down.');
  }

  private clear(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.action = null;
    this.left = 0;
  }
}
