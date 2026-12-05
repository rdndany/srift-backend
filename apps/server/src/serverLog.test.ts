import { describe, expect, it } from 'vitest';
import { LOG_KEEP, ServerLog, closeTone, describeClose, formatDuration } from './serverLog';

describe('the live server log', () => {
  it('names a socket close', () => {
    expect(describeClose(1000, '')).toBe('closed normally');
    expect(describeClose(1001, '')).toBe('left the page');
    expect(describeClose(1006, '')).toBe('connection lost');
    expect(describeClose(1000, 'gone')).toBe('gone');
    expect(closeTone('no reply to the server ping')).toBe('warn');
    expect(closeTone('left the page')).toBe('info');
    expect(closeTone('kicked by an admin')).toBe('warn');
    expect(formatDuration(3600)).toBe('3.6 s');
    expect(formatDuration(40)).toBe('40 ms');
  });

  it('keeps the newest lines and hands back only what came after a number', () => {
    let t = 1000;
    const log = new ServerLog(() => (t += 1000));
    log.note('join', 'info', 'Ada joined');
    log.note('leave', 'warn', 'Ada disconnected: connection lost');
    expect(log.head).toBe(2);
    expect(log.after(1).map((l) => l.text)).toEqual(['Ada disconnected: connection lost']);
    expect(log.after(1)[0].at).toBe(3000);
    for (let i = 0; i < LOG_KEEP; i++) log.note('status', 'info', `line ${i}`);
    expect(log.after(0)).toHaveLength(LOG_KEEP);
    expect(log.after(0)[0].text).toBe('line 0');
  });
});
