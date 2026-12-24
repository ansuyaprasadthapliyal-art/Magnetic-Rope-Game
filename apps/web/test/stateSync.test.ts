import { describe, expect, it } from 'vitest';
import { checkSnapshotOrder, type SnapshotOrderState } from '../src/engine/stateSync';

const base: SnapshotOrderState = { lastMatchSeq: 3, lastTurnSeen: 5, lastPhaseSeen: 'PLAYING' };

describe('checkSnapshotOrder', () => {
  it('accepts a newer turn in the same round', () => {
    const result = checkSnapshotOrder(base, { matchSeq: 3, currentTurn: 6, phase: 'PLAYING' });
    expect(result.accept).toBe(true);
    expect(result.next.lastMatchSeq).toBe(3);
  });

  it('rejects a late poll with an older turn (magnet rollback)', () => {
    const result = checkSnapshotOrder(base, { matchSeq: 3, currentTurn: 4, phase: 'PLAYING' });
    expect(result.accept).toBe(false);
    expect(result.next).toEqual(base);
  });

  it('accepts an older turn when a rematch bumped matchSeq', () => {
    const result = checkSnapshotOrder(base, { matchSeq: 4, currentTurn: 1, phase: 'STARTING' });
    expect(result.accept).toBe(true);
    expect(result.next.lastMatchSeq).toBe(4);
  });

  it('accepts the final FINISHED snapshot even with the same turn', () => {
    const result = checkSnapshotOrder(
      { lastMatchSeq: 3, lastTurnSeen: 9, lastPhaseSeen: 'PLAYING' },
      { matchSeq: 3, currentTurn: 9, phase: 'FINISHED' }
    );
    expect(result.accept).toBe(true);
  });

  it('rejects a frame from an older round', () => {
    const result = checkSnapshotOrder(base, { matchSeq: 2, currentTurn: 30, phase: 'PLAYING' });
    expect(result.accept).toBe(false);
  });

  it('works when the server does not send matchSeq', () => {
    const state: SnapshotOrderState = { lastMatchSeq: -1, lastTurnSeen: 7, lastPhaseSeen: 'PLAYING' };
    expect(checkSnapshotOrder(state, { currentTurn: 6, phase: 'PLAYING' }).accept).toBe(false);
    expect(checkSnapshotOrder(state, { currentTurn: 8, phase: 'PLAYING' }).accept).toBe(true);
  });
});
