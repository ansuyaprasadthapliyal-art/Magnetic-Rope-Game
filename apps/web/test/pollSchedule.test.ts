import { describe, expect, it } from 'vitest';
import { nextPollDelayMs } from '../src/engine/pollSchedule';

const base = { hidden: false, failures: 0, phase: 'PLAYING', isMyTurn: false };

describe('nextPollDelayMs', () => {
  it('polls fast on the opponent turn and slower on my own', () => {
    expect(nextPollDelayMs(base)).toBe(450);
    expect(nextPollDelayMs({ ...base, isMyTurn: true })).toBe(1200);
  });

  it('backs off hard while the tab is hidden', () => {
    expect(nextPollDelayMs({ ...base, hidden: true })).toBe(5000);
  });

  it('backs off on consecutive failures', () => {
    expect(nextPollDelayMs({ ...base, failures: 1 })).toBe(1300);
    expect(nextPollDelayMs({ ...base, failures: 3 })).toBe(2600);
    expect(nextPollDelayMs({ ...base, failures: 99 })).toBe(5000);
  });

  it('uses a medium cadence in the lobby and READY intro', () => {
    expect(nextPollDelayMs({ ...base, phase: 'STARTING' })).toBe(600);
    expect(nextPollDelayMs({ ...base, phase: 'LOBBY' })).toBe(900);
    expect(nextPollDelayMs({ ...base, phase: 'FINISHED' })).toBe(900);
    expect(nextPollDelayMs({ ...base, phase: null })).toBe(900);
  });
});
