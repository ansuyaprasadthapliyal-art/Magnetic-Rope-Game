import { computeWorldStateHash, createInitialWorldState } from '@mrg/physics';
import type {
  MagnetVariantId,
  PhysicsKeyframe,
  RopeSize,
  SurfaceTheme,
  WorldState,
} from '@mrg/physics';

export type GameMode = 'OFFLINE' | 'QUICK_MATCH' | 'RANKED' | 'CUSTOM';
export type RoomPhase = 'LOBBY' | 'STARTING' | 'PLAYING' | 'FINISHED';

export const START_COUNTDOWN_MS = 10_000;
export const START_AUTO_READY_LEAD_MS = 1_000;

export interface RoomConfig {
  ropeSize: RopeSize;
  surface: SurfaceTheme;
  magnetsPerPlayer: number;
  turnTimerSec: number; // 0 = unlimited (offline / casual custom)
  playerCap: number; // 2..6
  allowSpectators: boolean;
}

export interface PlayerSlot {
  id: string;
  name: string;
  avatarUrl?: string | null;
  /** Cosmetic magnet skin chosen by the player (validated by `sanitizeSkinId`). */
  skinId?: string | null;
  /** Remaining special-magnet uses for this match (merged with DEFAULT_VARIANT_USES). */
  variantUses?: Record<string, number> | null;
  color: string;
  isBot: boolean;
  mmr: number;
  /** Authoritative account level (1..200+) synced from server progression. */
  level?: number;
  remainingMagnets: number;
  connected: boolean;
  ready: boolean;
  isHost: boolean;
}

/** One of each special magnet per player per match, on top of unlimited STANDARD. */
export const DEFAULT_VARIANT_USES: Record<string, number> = {
  HEAVY_PULL: 1,
  REPULSOR: 1,
  MINI_LOW_PULL: 1,
};

export const MAGNET_VARIANT_IDS: MagnetVariantId[] = [
  'STANDARD',
  'HEAVY_PULL',
  'REPULSOR',
  'MINI_LOW_PULL',
];

/** Server-side parse of an untrusted variant id from a client payload. */
export function parseMagnetVariantId(value: unknown): MagnetVariantId {
  return typeof value === 'string' && (MAGNET_VARIANT_IDS as string[]).includes(value)
    ? (value as MagnetVariantId)
    : 'STANDARD';
}

export function getVariantUses(player: Pick<PlayerSlot, 'variantUses'>): Record<string, number> {
  return { ...DEFAULT_VARIANT_USES, ...(player.variantUses ?? {}) };
}

export function canUseVariant(
  player: Pick<PlayerSlot, 'variantUses'>,
  variantId: MagnetVariantId
): boolean {
  if (variantId === 'STANDARD') return true;
  return (getVariantUses(player)[variantId] ?? 0) > 0;
}

/** Consumes one use; returns false (and changes nothing) when none are left. */
export function consumeVariant(
  player: Pick<PlayerSlot, 'variantUses'>,
  variantId: MagnetVariantId
): boolean {
  if (variantId === 'STANDARD') return true;
  const uses = getVariantUses(player);
  if ((uses[variantId] ?? 0) <= 0) return false;
  uses[variantId] -= 1;
  player.variantUses = uses;
  return true;
}

const SKIN_ID_PATTERN = /^[a-z0-9_]{1,24}$/;

/** Keeps cosmetic skin ids safe to store in snapshots and render in the client. */
export function sanitizeSkinId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return SKIN_ID_PATTERN.test(trimmed) ? trimmed : null;
}

export interface WsEnvelope<T = unknown> {
  type: string;
  ts: number;
  seq?: number;
  payload: T;
}

export interface DragPreviewPayload {
  turn: number;
  xFp: number;
  yFp: number;
  active: boolean;
  variantId?: MagnetVariantId;
}

export interface PlaceMagnetPayload {
  turn: number;
  xFp: number;
  yFp: number;
  variantId: MagnetVariantId;
  /**
   * Hash of the sender's pre-turn board (see computeSyncStateHash).
   * The relay echoes it in INPUT_ACCEPTED so peers only replay
   * deterministically when their local board agrees.
   */
  preStateHash?: string;
}

/** Compact input-first frame: turn started before the authoritative sim lands. */
export interface PlaceInputAcceptedPayload {
  turn: number;
  playerId: string;
  xFp: number;
  yFp: number;
  variantId: MagnetVariantId;
  preStateHash: string;
  serverTs: number;
}

/** Sent when an input-first frame turned out to be invalid after validation. */
export interface PlaceInputRejectedPayload {
  turn: number;
  playerId: string;
  reason: string;
}

export interface RoomSnapshotPayload {
  roomId: string;
  roomCode?: string;
  /** True for matchmaking rooms. Leaving their READY intro ends the match. */
  quickMatch?: boolean | null;
  /**
   * Monotonic per-room round counter. It increases on every STARTING entry and
   * is kept through PLAYING/FINISHED so clients can drop stale relay frames
   * from an older round (e.g. a delayed frame after a rematch).
   */
  matchSeq?: number;
  phase: RoomPhase;
  config: RoomConfig;
  players: PlayerSlot[];
  spectatorCount: number;
  currentTurn: number;
  activePlayerId: string | null;
  turnDeadlineMs: number | null;
  /** userId -> epoch ms by which a disconnected player must rejoin. */
  rejoinDeadlines?: Record<string, number> | null;
  /** Authoritative pre-match countdown fields. Present only in STARTING. */
  startRoundId?: string | null;
  startDeadlineMs?: number | null;
  autoReadyAtMs?: number | null;
  startReady?: Record<string, boolean> | null;
  startAutoReady?: boolean;
  startInitiatedBy?: string | null;
  worldState: WorldState;
}

export interface TurnSimulationPayload {
  turn: number;
  placedBy: string;
  placement: { xFp: number; yFp: number; variantId: MagnetVariantId };
  settledReason: 'EQUILIBRIUM' | 'TIMEOUT_FORCED';
  totalTicks: number;
  keyframes: PhysicsKeyframe[];
  snappedClusters: number[][];
  pickedUpCount: number;
  updatedPlayerCounts: Record<string, number>;
  /**
   * Hash of the settled post-turn board (see computeSyncStateHash).
   * Clients that already animated a predicted replay compare it so the
   * authoritative frame is only replayed on divergence.
   */
  finalStateHash?: string;
}

export interface MatchOverPayload {
  winnerId: string;
  reason: 'EMPTY_HAND' | 'OPPONENT_FORFEIT';
  mmrChanges?: Record<string, number>;
  matchId?: string;
}

/** Shared authoritative start-countdown transitions used by every backend. */
export function beginMatchStart(
  room: RoomSnapshotPayload,
  initiatorId: string,
  roundId: string,
  now: number = Date.now()
): void {
  room.phase = 'STARTING';
  room.matchSeq = (room.matchSeq ?? 0) + 1;
  room.startRoundId = roundId;
  room.startDeadlineMs = now + START_COUNTDOWN_MS;
  room.autoReadyAtMs = room.startDeadlineMs - START_AUTO_READY_LEAD_MS;
  room.startReady = Object.fromEntries(room.players.filter((p) => p.isBot).map((p) => [p.id, true]));
  room.startAutoReady = false;
  room.startInitiatedBy = initiatorId;
  room.currentTurn = 1;
  room.activePlayerId = null;
  room.turnDeadlineMs = null;
  room.rejoinDeadlines = {};
}

export function clearMatchStartFields(room: RoomSnapshotPayload): void {
  room.startRoundId = null;
  room.startDeadlineMs = null;
  room.autoReadyAtMs = null;
  room.startReady = null;
  room.startAutoReady = false;
  room.startInitiatedBy = null;
}

/**
 * Cancel an in-progress READY intro and return the room to its lobby. Used
 * when a player leaves the intro or the room no longer has two players.
 */
export function cancelMatchStart(room: RoomSnapshotPayload): void {
  clearMatchStartFields(room);
  room.phase = 'LOBBY';
  room.currentTurn = 1;
  room.activePlayerId = null;
  room.turnDeadlineMs = null;
  room.rejoinDeadlines = {};
}

export function completeMatchStart(
  room: RoomSnapshotPayload,
  now: number = Date.now(),
  autoReady: boolean = false
): void {
  if (room.phase !== 'STARTING') return;
  room.phase = 'PLAYING';
  room.currentTurn = 1;
  room.activePlayerId = room.players[0]?.id ?? null;
  room.turnDeadlineMs =
    room.config.turnTimerSec > 0 && room.activePlayerId
      ? now + room.config.turnTimerSec * 1000
      : null;
  room.rejoinDeadlines = {};
  room.worldState = createInitialWorldState(room.config.ropeSize, room.config.surface);
  for (const player of room.players) {
    player.remainingMagnets = room.config.magnetsPerPlayer;
  }
  if (autoReady) {
    room.startAutoReady = true;
    for (const player of room.players) {
      if (!player.isBot) room.startReady = { ...(room.startReady ?? {}), [player.id]: true };
    }
  }
  clearMatchStartFields(room);
}

export function startReadyKey(room: RoomSnapshotPayload): string {
  if (room.phase !== 'STARTING') return 'none';
  const ready = room.players
    .map((p) => (p.isBot || room.startReady?.[p.id] ? '1' : '0'))
    .join('');
  return `${room.startRoundId ?? ''}:${room.startDeadlineMs ?? ''}:${room.startAutoReady ? '1' : '0'}:${ready}`;
}

export function applyStartReady(
  room: RoomSnapshotPayload,
  userId: string,
  ready: boolean,
  roundId: string | undefined,
  now: number = Date.now()
): 'IGNORED' | 'UPDATED' | 'STARTED' {
  if (
    room.phase !== 'STARTING' ||
    !room.startRoundId ||
    (roundId && roundId !== room.startRoundId)
  ) {
    return 'IGNORED';
  }

  const player = room.players.find((p) => p.id === userId);
  if (!player || player.isBot) return 'IGNORED';

  // A round cannot begin without two participants. If the opponent left through
  // another path, fall back to the lobby instead of starting a solo board.
  if (room.players.length < 2) {
    cancelMatchStart(room);
    return 'UPDATED';
  }

  room.startReady = { ...(room.startReady ?? {}), [userId]: Boolean(ready) };

  const humans = room.players.filter((p) => !p.isBot);
  const allReady = humans.every((p) => room.startReady?.[p.id] === true);
  const autoDue = room.autoReadyAtMs != null && now >= room.autoReadyAtMs;
  if (allReady || autoDue) {
    if (autoDue && !allReady) {
      for (const human of humans) room.startReady[human.id] = true;
      completeMatchStart(room, now, true);
    } else {
      completeMatchStart(room, now, false);
    }
    return 'STARTED';
  }
  return 'UPDATED';
}

export function enforceStartDeadline(
  room: RoomSnapshotPayload,
  now: number = Date.now()
): boolean {
  if (room.phase !== 'STARTING') return false;
  if (room.players.length < 2) {
    cancelMatchStart(room);
    return true;
  }
  const dueAt = room.autoReadyAtMs ?? room.startDeadlineMs;
  if (dueAt === undefined || dueAt === null || now < dueAt) return false;
  for (const player of room.players) {
    if (!player.isBot) room.startReady = { ...(room.startReady ?? {}), [player.id]: true };
  }
  completeMatchStart(room, now, true);
  return true;
}

/**
 * Hash of the board layout that both peers can compute identically.
 * turnNumber is normalized away: it is bookkeeping, not physics, and a
 * client can hold a stale counter while its magnet layout is unchanged.
 */
export function computeSyncStateHash(world: WorldState): string {
  return computeWorldStateHash({ ...world, turnNumber: 0 });
}

export const PLAYER_COLORS = [
  '#38BDF8', // Sky Blue
  '#FB7185', // Coral Rose
  '#34D399', // Emerald
  '#FBBF24', // Amber
  '#A78BFA', // Violet
  '#F472B6', // Pink
] as const;

export const DEFAULT_OFFLINE_CONFIG: RoomConfig = {
  ropeSize: 'MEDIUM',
  surface: 'WOOD',
  magnetsPerPlayer: 10,
  turnTimerSec: 0,
  playerCap: 2,
  allowSpectators: false,
};

export * from './progression.js';
