export interface PollScheduleState {
  /** Tab hidden: visibilitychange wakes the loop immediately when shown again. */
  hidden: boolean;
  /** Consecutive failed requests. */
  failures: number;
  phase?: string | null;
  isMyTurn: boolean;
}

const OPPONENT_TURN_MS = 450;
const MY_TURN_MS = 1200;
const STARTING_MS = 600;
const IDLE_MS = 900;
const MAX_BACKOFF_MS = 5000;

/**
 * Adaptive REST polling cadence:
 * - hidden tab backs off hard (a wakeup polls immediately)
 * - the opponent's turn polls fast so their move lands quickly
 * - my own turn polls slowly because my actions update the board directly
 * - failures back off instead of hammering a struggling network
 */
export function nextPollDelayMs(state: PollScheduleState): number {
  if (state.hidden) return MAX_BACKOFF_MS;
  if (state.failures > 0) {
    return Math.min(MAX_BACKOFF_MS, 650 * (state.failures + 1));
  }
  if (state.phase === 'PLAYING') return state.isMyTurn ? MY_TURN_MS : OPPONENT_TURN_MS;
  if (state.phase === 'STARTING') return STARTING_MS;
  return IDLE_MS;
}
