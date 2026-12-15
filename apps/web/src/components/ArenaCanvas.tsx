import React, { useEffect, useRef } from 'react';
import {
  MAGNET_PROFILES,
  evaluateMagneticTensionAt,
  fromFp,
  toFp,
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
} from '../renderer/HematitePieceRenderer';
import type { JuiceAnimator } from '../renderer/JuiceAnimator';

export const TABLE_Y_SCALE = 0.88;
const WORLD_EXTENT = 320;
const TOUCH_THUMB_OFFSET_WORLD = 64;

interface ArenaCanvasProps {
  world: WorldState;
  surface: SurfaceTheme;
  interpolator: KeyframeInterpolator;
  juiceAnimator: JuiceAnimator;
  activePlayerColor: string;
  activePlayerIndex: number;
  canInteract: boolean;
  opponentDrag?: {
    playerId: string;
    xFp: number;
    yFp: number;
    active: boolean;
  } | null;
  players: Array<{ id: string; name: string; color: string; remainingMagnets: number }>;
  playerColors: Record<string, string>;
  validateCandidate: (xFp: number, yFp: number) => { valid: boolean; reason?: string };
  onPlaceMagnet: (xFp: number, yFp: number) => void;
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

  const pendingDropRef = useRef<{ x: number; y: number; expiresAt: number } | null>(null);
  const opponentGhostRef = useRef<{
    x: number;
    y: number;
    alpha: number;
    playerId: string;
  } | null>(null);
  const tensionHapticFiredRef = useRef(false);
  const drawPathRef = useRef<Array<{ x: number; y: number }>>([]);
  const isDrawingRopeRef = useRef(false);

  const computeWorldExtent = (rect: DOMRect, world: WorldState): number => {
    if (rect.width < 700) return WORLD_EXTENT;
    let maxCoord = 180;
    for (const n of world.rope.nodes) {
      const ax = Math.abs(fromFp(n.pos.x));
      const ay = Math.abs(fromFp(n.pos.y));
      if (ax > maxCoord) maxCoord = ax;
      if (ay > maxCoord) maxCoord = ay;
    }
    return Math.min(WORLD_EXTENT, Math.max(225, maxCoord + 46));
  };
  const snapFlashRef = useRef<{ x: number; y: number; alpha: number }[]>([]);
  const shakeRef = useRef(0);
  const wasPlayingRef = useRef(false);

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
        opponentDrag,
        players,
        playerColors,
        validateCandidate,
        onPlaybackComplete,
        onCollectedStoneLanded,
        onCollectionComplete,
      } = propsRef.current;

      const rect = canvas.getBoundingClientRect();
      const rawDpr = window.devicePixelRatio || 1;
      const dpr = propsRef.current.isCoarsePointer ? Math.min(rawDpr, 2.0) : rawDpr;
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const size = Math.min(rect.width, rect.height);
      const extent = computeWorldExtent(rect, world);
      const scale = size / (extent * 2);
      const cx = rect.width / 2;
      const cy = rect.height / 2;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Sunlit Wood / Felt / Ice Tabletop Surface
      woodTableRenderer.draw(ctx, rect.width, rect.height, surface);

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

      ctx.translate(cx + shakeX, cy + shakeY);
      ctx.scale(scale, scale);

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
              clusterId: m.clusterId,
            };
          })
        : world.magnets.map((m) => ({
            id: m.id,
            x: fromFp(m.pos.x),
            y: fromFp(m.pos.y),
            radius: fromFp(m.radiusFp),
            color: playerColors[m.ownerId] ?? '#c89b54',
            clusterId: m.clusterId,
          }));

      // 3. Draw Player Profile Plaques & Stacked Reserve Towers Outside Rope
      drawReserveStacks(ctx, players, activePlayerIndex, TABLE_Y_SCALE);

      // 4. Draw Knotted Burnt-Orange Braided Rope
      drawBraidedRope(ctx, ropePts, TABLE_Y_SCALE);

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

      if (isDragging) {
        const xFp = toFp(dragX);
        const yFp = toFp(dragY);
        dragValid = validateCandidate(xFp, yFp).valid;
        if (dragValid) {
          const tension = evaluateMagneticTensionAt(world, { x: xFp, y: yFp });
          dragTensionRatio = Math.min(1, fromFp(tension.netForceMagFp) / 550);
          if (dragTensionRatio > 0.7 && !tensionHapticFiredRef.current) {
            tensionHapticFiredRef.current = true;
            if (propsRef.current.isCoarsePointer && typeof navigator !== 'undefined' && navigator.vibrate) {
              navigator.vibrate(8);
            }
          } else if (dragTensionRatio <= 0.55) {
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

        if (isDragging && dragValid && dragTensionRatio > 0.2) {
          const dist = Math.hypot(m.x - dragX, m.y - dragY);
          if (dist < 105) {
            const intensity = (1 - dist / 105) * dragTensionRatio;
            jitterX = Math.sin(now * 0.18 + m.id) * 1.4 * intensity;
            jitterY = Math.cos(now * 0.21 + m.id) * 1.1 * intensity;
            wobbleRot += Math.sin(now * 0.24 + m.id) * 0.06 * intensity;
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
        const ghostRadius = fromFp(MAGNET_PROFILES.STANDARD.radiusFp);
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

      // Draw pending optimistic drop so magnet stays visibly fixed on release
      if (pendingDropRef.current && !isDragging) {
        const pendingRadius = fromFp(MAGNET_PROFILES.STANDARD.radiusFp);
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
          isClustered: false,
        });
      }

      // 8. Drag-and-Aim Elevated Magnet + Target Reticle
      if (isDragging) {
        const dropScreenY = dragY * TABLE_Y_SCALE;
        const radius = fromFp(MAGNET_PROFILES.STANDARD.radiusFp);

        ctx.save();
        ctx.translate(dragX, dropScreenY);
        ctx.scale(1, TABLE_Y_SCALE);
        ctx.beginPath();
        ctx.arc(0, 0, radius + 3, 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = dragValid ? 'rgba(77, 158, 109, 0.85)' : 'rgba(224, 82, 60, 0.85)';
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        if (dragValid && dragTensionRatio > 0.2) {
          for (const m of magnets) {
            const dist = Math.hypot(m.x - dragX, m.y - dragY);
            if (dist < 110 && dist > 1) {
              ctx.beginPath();
              ctx.moveTo(dragX, dropScreenY);
              ctx.lineTo(m.x, m.y * TABLE_Y_SCALE);
              ctx.strokeStyle = `rgba(244, 196, 84, ${Math.min(0.65, dragTensionRatio * 0.55)})`;
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 4]);
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }
        }

        drawHematiteMagnet(ctx, {
          x: dragX,
          y: dropScreenY,
          radius,
          shape: getShapeForMagnet(world.nextMagnetId),
          stoneIndex: world.nextMagnetId,
          zHeight: pointerWorldRef.current.zLift,
          playerColor: activePlayerColor,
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
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const toWorldCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const size = Math.min(rect.width, rect.height);
    const extent = computeWorldExtent(rect, propsRef.current.world);
    const scale = size / (extent * 2);
    const isTouch = e.pointerType === 'touch' && !propsRef.current.drawRopeMode;
    const x = (e.clientX - rect.left - rect.width / 2) / scale;
    const rawY = (e.clientY - rect.top - rect.height / 2) / scale / TABLE_Y_SCALE;
    const y = isTouch ? rawY - TOUCH_THUMB_OFFSET_WORLD : rawY;
    return { x, y };
  };

  const cancelPointerAim = () => {
    pointerWorldRef.current.active = false;
    pointerWorldRef.current.zLift = 0;
    tensionHapticFiredRef.current = false;
    propsRef.current.onDragPreview?.(0, 0, false);
  };

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && pointerWorldRef.current.active) {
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
    const { canInteract, interpolator, juiceAnimator, onDragPreview, drawRopeMode } = propsRef.current;
    if (drawRopeMode) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = toWorldCoords(e);
      drawPathRef.current = [{ x: pt.x, y: pt.y }];
      isDrawingRopeRef.current = true;
      return;
    }
    if (!canInteract || interpolator.isActive || juiceAnimator.isCollecting) return;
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
    const { canInteract, interpolator, juiceAnimator, validateCandidate, onPlaceMagnet } =
      propsRef.current;
    if (canInteract && !interpolator.isActive && !juiceAnimator.isCollecting && !pendingDropRef.current) {
      const xFp = toFp(pt.x);
      const yFp = toFp(pt.y);
      if (validateCandidate(xFp, yFp).valid) {
        pendingDropRef.current = { x: pt.x, y: pt.y, expiresAt: performance.now() + 2500 };
        onPlaceMagnet(xFp, yFp);
      }
    }
  };

  return (
    <canvas
      ref={canvasRef}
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
  );
};
