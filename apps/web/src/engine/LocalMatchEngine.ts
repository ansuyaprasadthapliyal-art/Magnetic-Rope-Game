import {
  createInitialWorldState,
  fromFp,
  placeMagnetAndSimulate,
  validatePlacement,
  type MagnetVariantId,
  type PhysicsKeyframe,
  type SimResult,
  type ValidationResult,
  type WorldState,
} from '@mrg/physics';
import type { PlayerSlot, RoomConfig } from '@mrg/shared';
import { canUseVariant, consumeVariant } from '@mrg/shared';

export interface OfflineTurnOutcome {
  simResult: SimResult;
  placedBy: PlayerSlot;
  placedByIndex: number;
  pickedUpCount: number;
  snappedMagnetPositions: Array<{ id: number; x: number; y: number; color: string }>;
  willWinAfterResolve: boolean;
}

export class LocalMatchEngine {
  public config: RoomConfig;
  public players: PlayerSlot[];
  public world: WorldState;
  public activePlayerIndex = 0;
  public phase: 'PLAYING' | 'FINISHED' = 'PLAYING';
  public winner: PlayerSlot | null = null;
  public isAnimatingTurn = false;
  private pendingOutcome: OfflineTurnOutcome | null = null;

  constructor(config: RoomConfig, players: PlayerSlot[]) {
    this.config = { ...config };
    this.players = players.map((p) => ({
      ...p,
      remainingMagnets: config.magnetsPerPlayer,
    }));
    this.world = createInitialWorldState(config.ropeSize, config.surface);
  }

  get activePlayer(): PlayerSlot {
    return this.players[this.activePlayerIndex];
  }

  validateCandidate(
    xFp: number,
    yFp: number,
    variantId: MagnetVariantId = 'STANDARD'
  ): ValidationResult {
    return validatePlacement(this.world, { x: xFp, y: yFp }, variantId);
  }

  /**
   * Places the magnet, runs deterministic simulation, and decrements the placed stone.
   * Snapped pickups and turn advancement are DEFERRED until the visual snap + fly-back
   * choreography completes (so the HUD never spoils the outcome early).
   */
  submitPlacement(
    xFp: number,
    yFp: number,
    variantId: MagnetVariantId = 'STANDARD'
  ): { ok: true; outcome: OfflineTurnOutcome } | { ok: false; reason: string } {
    if (this.phase !== 'PLAYING' || this.isAnimatingTurn) {
      return { ok: false, reason: 'MATCH_BUSY' };
    }

    const check = this.validateCandidate(xFp, yFp, variantId);
    if (!check.valid) {
      return { ok: false, reason: check.reason ?? 'INVALID_PLACEMENT' };
    }

    const playerIndex = this.activePlayerIndex;
    const player = this.players[playerIndex];
    if (!canUseVariant(player, variantId)) {
      return { ok: false, reason: 'VARIANT_UNAVAILABLE' };
    }
    consumeVariant(player, variantId);
    player.remainingMagnets = Math.max(0, player.remainingMagnets - 1);

    const simResult = placeMagnetAndSimulate(
      this.world,
      player.id,
      { x: xFp, y: yFp },
      variantId
    );

    const snappedIds = new Set<number>();
    for (const cluster of simResult.snappedClusters) {
      for (const id of cluster) snappedIds.add(id);
    }

    const lastKf = simResult.keyframes[simResult.keyframes.length - 1];
    const colorMap = new Map(this.players.map((p) => [p.id, p.color]));
    const snappedMagnetPositions: Array<{ id: number; x: number; y: number; color: string }> = [];

    if (lastKf && snappedIds.size > 0) {
      for (const m of lastKf.magnets) {
        if (snappedIds.has(m.id)) {
          snappedMagnetPositions.push({
            id: m.id,
            x: fromFp(m.xFp),
            y: fromFp(m.yFp),
            color: colorMap.get(player.id) ?? player.color,
          });
        }
      }
    }

    const pickedUpCount = snappedIds.size;
    const willWinAfterResolve = player.remainingMagnets + pickedUpCount <= 0;

    const outcome: OfflineTurnOutcome = {
      simResult,
      placedBy: player,
      placedByIndex: playerIndex,
      pickedUpCount,
      snappedMagnetPositions,
      willWinAfterResolve,
    };

    this.isAnimatingTurn = true;
    this.pendingOutcome = outcome;

    return { ok: true, outcome };
  }

  /**
   * Called each time a snapped magnet lands back into the active player's reserve stack.
   */
  incrementCollectedStone(playerIndex: number): void {
    const p = this.players[playerIndex];
    if (p) {
      p.remainingMagnets += 1;
    }
  }

  /**
   * Finalizes turn advancement or victory ONLY after all physics playback & fly-back arcs complete.
   */
  commitTurnResolution(): OfflineTurnOutcome | null {
    const outcome = this.pendingOutcome;
    this.pendingOutcome = null;
    this.isAnimatingTurn = false;
    if (!outcome) return null;

    if (outcome.willWinAfterResolve && outcome.placedBy.remainingMagnets <= 0) {
      outcome.placedBy.remainingMagnets = 0;
      this.phase = 'FINISHED';
      this.winner = outcome.placedBy;
    } else {
      this.activePlayerIndex = (this.activePlayerIndex + 1) % this.players.length;
    }
    return outcome;
  }

  resetRematch(): void {
    this.players = this.players.map((p) => ({
      ...p,
      remainingMagnets: this.config.magnetsPerPlayer,
      variantUses: undefined,
    }));
    this.world = createInitialWorldState(this.config.ropeSize, this.config.surface);
    this.activePlayerIndex = 0;
    this.phase = 'PLAYING';
    this.winner = null;
    this.isAnimatingTurn = false;
    this.pendingOutcome = null;
  }
}

export interface InterpolatedFrame {
  magnets: Array<{ id: number; x: number; y: number; clusterId: number }>;
  rope: Array<{ x: number; y: number }>;
  snapEvents: number[][];
  done: boolean;
}

/**
 * Interpolates server/local PhysicsKeyframe[] at 60fps for smooth rendering.
 */
export class KeyframeInterpolator {
  private keyframes: PhysicsKeyframe[] = [];
  private startTimeMs = 0;
  private lastTickFired = -1;
  private playbackSpeed = 1.0;

  start(keyframes: PhysicsKeyframe[], playbackSpeed = 1.0): void {
    this.keyframes = keyframes;
    this.startTimeMs = performance.now();
    this.lastTickFired = -1;
    this.playbackSpeed = playbackSpeed;
  }

  get isActive(): boolean {
    return this.keyframes.length > 0;
  }

  sample(nowMs: number): InterpolatedFrame | null {
    if (this.keyframes.length === 0) return null;

    const elapsedSec = ((nowMs - this.startTimeMs) / 1000) * this.playbackSpeed;
    const currentTick = elapsedSec * 60;
    const lastKf = this.keyframes[this.keyframes.length - 1];

    if (currentTick >= lastKf.tick) {
      const snaps = this.collectSnapEventsUpTo(lastKf.tick);
      this.keyframes = [];
      return {
        magnets: lastKf.magnets.map((m) => ({
          id: m.id,
          x: fromFp(m.xFp),
          y: fromFp(m.yFp),
          clusterId: m.clusterId,
        })),
        rope: lastKf.rope.map((r) => ({ x: fromFp(r.xFp), y: fromFp(r.yFp) })),
        snapEvents: snaps,
        done: true,
      };
    }

    let idx = 0;
    while (idx < this.keyframes.length - 2 && this.keyframes[idx + 1].tick <= currentTick) {
      idx++;
    }
    const a = this.keyframes[idx];
    const b = this.keyframes[idx + 1];
    const span = Math.max(1, b.tick - a.tick);
    const alpha = Math.min(1, Math.max(0, (currentTick - a.tick) / span));

    const bMap = new Map(b.magnets.map((m) => [m.id, m]));
    const magnets = a.magnets.map((ma) => {
      const mb = bMap.get(ma.id) ?? ma;
      return {
        id: ma.id,
        x: fromFp(ma.xFp) + (fromFp(mb.xFp) - fromFp(ma.xFp)) * alpha,
        y: fromFp(ma.yFp) + (fromFp(mb.yFp) - fromFp(ma.yFp)) * alpha,
        clusterId: mb.clusterId,
      };
    });

    const rope = a.rope.map((ra, i) => {
      const rb = b.rope[i] ?? ra;
      return {
        x: fromFp(ra.xFp) + (fromFp(rb.xFp) - fromFp(ra.xFp)) * alpha,
        y: fromFp(ra.yFp) + (fromFp(rb.yFp) - fromFp(ra.yFp)) * alpha,
      };
    });

    const snapEvents = this.collectSnapEventsUpTo(Math.floor(currentTick));

    return {
      magnets,
      rope,
      snapEvents,
      done: false,
    };
  }

  private collectSnapEventsUpTo(tick: number): number[][] {
    const events: number[][] = [];
    for (const kf of this.keyframes) {
      if (kf.tick > this.lastTickFired && kf.tick <= tick && kf.snapEvents) {
        events.push(...kf.snapEvents);
      }
    }
    if (tick > this.lastTickFired) {
      this.lastTickFired = tick;
    }
    return events;
  }
}
