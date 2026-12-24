import React, { useEffect, useRef, useState } from 'react';
import {
  MAGNET_PROFILES,
  evaluateMagneticTensionAt,
  fromFp,
  toFp,
  type MagnetVariantId,
  type SurfaceTheme,
  type WorldState,
} from '@mrg/physics';
import type { InterpolatedFrame, KeyframeInterpolator } from '../engine/LocalMatchEngine';
import { soundEngine, triggerHaptic } from '../audio/soundEngine';
import { woodTableRenderer } from '../renderer/WoodTableRenderer';
import { drawBraidedRope } from '../renderer/BraidedRopeRenderer';
import {
  drawHematiteMagnet,
  drawReserveStacks,
  getShapeForMagnet,
  setReserveAnchorsWorld,
} from '../renderer/HematitePieceRenderer';
import { computeArenaLayout, describeArenaLayout, isArenaDebugEnabled, type ArenaLayout } from '../renderer/arenaLayout';
import { resolvePlayerSkin } from '../engine/playerSkins';
import type { JuiceAnimator } from '../renderer/JuiceAnimator';

export const TABLE_Y_SCALE = 0.88;
const TOUCH_THUMB_OFFSET_WORLD = 64;
const TOUCH_THUMB_OFFSET_MAX_PX = 56;

function drawArenaDebugOverlay(
  ctx: CanvasRenderingContext2D,
  layout: ArenaLayout,
  width: number,
  height: number
): void {
  const info = describeArenaLayout(layout, width, height);
  ctx.save();
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = 'rgba(0, 200, 255, 0.85)';
  ctx.strokeRect(info.playArea.x + 0.5, info.playArea.y + 0.5, info.playArea.width - 1, info.playArea.height - 1);
  ctx.strokeStyle = 'rgba(255, 82, 82, 0.9)';
  ctx.strokeRect(
    info.rope.left,
    info.rope.top,
    info.rope.right - info.rope.left,
    info.rope.bottom - info.rope.top
  );
  ctx.setLineDash([]);
  info.reserveAnchors.forEach((a, i) => {
    ctx.beginPath();
    ctx.moveTo(a.x - 7, a.y);
    ctx.lineTo(a.x + 7, a.y);
    ctx.moveTo(a.x, a.y - 7);
    ctx.lineTo(a.x, a.y + 7);
    ctx.strokeStyle = 'rgba(255, 214, 0, 0.9)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = '700 9px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(i + 1), a.x + 9, a.y - 6);
  });
  const label = `${Math.round(width)}x${Math.round(height)}  x:${(info.coverageX * 100).toFixed(0)}% y:${(info.coverageY * 100).toFixed(0)}%  scale ${info.scale.toFixed(3)}`;
  ctx.font = '700 11px Inter, sans-serif';
  const textW = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(8, 18, 24, 0.82)';
  ctx.fillRect(info.playArea.x + 4, info.playArea.y + 4, textW + 12, 20);
  ctx.fillStyle = '#b8f3ff';
  ctx.textAlign = 'left';
  ctx.fillText(label, info.playArea.x + 10, info.playArea.y + 18);
  ctx.restore();
}

interface ArenaCanvasProps {
  world: WorldState;
  surface: SurfaceTheme;
  interpolator: KeyframeInterpolator;
  juiceAnimator: JuiceAnimator;
  activePlayerColor: string;
  activePlayerIndex: number;
  canInteract: boolean;
  selectedVariant?: MagnetVariantId;
  opponentDrag?: {
    playerId: string;
    xFp: number;
    yFp: number;
    active: boolean;
    variantId?: MagnetVariantId;
  } | null;
  players: Array<{
    id: string;
    name: string;
    color: string;
    remainingMagnets: number;
    skinId?: string | null;
  }>;
  playerColors: Record<string, string>;
  validateCandidate: (xFp: number, yFp: number, variantId: MagnetVariantId) => { valid: boolean; reason?: string };
  onPlaceMagnet: (xFp: number, yFp: number, variantId: MagnetVariantId) => void;
  onDragPreview?: (xFp: number, yFp: number, active: boolean) => void;
  isCoarsePointer?: boolean;
  drawRopeMode?: boolean;
  onRopeDrawn?: (pointsFp: Array<{ x: number; y: number }>) => void;
  onPlaybackComplete: () => void;
  onCollectedStoneLanded: (playerIndex: number) => void;
  onCollectionComplete: () => void;
}

export const ArenaCanvas: React.FC<ArenaCanvasProps> = (props) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [keyboardStatus, setKeyboardStatus] = useState('');
  const propsRef = useRef(props);
  propsRef.current = props;

  const pointerWorldRef = useRef<{
    x: number;
    y: number;
    active: boolean;
    zLift: number;
  }>({
    x: 0,
    y: 0,
    active: false,
    zLift: 0,
  });

  const pendingDropRef = useRef<{
    x: number;
    y: number;
    expiresAt: number;
    variantId: MagnetVariantId;
  } | null>(null);
  const opponentGhostRef = useRef<{
    x: number;
    y: number;
    alpha: number;
    playerId: string;
  } | null>(null);
  const tensionHapticFiredRef = useRef(false);
  const drawPathRef = useRef<Array<{ x: number; y: number }>>([]);
  const isDrawingRopeRef = useRef(false);
  const sizeRef = useRef({ width: 0, height: 0 });
  const lastPaintRef = useRef<{
    world: WorldState | null;
    players: unknown;
    activePlayerIndex: number;
    selectedVariant?: MagnetVariantId;
    canInteract: boolean;
    drawRopeMode: boolean;
    opponentDragActive: boolean;
  }>({
    world: null,
    players: null,
    activePlayerIndex: -1,
    selectedVariant: undefined,
    canInteract: false,
    drawRopeMode: false,
    opponentDragActive: false,
  });

  const snapFlashRef = useRef<{ x: number; y: number; alpha: number }[]>([]);
  const shakeRef = useRef(0);
  const wasPlayingRef = useRef(false);
  const tableBackgroundKeyRef = useRef('');

  // Cache the canvas size instead of reading layout on every animation frame.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const update = () => {
      const rect = canvas.getBoundingClientRect();
      sizeRef.current = { width: rect.width, height: rect.height };
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // Single uninterrupted 60fps requestAnimationFrame loop (reads latest props via propsRef)
  useEffect(() => {
    let rafId = 0;

    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const {
        world,
        surface,
        interpolator,
        juiceAnimator,
        activePlayerColor,
        activePlayerIndex,
        canInteract,
        selectedVariant,
        opponentDrag,
        players,
        playerColors,
        validateCandidate,
        drawRopeMode,
        onPlaybackComplete,
        onCollectedStoneLanded,
        onCollectionComplete,
      } = propsRef.current;

      const activeVariant: MagnetVariantId = selectedVariant ?? 'STANDARD';
      const activeVariantProfile = MAGNET_PROFILES[activeVariant];

      const playerSkins = players.map((p, idx) => resolvePlayerSkin(p, idx));
      const skinByPlayerId = new Map(players.map((p, idx) => [p.id, playerSkins[idx]]));

      const rect = sizeRef.current;
      if (rect.width < 1 || rect.height < 1) {
        rafId = requestAnimationFrame(render);
        return;
      }
      const rawDpr = window.devicePixelRatio || 1;
      // Cap the backing store: uncapped retina/4K buffers cost fill rate for
      // no visible gain at this art style.
      const dpr = Math.min(rawDpr, 2);
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      const sizeChanged = canvas.width !== targetW || canvas.height !== targetH;

      // Dirty-frame gate: an idle board (your opponent's turn, nothing moving)
      // must not repaint 60 times per second.
      const last = lastPaintRef.current;
      const propsChanged =
        last.world !== world ||
        last.players !== players ||
        last.activePlayerIndex !== activePlayerIndex ||
        last.selectedVariant !== selectedVariant ||
        last.canInteract !== canInteract ||
        last.drawRopeMode !== Boolean(drawRopeMode) ||
        last.opponentDragActive !== Boolean(opponentDrag?.active);
      const animating =
        interpolator.isActive ||
        juiceAnimator.isCollecting ||
        pointerWorldRef.current.active ||
        opponentGhostRef.current !== null ||
        snapFlashRef.current.length > 0 ||
        shakeRef.current > 0.1 ||
        pendingDropRef.current !== null ||
        (drawRopeMode && isDrawingRopeRef.current);

      if (!sizeChanged && !propsChanged && !animating) {
        rafId = requestAnimationFrame(render);
        return;
      }
      lastPaintRef.current = {
        world,
        players,
        activePlayerIndex,
        selectedVariant,
        canInteract,
        drawRopeMode: Boolean(drawRopeMode),
        opponentDragActive: Boolean(opponentDrag?.active),
      };

      if (sizeChanged) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const layout = computeArenaLayout({
        width: rect.width,
        height: rect.height,
        world,
        playerCount: players.length,
        yScale: TABLE_Y_SCALE,
      });
      setReserveAnchorsWorld(layout.reserveAnchorsWorld);
      if (isArenaDebugEnabled()) {
        (window as unknown as { __mrgArenaDebug?: unknown }).__mrgArenaDebug =
          describeArenaLayout(layout, rect.width, rect.height);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Static tabletop lives in the element's CSS background (baked once
      // per size/surface). Clearing is far cheaper than blitting it every frame.
      const tableKey = `${surface}:${Math.round(rect.width)}x${Math.round(rect.height)}`;
      if (tableBackgroundKeyRef.current !== tableKey) {
        tableBackgroundKeyRef.current = tableKey;
        canvas.style.backgroundImage = `url(${woodTableRenderer.getSurfaceDataUrl(
          rect.width,
          rect.height,
          surface
        )})`;
        canvas.style.backgroundSize = '100% 100%';
        canvas.style.backgroundRepeat = 'no-repeat';
      }
      ctx.clearRect(0, 0, rect.width, rect.height);

      // 1b. Reserve towers/plaques in screen space so they stay readable and
      // never squeeze (or get clipped by) the rope arena.
      drawReserveStacks(
        ctx,
        players.map((p, idx) => ({ ...p, skinId: playerSkins[idx] })),
        activePlayerIndex,
        layout.reserveAnchorsScreen
      );

      // Subtle camera micro-shake on snap impacts
      let shakeX = 0;
      let shakeY = 0;
      if (shakeRef.current > 0.1) {
        shakeX = (Math.sin(now * 0.09) * shakeRef.current) | 0;
        shakeY = (Math.cos(now * 0.11) * shakeRef.current) | 0;
        shakeRef.current *= 0.86;
      } else {
        shakeRef.current = 0;
      }

      ctx.save();
      ctx.translate(
        layout.screenCenter.x + shakeX - layout.worldCenter.x * layout.scale,
        layout.screenCenter.y + shakeY - layout.worldCenter.y * layout.scale * TABLE_Y_SCALE
      );
      ctx.scale(layout.scale, layout.scale);

      // 2. Sample interpolated physics frame or settled world
      let frame: InterpolatedFrame | null = null;
      if (interpolator.isActive) {
        wasPlayingRef.current = true;
        frame = interpolator.sample(now);
        if (frame && frame.snapEvents.length > 0) {
          soundEngine.playSnap(frame.snapEvents.length + 1);
          triggerHaptic('SNAP');
          shakeRef.current = 3.2;
          for (const pair of frame.snapEvents) {
            const mA = frame.magnets.find((m) => m.id === pair[0]);
            const mB = frame.magnets.find((m) => m.id === pair[1]);
            if (mA && mB) {
              snapFlashRef.current.push({
                x: (mA.x + mB.x) / 2,
                y: ((mA.y + mB.y) / 2) * TABLE_Y_SCALE,
                alpha: 1.0,
              });
            }
          }
        }
        if (frame?.done) {
          wasPlayingRef.current = false;
          onPlaybackComplete();
        }
      } else if (wasPlayingRef.current) {
        wasPlayingRef.current = false;
        onPlaybackComplete();
      }

      const ropePts = frame
        ? frame.rope
        : world.rope.nodes.map((n) => ({ x: fromFp(n.pos.x), y: fromFp(n.pos.y) }));

      const magnets = frame
        ? frame.magnets.map((m) => {
            const orig = world.magnets.find((wm) => wm.id === m.id);
            return {
              id: m.id,
              x: m.x,
              y: m.y,
              radius: orig ? fromFp(orig.radiusFp) : 14,
              color: orig ? (playerColors[orig.ownerId] ?? '#c89b54') : activePlayerColor,
              ownerId: orig?.ownerId ?? '',
              variantId: orig?.variantId ?? 'STANDARD',
              clusterId: m.clusterId,
            };
          })
        : world.magnets.map((m) => ({
            id: m.id,
            x: fromFp(m.pos.x),
            y: fromFp(m.pos.y),
            radius: fromFp(m.radiusFp),
            color: playerColors[m.ownerId] ?? '#c89b54',
            ownerId: m.ownerId,
            variantId: m.variantId,
            clusterId: m.clusterId,
          }));

      // 3. Draw Knotted Burnt-Orange Braided Rope
      drawBraidedRope(ctx, ropePts, TABLE_Y_SCALE, propsRef.current.isCoarsePointer);

      // 5. Drag-and-Aim tension check for micro-tremors
      const isDragging =
        canInteract &&
        pointerWorldRef.current.active &&
        !interpolator.isActive &&
        !juiceAnimator.isCollecting;

      if (isDragging) {
        pointerWorldRef.current.zLift += (26 - pointerWorldRef.current.zLift) * 0.28;
      } else {
        pointerWorldRef.current.zLift = 0;
      }

      const dragX = pointerWorldRef.current.x;
      const dragY = pointerWorldRef.current.y;
      let dragTensionRatio = 0;
      let dragValid = false;
      const surfaceThreshold = Math.max(1, fromFp(world.surfaceProfile.staticFrictionThresholdFp));
      const influenceRangePx = fromFp(world.config.maxInfluenceRadiusFp);

      if (isDragging) {
        const xFp = toFp(dragX);
        const yFp = toFp(dragY);
        dragValid = validateCandidate(xFp, yFp, activeVariant).valid;
        if (dragValid) {
          const tension = evaluateMagneticTensionAt(world, { x: xFp, y: yFp });
          // Use the stronger of net force vs single-magnet peak pull so opposite-side
          // magnets canceling out can never hide a real trap/snap risk.
          const effectiveForce = Math.max(
            fromFp(tension.netForceMagFp),
            fromFp(tension.maxPairForceFp)
          );
          dragTensionRatio = effectiveForce / surfaceThreshold;
          if (dragTensionRatio >= 0.9 && !tensionHapticFiredRef.current) {
            tensionHapticFiredRef.current = true;
            if (propsRef.current.isCoarsePointer && typeof navigator !== 'undefined' && navigator.vibrate) {
              navigator.vibrate(10);
            }
          } else if (dragTensionRatio <= 0.65) {
            tensionHapticFiredRef.current = false;
          }
        }
      }

      // 6. Draw Active Board Magnets (sorted back-to-front by Y)
      const sortedMagnets = [...magnets].sort((a, b) => a.y - b.y);
      for (const m of sortedMagnets) {
        let jitterX = 0;
        let jitterY = 0;
        let wobbleRot = (m.id % 5) * 0.25 - 0.5;

        if (isDragging && dragValid && dragTensionRatio >= 0.55) {
          const dist = Math.hypot(m.x - dragX, m.y - dragY);
          const maxPullDist = influenceRangePx + 14 + m.radius;
          if (dist < maxPullDist) {
            const intensity = Math.min(1, (1 - dist / maxPullDist) * dragTensionRatio);
            jitterX = Math.sin(now * 0.18 + m.id) * 1.6 * intensity;
            jitterY = Math.cos(now * 0.21 + m.id) * 1.2 * intensity;
            wobbleRot += Math.sin(now * 0.24 + m.id) * 0.07 * intensity;
          }
        }

        const dropZ = juiceAnimator.getDropZHeight(m.id, now);
        drawHematiteMagnet(ctx, {
          x: m.x + jitterX,
          y: m.y * TABLE_Y_SCALE + jitterY,
          radius: m.radius,
          shape: getShapeForMagnet(m.id),
          stoneIndex: m.id,
          zHeight: dropZ,
          rotation: wobbleRot,
          playerColor: m.color,
          skinId: skinByPlayerId.get(m.ownerId),
          variantId: m.variantId,
          isClustered: m.clusterId !== -1,
        });
      }

      // 6b. Smooth opponent drag ghost (network frame -> eased local render)
      if (opponentDrag?.active) {
        const targetX = fromFp(opponentDrag.xFp);
        const targetY = fromFp(opponentDrag.yFp);
        const current = opponentGhostRef.current;
        opponentGhostRef.current = {
          x: current ? current.x + (targetX - current.x) * 0.35 : targetX,
          y: current ? current.y + (targetY - current.y) * 0.35 : targetY,
          alpha: Math.min(1, (current?.alpha ?? 0) + 0.2),
          playerId: opponentDrag.playerId,
        };
      } else if (opponentGhostRef.current) {
        opponentGhostRef.current.alpha -= 0.08;
        if (opponentGhostRef.current.alpha <= 0) opponentGhostRef.current = null;
      }

      const ghost = opponentGhostRef.current;
      if (ghost && ghost.alpha > 0) {
        const ghostColor = playerColors[ghost.playerId] ?? '#c89b54';
        const ghostVariant = opponentDrag?.variantId ?? 'STANDARD';
        const ghostRadius = fromFp(MAGNET_PROFILES[ghostVariant].radiusFp);
        ctx.save();
        ctx.globalAlpha = ghost.alpha * 0.9;
        ctx.beginPath();
        ctx.arc(ghost.x, ghost.y * TABLE_Y_SCALE, ghostRadius + 5, 0, Math.PI * 2);
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = ghostColor;
        ctx.stroke();
        ctx.setLineDash([]);
        drawHematiteMagnet(ctx, {
          x: ghost.x,
          y: ghost.y * TABLE_Y_SCALE,
          radius: ghostRadius,
          shape: getShapeForMagnet(world.nextMagnetId + 1),
          stoneIndex: world.nextMagnetId + 1,
          zHeight: 14,
          playerColor: ghostColor,
          skinId: skinByPlayerId.get(ghost.playerId),
          variantId: ghostVariant,
          alpha: ghost.alpha * 0.5,
        });
        ctx.restore();
      }

      // 7. Draw Snapped Fly-Back Stones + "+N SNAPPED!" Floating Badge
      const collectionFrame = juiceAnimator.sampleSnapCollection(
        now,
        onCollectedStoneLanded,
        onCollectionComplete
      );
      if (collectionFrame) {
        for (const st of collectionFrame.stones) {
          drawHematiteMagnet(ctx, {
            x: st.x,
            y: st.y,
            radius: 13.5,
            shape: st.shape,
            zHeight: st.zHeight,
            playerColor: st.color,
            isClustered: st.pulse,
          });
        }
        if (collectionFrame.badge) {
          ctx.save();
          ctx.globalAlpha = collectionFrame.badge.alpha;
          ctx.font = '800 16px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#090b0e';
          ctx.fillText(
            collectionFrame.badge.text,
            collectionFrame.badge.x + 1,
            collectionFrame.badge.y + 1.5
          );
          ctx.fillStyle = '#facc15';
          ctx.fillText(
            collectionFrame.badge.text,
            collectionFrame.badge.x,
            collectionFrame.badge.y
          );
          ctx.restore();
        }
      }

      // Clear pending drop once server/local simulation or turn change lands
      if (
        pendingDropRef.current &&
        (interpolator.isActive || !canInteract || performance.now() > pendingDropRef.current.expiresAt)
      ) {
        pendingDropRef.current = null;
      }

      // Draw pending optimistic drop so magnet stays visibly fixed on release.
      // Only while this player can still act: never paint it on the opponent's turn.
      if (pendingDropRef.current && !isDragging && canInteract) {
        const pendingVariant = pendingDropRef.current.variantId;
        const pendingRadius = fromFp(MAGNET_PROFILES[pendingVariant].radiusFp);
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.012);
        ctx.save();
        ctx.beginPath();
        ctx.arc(
          pendingDropRef.current.x,
          pendingDropRef.current.y * TABLE_Y_SCALE,
          pendingRadius + 5 + pulse * 2,
          0,
          Math.PI * 2
        );
        ctx.lineWidth = 2;
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.32 + pulse * 0.38})`;
        ctx.stroke();
        ctx.restore();

        drawHematiteMagnet(ctx, {
          x: pendingDropRef.current.x,
          y: pendingDropRef.current.y * TABLE_Y_SCALE,
          radius: pendingRadius,
          shape: getShapeForMagnet(world.nextMagnetId),
          stoneIndex: world.nextMagnetId,
          zHeight: 0,
          playerColor: propsRef.current.activePlayerColor,
          skinId: playerSkins[activePlayerIndex],
          variantId: pendingVariant,
          isClustered: false,
        });
      }

      // 8. Drag-and-Aim Elevated Magnet + Target Reticle
      if (isDragging) {
        const dropScreenY = dragY * TABLE_Y_SCALE;
        const radius = fromFp(activeVariantProfile.radiusFp);
        const isDanger = dragTensionRatio >= 1.0;
        const isTense = dragTensionRatio >= 0.6 && !isDanger;

        const ringColor = !dragValid
          ? 'rgba(224, 82, 60, 0.88)'
          : isDanger
            ? 'rgba(239, 68, 68, 0.95)'
            : isTense
              ? 'rgba(245, 158, 11, 0.92)'
              : 'rgba(22, 199, 132, 0.88)';

        ctx.save();
        ctx.translate(dragX, dropScreenY);
        ctx.scale(1, TABLE_Y_SCALE);
        ctx.beginPath();
        ctx.arc(0, 0, radius + 3, 0, Math.PI * 2);
        ctx.lineWidth = isDanger ? 2.6 : 2;
        ctx.strokeStyle = ringColor;
        if (!isDanger) ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        if (dragValid && dragTensionRatio >= 0.45) {
          for (const m of magnets) {
            const dist = Math.hypot(m.x - dragX, m.y - dragY);
            const maxPullDist = influenceRangePx + radius + m.radius;
            if (dist < maxPullDist && dist > 1) {
              const alpha = Math.min(0.85, 0.22 + dragTensionRatio * 0.42);
              ctx.beginPath();
              ctx.moveTo(dragX, dropScreenY);
              ctx.lineTo(m.x, m.y * TABLE_Y_SCALE);
              ctx.strokeStyle = isDanger
                ? `rgba(239, 68, 68, ${alpha})`
                : isTense
                  ? `rgba(245, 158, 11, ${alpha})`
                  : `rgba(244, 196, 84, ${alpha * 0.65})`;
              ctx.lineWidth = isDanger ? 2.2 : 1.5;
              if (!isDanger) ctx.setLineDash([4, 4]);
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }
        }

        if (dragValid) {
          const cueLabel = isDanger ? '✕ DANGER' : isTense ? '▲ TENSE' : '● SAFE';
          const cueColor = isDanger ? '#f87171' : isTense ? '#fbbf24' : '#34d399';
          ctx.save();
          ctx.font = '800 10px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(6, 20, 18, 0.84)';
          const pillW = isDanger ? 64 : isTense ? 58 : 52;
          const pillY = dropScreenY + radius * TABLE_Y_SCALE + 10;
          ctx.beginPath();
          ctx.roundRect(dragX - pillW / 2, pillY - 9, pillW, 14, 7);
          ctx.fill();
          ctx.fillStyle = cueColor;
          ctx.fillText(cueLabel, dragX, pillY + 1.5);
          ctx.restore();
        }

        drawHematiteMagnet(ctx, {
          x: dragX,
          y: dropScreenY,
          radius,
          shape: getShapeForMagnet(world.nextMagnetId),
          stoneIndex: world.nextMagnetId,
          zHeight: pointerWorldRef.current.zLift,
          playerColor: activePlayerColor,
          skinId: playerSkins[activePlayerIndex],
          variantId: activeVariant,
          alpha: dragValid ? 0.96 : 0.65,
        });
      }

      // 9. Snap Spark Bursts
      if (snapFlashRef.current.length > 0) {
        for (const flash of snapFlashRef.current) {
          ctx.beginPath();
          ctx.arc(flash.x, flash.y, 36 * (1.2 - flash.alpha), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 224, 140, ${flash.alpha})`;
          ctx.lineWidth = 3.5;
          ctx.stroke();
          flash.alpha -= 0.06;
        }
        snapFlashRef.current = snapFlashRef.current.filter((f) => f.alpha > 0);
      }

      // 10. Freehand Custom Rope Drawing Preview
      if (propsRef.current.drawRopeMode && drawPathRef.current.length > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(drawPathRef.current[0].x, drawPathRef.current[0].y * TABLE_Y_SCALE);
        for (let i = 1; i < drawPathRef.current.length; i++) {
          ctx.lineTo(drawPathRef.current[i].x, drawPathRef.current[i].y * TABLE_Y_SCALE);
        }
        ctx.strokeStyle = 'rgba(244, 111, 39, 0.92)';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([12, 8]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.restore();
      if (isArenaDebugEnabled()) {
        drawArenaDebugOverlay(ctx, layout, rect.width, rect.height);
      }
      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const toWorldCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const layout = computeArenaLayout({
      width: rect.width,
      height: rect.height,
      world: propsRef.current.world,
      playerCount: propsRef.current.players.length,
      yScale: TABLE_Y_SCALE,
    });
    const point = layout.screenToWorld({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
    const isTouch = e.pointerType === 'touch' && !propsRef.current.drawRopeMode;
    if (!isTouch) return point;

    // Thumb offset: keep it roughly constant in CSS pixels instead of growing
    // with the arena, and never let it push the aim reticle outside the view.
    const offsetWorld = Math.min(
      TOUCH_THUMB_OFFSET_WORLD,
      TOUCH_THUMB_OFFSET_MAX_PX / (layout.scale * TABLE_Y_SCALE)
    );
    const minX = layout.worldCenter.x - layout.halfExtentX;
    const maxX = layout.worldCenter.x + layout.halfExtentX;
    const minY = layout.worldCenter.y - layout.halfExtentY;
    const maxY = layout.worldCenter.y + layout.halfExtentY;
    return {
      x: Math.min(maxX, Math.max(minX, point.x)),
      y: Math.min(maxY, Math.max(minY, point.y - offsetWorld)),
    };
  };

  const cancelRopeDraw = () => {
    isDrawingRopeRef.current = false;
    drawPathRef.current = [];
  };

  const cancelPointerAim = () => {
    cancelRopeDraw();
    pointerWorldRef.current.active = false;
    pointerWorldRef.current.zLift = 0;
    tensionHapticFiredRef.current = false;
    propsRef.current.onDragPreview?.(0, 0, false);
  };

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && (pointerWorldRef.current.active || isDrawingRopeRef.current)) {
        cancelPointerAim();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) {
      cancelPointerAim();
      return;
    }
    // A new attempt supersedes the previous optimistic magnet: it is a visual
    // hint only and must never lock the next drop.
    pendingDropRef.current = null;
    const { canInteract, interpolator, juiceAnimator, onDragPreview, drawRopeMode } = propsRef.current;
    if (drawRopeMode && canInteract) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = toWorldCoords(e);
      drawPathRef.current = [{ x: pt.x, y: pt.y }];
      isDrawingRopeRef.current = true;
      return;
    }
    if (drawRopeMode || !canInteract || interpolator.isActive || juiceAnimator.isCollecting) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toWorldCoords(e);
    pointerWorldRef.current = {
      x: pt.x,
      y: pt.y,
      active: true,
      zLift: 2,
    };
    onDragPreview?.(toFp(pt.x), toFp(pt.y), true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { canInteract, interpolator, juiceAnimator, onDragPreview, drawRopeMode } = propsRef.current;
    if (drawRopeMode) {
      if (!isDrawingRopeRef.current) return;
      const pt = toWorldCoords(e);
      const last = drawPathRef.current[drawPathRef.current.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 8) {
        drawPathRef.current.push({ x: pt.x, y: pt.y });
      }
      return;
    }
    // Desktop hover-aim: track 1:1 mouse cursor even before click
    if (!pointerWorldRef.current.active) {
      if (
        e.pointerType === 'mouse' &&
        canInteract &&
        !interpolator.isActive &&
        !juiceAnimator.isCollecting &&
        !pendingDropRef.current
      ) {
        const pt = toWorldCoords(e);
        pointerWorldRef.current = { x: pt.x, y: pt.y, active: true, zLift: 10 };
        onDragPreview?.(toFp(pt.x), toFp(pt.y), true);
      }
      return;
    }
    const pt = toWorldCoords(e);
    pointerWorldRef.current.x = pt.x;
    pointerWorldRef.current.y = pt.y;
    onDragPreview?.(toFp(pt.x), toFp(pt.y), true);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { drawRopeMode, onRopeDrawn } = propsRef.current;
    if (drawRopeMode && isDrawingRopeRef.current) {
      isDrawingRopeRef.current = false;
      const pts = drawPathRef.current;
      drawPathRef.current = [];
      if (pts.length >= 6 && onRopeDrawn) {
        onRopeDrawn(pts.map((p) => ({ x: toFp(p.x), y: toFp(p.y) })));
      }
      return;
    }
    if (e.button === 2 || !pointerWorldRef.current.active) return;
    const pt = toWorldCoords(e);
    cancelPointerAim();
    placeAt(pt);
  };

  const placeAt = (pt: { x: number; y: number }) => {
    const { canInteract, interpolator, juiceAnimator, validateCandidate, onPlaceMagnet, selectedVariant, drawRopeMode } =
      propsRef.current;
    if (!canInteract || drawRopeMode || interpolator.isActive || juiceAnimator.isCollecting) return;
    const xFp = toFp(pt.x);
    const yFp = toFp(pt.y);
    const variantId = selectedVariant ?? 'STANDARD';
    const result = validateCandidate(xFp, yFp, variantId);
    if (!result.valid) {
      setKeyboardStatus('Invalid placement. Move the aim point inside the rope and away from other magnets.');
      return;
    }
    pendingDropRef.current = { x: pt.x, y: pt.y, expiresAt: performance.now() + 1200, variantId };
    setKeyboardStatus('Magnet placed.');
    onPlaceMagnet(xFp, yFp, variantId);
  };

  const handleKeyboardAim = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    const current = propsRef.current;
    if (event.key === 'Escape') {
      cancelPointerAim();
      setKeyboardStatus('Aim canceled.');
      return;
    }
    if (!current.canInteract || current.drawRopeMode || current.interpolator.isActive || current.juiceAnimator.isCollecting) return;
    const key = event.key;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' '].includes(key)) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const layout = computeArenaLayout({ width: rect.width, height: rect.height, world: current.world, playerCount: current.players.length, yScale: TABLE_Y_SCALE });
    const point = pointerWorldRef.current.active ? pointerWorldRef.current : layout.worldCenter;
    if (key === 'Enter' || key === ' ') {
      cancelPointerAim();
      if (!event.repeat) placeAt(point);
      return;
    }
    const step = event.shiftKey ? 4 : 20;
    const x = Math.min(layout.worldCenter.x + layout.halfExtentX, Math.max(layout.worldCenter.x - layout.halfExtentX, point.x + (key === 'ArrowRight' ? step : key === 'ArrowLeft' ? -step : 0)));
    const y = Math.min(layout.worldCenter.y + layout.halfExtentY, Math.max(layout.worldCenter.y - layout.halfExtentY, point.y + (key === 'ArrowDown' ? step : key === 'ArrowUp' ? -step : 0)));
    pointerWorldRef.current = { x, y, active: true, zLift: 10 };
    current.onDragPreview?.(toFp(x), toFp(y), true);
    const result = current.validateCandidate(toFp(x), toFp(y), current.selectedVariant ?? 'STANDARD');
    setKeyboardStatus(`Aim ${Math.round(x)}, ${Math.round(y)}. ${result.valid ? 'Valid placement' : 'Invalid placement'}.`);
  };

  return (
    <>
    <span className="arena-sr-only" aria-live="polite">{keyboardStatus}</span>
    <canvas
      ref={canvasRef}
      tabIndex={props.canInteract && !props.drawRopeMode ? 0 : -1}
      aria-label="Game board. Arrow keys aim, Enter places a magnet, Escape cancels. Hold Shift for smaller steps."
      onKeyDown={handleKeyboardAim}
      onBlur={cancelPointerAim}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && e.buttons === 0) {
          cancelPointerAim();
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        cancelPointerAim();
      }}
      onPointerCancel={cancelPointerAim}
      onLostPointerCapture={cancelPointerAim}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        touchAction: 'none',
        overscrollBehavior: 'none',
        borderRadius: '16px',
        cursor: props.drawRopeMode ? 'crosshair' : props.canInteract ? 'grab' : 'default',
      }}
    />
    </>
  );
};
