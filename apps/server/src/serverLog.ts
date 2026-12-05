/**
 * The live log the admin dashboard reads (`/admin/log`).
 *
 * It is kept in memory, the last `LOG_KEEP` lines: joins, disconnects (with the reason), ticks that froze the game,
 * and a line a minute about the room. A restart clears it. Warnings are also written to the process log.
 */

/** How many lines are kept. */
export const LOG_KEEP = 500;

export type LogLevel = 'info' | 'warn';
export type LogKind = 'status' | 'join' | 'leave' | 'stall' | 'note';

export interface ServerLogLine {
  /** A number that only grows. A page asks for the lines after the last one it has. */
  n: number;
  at: number;
  level: LogLevel;
  kind: LogKind;
  text: string;
}

/** How long a tick took, in the log's own words. */
export function formatDuration(ms: number): string {
  if (ms >= 10_000) return `${Math.round(ms / 1000)} s`;
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.round(ms)} ms`;
}

/**
 * What a socket close means when the server did not already name a reason.
 * The text is what the dashboard shows after "disconnected:".
 */
export function describeClose(code: number, reason: string): string {
  const text = reason.trim();
  if (text) return text;
  switch (code) {
    case 1000:
      return 'closed normally';
    case 1001:
      return 'left the page';
    case 1005:
      return 'closed without a reason';
    case 1006:
      return 'connection lost';
    case 1008:
      return 'closed by the server';
    case 1011:
      return 'server error';
    case 1013:
      return 'too many connections';
    default:
      return `connection closed (${code})`;
  }
}

/** A disconnect the player chose is info. One the server cut, or a dropped connection, is a warning. */
export function closeTone(why: string): LogLevel {
  if (/ping|buffer|falling behind|too many|invalid|never joined|kicked|banned|connection lost|server error|closed by the server/i.test(why)) return 'warn';
  return 'info';
}

export class ServerLog {
  private seq = 0;
  private readonly lines: ServerLogLine[] = [];

  constructor(private readonly now: () => number = Date.now) {}

  note(kind: LogKind, level: LogLevel, text: string): void {
    const line: ServerLogLine = { n: ++this.seq, at: this.now(), level, kind, text: text.slice(0, 300) };
    this.lines.push(line);
    if (this.lines.length > LOG_KEEP) this.lines.shift();
    if (level === 'warn') console.log(`[solrift] ${line.text}`);
  }

  /** Lines after `n` (0: everything still kept). */
  after(n: number): ServerLogLine[] {
    const from = Number.isFinite(n) ? n : 0;
    return this.lines.filter((l) => l.n > from);
  }

  get head(): number {
    return this.seq;
  }
}
