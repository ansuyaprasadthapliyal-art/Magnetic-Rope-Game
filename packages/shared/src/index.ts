import type {
  MagnetVariantId,
  PhysicsKeyframe,
  RopeSize,
  SurfaceTheme,
  WorldState,
} from '@mrg/physics';

export type GameMode = 'OFFLINE' | 'QUICK_MATCH' | 'RANKED' | 'CUSTOM';
export type RoomPhase = 'LOBBY' | 'PLAYING' | 'FINISHED';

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
  color: string;
  isBot: boolean;
  mmr: number;
  remainingMagnets: number;
  connected: boolean;
  ready: boolean;
  isHost: boolean;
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
}

export interface RoomSnapshotPayload {
  roomId: string;
  roomCode?: string;
  phase: RoomPhase;
  config: RoomConfig;
  players: PlayerSlot[];
  spectatorCount: number;
  currentTurn: number;
  activePlayerId: string | null;
  turnDeadlineMs: number | null;
  /** userId -> epoch ms by which a disconnected player must rejoin. */
  rejoinDeadlines?: Record<string, number> | null;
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
}

export interface MatchOverPayload {
  winnerId: string;
  reason: 'EMPTY_HAND' | 'OPPONENT_FORFEIT';
  mmrChanges?: Record<string, number>;
  matchId?: string;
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
