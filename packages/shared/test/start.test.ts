import { describe, expect, it } from 'vitest';
import { createInitialWorldState } from '@mrg/physics';
import {
  START_AUTO_READY_LEAD_MS,
  START_COUNTDOWN_MS,
  applyStartReady,
  beginMatchStart,
  cancelMatchStart,
  enforceStartDeadline,
  startReadyKey,
  type RoomSnapshotPayload,
} from '../src/index.js';

function makeRoom(overrides: Partial<RoomSnapshotPayload> = {}): RoomSnapshotPayload {
  return {
    roomId: 'room-1',
    phase: 'LOBBY',
    config: {
      ropeSize: 'MEDIUM',
      surface: 'WOOD',
      magnetsPerPlayer: 8,
      turnTimerSec: 25,
      playerCap: 2,
      allowSpectators: false,
    },
    players: [
      {
        id: 'host',
        name: 'Host',
        color: '#111111',
        isBot: false,
        mmr: 1000,
        remainingMagnets: 8,
        connected: true,
        ready: true,
        isHost: true,
      },
      {
        id: 'guest',
        name: 'Guest',
        color: '#222222',
        isBot: false,
        mmr: 1000,
        remainingMagnets: 8,
        connected: true,
        ready: false,
        isHost: false,
      },
    ],
    spectatorCount: 0,
    currentTurn: 1,
    activePlayerId: null,
    turnDeadlineMs: null,
    rejoinDeadlines: {},
    worldState: createInitialWorldState('MEDIUM', 'WOOD'),
    ...overrides,
  };
}

const T0 = 1_000_000;

describe('authoritative STARTING state machine', () => {
  it('opens a 10s countdown with auto-ready one second before the deadline', () => {
    const room = makeRoom();
    beginMatchStart(room, 'host', 'round-a', T0);

    expect(room.phase).toBe('STARTING');
    expect(room.startRoundId).toBe('round-a');
    expect(room.startDeadlineMs).toBe(T0 + START_COUNTDOWN_MS);
    expect(room.autoReadyAtMs).toBe(T0 + START_COUNTDOWN_MS - START_AUTO_READY_LEAD_MS);
    expect(room.startInitiatedBy).toBe('host');
    expect(room.matchSeq).toBe(1);
    expect(room.activePlayerId).toBeNull();
    expect(room.turnDeadlineMs).toBeNull();
  });

  it('starts only after every human is ready', () => {
    const room = makeRoom();
    beginMatchStart(room, 'host', 'round-a', T0);

    expect(applyStartReady(room, 'host', true, 'round-a', T0 + 100)).toBe('UPDATED');
    expect(room.phase).toBe('STARTING');

    expect(applyStartReady(room, 'guest', true, 'round-a', T0 + 200)).toBe('STARTED');
    expect(room.phase).toBe('PLAYING');
    expect(room.activePlayerId).toBe('host');
    expect(room.turnDeadlineMs).toBe(T0 + 200 + room.config.turnTimerSec * 1000);
    expect(room.startRoundId).toBeNull();
    expect(room.startReady).toBeNull();
  });

  it('is idempotent for a repeated READY tap', () => {
    const room = makeRoom();
    beginMatchStart(room, 'host', 'round-a', T0);

    expect(applyStartReady(room, 'guest', true, 'round-a', T0 + 100)).toBe('UPDATED');
    expect(applyStartReady(room, 'guest', true, 'round-a', T0 + 120)).toBe('UPDATED');
    expect(room.phase).toBe('STARTING');
    expect(Object.values(room.startReady ?? {})).toEqual([true]);
  });

  it('ignores a READY for an ended round', () => {
    const room = makeRoom();
    beginMatchStart(room, 'host', 'round-a', T0);

    expect(applyStartReady(room, 'guest', true, 'round-old', T0 + 100)).toBe('IGNORED');
    expect(applyStartReady(room, 'guest', true, undefined, T0 + 100)).toBe('UPDATED');
  });

  it('auto-readies everyone at one second left', () => {
    const room = makeRoom();
    beginMatchStart(room, 'host', 'round-a', T0);

    const due = room.autoReadyAtMs!;
    expect(applyStartReady(room, 'host', false, 'round-a', due - 1)).toBe('UPDATED');
    expect(room.phase).toBe('STARTING');
    expect(applyStartReady(room, 'host', false, 'round-a', due)).toBe('STARTED');
    expect(room.phase).toBe('PLAYING');
  });

  it('enforces the deadline exactly once', () => {
    const room = makeRoom();
    beginMatchStart(room, 'host', 'round-a', T0);

    expect(enforceStartDeadline(room, T0 + 500)).toBe(false);
    expect(room.phase).toBe('STARTING');
    expect(enforceStartDeadline(room, room.autoReadyAtMs!)).toBe(true);
    expect(room.phase).toBe('PLAYING');
    expect(enforceStartDeadline(room, T0 + 60_000)).toBe(false);
  });

  it('cancels instead of starting a solo board', () => {
    const room = makeRoom();
    beginMatchStart(room, 'host', 'round-a', T0);
    room.players = room.players.slice(0, 1);

    expect(enforceStartDeadline(room, room.autoReadyAtMs!)).toBe(true);
    expect(room.phase).toBe('LOBBY');
    expect(room.startRoundId).toBeNull();
    expect(room.activePlayerId).toBeNull();
  });

  it('cancelMatchStart resets the lobby without losing the round counter', () => {
    const room = makeRoom();
    beginMatchStart(room, 'host', 'round-a', T0);
    cancelMatchStart(room);

    expect(room.phase).toBe('LOBBY');
    expect(room.matchSeq).toBe(1);

    beginMatchStart(room, 'host', 'round-b', T0 + 5000);
    expect(room.matchSeq).toBe(2);
  });

  it('produces a new cache key for every round and ready state', () => {
    const room = makeRoom();
    expect(startReadyKey(room)).toBe('none');

    beginMatchStart(room, 'host', 'round-a', T0);
    const initial = startReadyKey(room);
    applyStartReady(room, 'host', true, 'round-a', T0 + 50);
    expect(startReadyKey(room)).not.toBe(initial);

    cancelMatchStart(room);
    beginMatchStart(room, 'host', 'round-b', T0 + 8000);
    expect(startReadyKey(room)).not.toBe(initial);
  });
});
