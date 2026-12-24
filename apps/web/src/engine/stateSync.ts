export interface SnapshotOrderState {
  lastMatchSeq: number;
  lastTurnSeen: number;
  lastPhaseSeen: string | null;
}

export interface SnapshotOrderInput {
  matchSeq?: number;
  currentTurn: number;
  phase: string;
}

/**
 * Monotonic ordering for room snapshots.
 *
 * `matchSeq` guards across rounds (a delayed frame from the previous match must
 * never roll the client back after a rematch), while the turn guard handles the
 * common online race: a `/state` poll started before a placement can arrive
 * after MATCH_UPDATE with the older board. A phase change (for example the
 * final PLAYING -> FINISHED update, which keeps the same turn) is always kept.
 */
export function checkSnapshotOrder(
  state: SnapshotOrderState,
  snap: SnapshotOrderInput
): { accept: boolean; next: SnapshotOrderState } {
  const prevMatchSeq = state.lastMatchSeq;
  const next: SnapshotOrderState = { ...state };

  if (typeof snap.matchSeq === 'number') {
    if (snap.matchSeq < prevMatchSeq) return { accept: false, next: state };
    next.lastMatchSeq = snap.matchSeq;
  }

  const sameRound = prevMatchSeq === next.lastMatchSeq;
  if (
    sameRound &&
    snap.currentTurn < state.lastTurnSeen &&
    snap.phase === state.lastPhaseSeen
  ) {
    return { accept: false, next: state };
  }

  return { accept: true, next };
}
