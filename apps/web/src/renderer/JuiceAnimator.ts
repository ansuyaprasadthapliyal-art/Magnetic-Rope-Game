import { getShapeForMagnet, type HematiteShape } from './HematitePieceRenderer';

export interface FlyingMagnet {
  id: number;
  shape: HematiteShape;
  color: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  startTimeMs: number;
  durationMs: number;
  landed: boolean;
}

export interface SnapCollectionSequence {
  holdUntilMs: number;
  stones: FlyingMagnet[];
  centroidX: number;
  centroidY: number;
  totalCount: number;
  playerIndex: number;
}

/**
 * Manages weighted drop Z-heights, brief snap-count hold, and staggered 2.5D
 * fly-back arcs returning collected magnets directly to the active player's stack.
 */
export class JuiceAnimator {
  private dropAnim: {
    magnetId: number;
    startTimeMs: number;
    durationMs: number;
  } | null = null;

  private snapSeq: SnapCollectionSequence | null = null;

  startDrop(magnetId: number): void {
    this.dropAnim = {
      magnetId,
      startTimeMs: performance.now(),
      durationMs: 120,
    };
  }

  getDropZHeight(magnetId: number, nowMs: number): number {
    if (!this.dropAnim || this.dropAnim.magnetId !== magnetId) return 0;
    const t = (nowMs - this.dropAnim.startTimeMs) / this.dropAnim.durationMs;
    if (t >= 1) {
      this.dropAnim = null;
      return 0;
    }
    // Gravity ease-in drop from z=26 -> 0
    return 26 * (1 - t * t);
  }

  startSnapCollection(
    stones: Array<{ id: number; x: number; y: number; color: string }>,
    targetX: number,
    targetY: number,
    playerIndex: number,
    yScale: number
  ): void {
    if (stones.length === 0) return;
    const now = performance.now();
    const holdDurationMs = 240; // Brief crisp pause to see +N SNAPPED!
    const staggerMs = 55;
    const flyDurationMs = 260;

    let sumX = 0;
    let sumY = 0;
    const flying: FlyingMagnet[] = stones.map((s, idx) => {
      const sy = s.y * yScale;
      sumX += s.x;
      sumY += sy;
      return {
        id: s.id,
        shape: getShapeForMagnet(s.id),
        color: s.color,
        startX: s.x,
        startY: sy,
        targetX,
        targetY,
        startTimeMs: now + holdDurationMs + idx * staggerMs,
        durationMs: flyDurationMs,
        landed: false,
      };
    });

    this.snapSeq = {
      holdUntilMs: now + holdDurationMs,
      stones: flying,
      centroidX: sumX / stones.length,
      centroidY: sumY / stones.length,
      totalCount: stones.length,
      playerIndex,
    };
  }

  get isCollecting(): boolean {
    return this.snapSeq !== null;
  }

  /**
   * Advances fly-back arcs, invokes `onStoneLanded` as each stone reaches the player's stack,
   * and invokes `onAllComplete` once the last stone lands.
   */
  sampleSnapCollection(
    nowMs: number,
    onStoneLanded: (playerIndex: number) => void,
    onAllComplete: () => void
  ): {
    stones: Array<{ x: number; y: number; zHeight: number; shape: HematiteShape; color: string; pulse: boolean }>;
    badge: { x: number; y: number; text: string; alpha: number } | null;
  } | null {
    if (!this.snapSeq) return null;

    const seq = this.snapSeq;
    const rendered: Array<{
      x: number;
      y: number;
      zHeight: number;
      shape: HematiteShape;
      color: string;
      pulse: boolean;
    }> = [];

    let allLanded = true;
    for (const st of seq.stones) {
      if (st.landed) continue;
      if (nowMs < st.startTimeMs) {
        // Still holding on the board before its staggered launch
        allLanded = false;
        rendered.push({
          x: st.startX,
          y: st.startY,
          zHeight: 2,
          shape: st.shape,
          color: st.color,
          pulse: true,
        });
      } else {
        const rawT = (nowMs - st.startTimeMs) / st.durationMs;
        if (rawT >= 1) {
          st.landed = true;
          onStoneLanded(seq.playerIndex);
        } else {
          allLanded = false;
          // Smooth cubic ease-in-out + parabolic Z-arc up to 54px
          const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
          const x = st.startX + (st.targetX - st.startX) * t;
          const y = st.startY + (st.targetY - st.startY) * t;
          const zHeight = Math.sin(rawT * Math.PI) * 54;
          rendered.push({
            x,
            y,
            zHeight,
            shape: st.shape,
            color: st.color,
            pulse: false,
          });
        }
      }
    }

    const badgeElapsed = nowMs - (seq.holdUntilMs - 440);
    const badgeAlpha = badgeElapsed < 750 ? Math.min(1, 1.3 - badgeElapsed / 750) : 0;
    const badge =
      badgeAlpha > 0
        ? {
            x: seq.centroidX,
            y: seq.centroidY - 26 - (badgeElapsed / 750) * 14,
            text: `+${seq.totalCount} SNAPPED!`,
            alpha: badgeAlpha,
          }
        : null;

    if (allLanded) {
      this.snapSeq = null;
      onAllComplete();
      return null;
    }

    return { stones: rendered, badge };
  }

  reset(): void {
    this.dropAnim = null;
    this.snapSeq = null;
  }
}
