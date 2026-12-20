import type { WorldState } from '@mrg/physics';

export interface Vec2 {
  x: number;
  y: number;
}

export interface ArenaLayout {
  /** Uniform world -> CSS px scale (X axis). Y is additionally foreshortened by `yScale`. */
  scale: number;
  /** Center of the rope bounds in world units. */
  worldCenter: Vec2;
  /** Center of the playable area in CSS px. */
  screenCenter: Vec2;
  halfExtentX: number;
  halfExtentY: number;
  yScale: number;
  /** Safe play rectangle in CSS px (between the HUD insets and side padding). */
  playArea: { x: number; y: number; width: number; height: number };
  /** Reserve-stack anchors in CSS px (screen space, for the HUD-like reserve drawing). */
  reserveAnchorsScreen: Vec2[];
  /** The same reserve anchors converted to world units (for snap fly-back targets). */
  reserveAnchorsWorld: Vec2[];
  screenToWorld(point: Vec2): Vec2;
  worldToScreen(point: Vec2): Vec2;
}

export interface ArenaDebugInfo {
  width: number;
  height: number;
  scale: number;
  playArea: { x: number; y: number; width: number; height: number };
  rope: { left: number; top: number; right: number; bottom: number };
  coverageX: number;
  coverageY: number;
  coverage: number;
  limitingAxis: 'x' | 'y';
  reserveAnchors: Vec2[];
}

export interface ArenaLayoutOptions {
  width: number;
  height: number;
  world: WorldState;
  playerCount: number;
  yScale: number;
  hudTopPx?: number;
  hudBottomPx?: number;
  sidePadPx?: number;
}

const FP_ONE = 65536;
/** Rope half-thickness (6) + magnet radius (14) + a few units of breathing room. */
const ROPE_CLEARANCE_WORLD = 24;
const MIN_HALF_EXTENT = 140;

/** Space kept free for the floating match HUD at the top of the screen. */
export const ARENA_HUD_TOP_PX = 96;
/** Space kept free for the bottom rule / latency pill. */
export const ARENA_HUD_BOTTOM_PX = 32;
export const ARENA_SIDE_PAD_PX = 10;

/**
 * Single source of truth for the arena viewport. Both the canvas renderer and
 * the pointer hit-testing use this, so what you see is exactly what you touch.
 *
 * The rope bounds come from the rope's rest shape (not the live, flexing
 * nodes), which keeps the view stable during a snap so the board never zooms
 * mid-drop. Reserve stacks are placed in screen-space corners, so they never
 * constrain how large the rope can get and never overlap the rope ellipse.
 */
export function computeArenaLayout(opts: ArenaLayoutOptions): ArenaLayout {
  const { width, height, world, playerCount, yScale } = opts;
  const hudTop = opts.hudTopPx ?? (height < 520 ? 76 : ARENA_HUD_TOP_PX);
  const hudBottom = opts.hudBottomPx ?? (height < 520 ? 26 : ARENA_HUD_BOTTOM_PX);
  const sidePad = opts.sidePadPx ?? ARENA_SIDE_PAD_PX;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const node of world.rope.nodes) {
    const p = node.restPos ?? node.pos;
    const x = p.x / FP_ONE;
    const y = p.y / FP_ONE;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    minX = -150;
    maxX = 150;
    minY = -150;
    maxY = 150;
  }

  const worldCenter: Vec2 = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const halfExtentX = Math.max(MIN_HALF_EXTENT, (maxX - minX) / 2 + ROPE_CLEARANCE_WORLD);
  const halfExtentY = Math.max(MIN_HALF_EXTENT, (maxY - minY) / 2 + ROPE_CLEARANCE_WORLD);

  const availableW = Math.max(40, width - sidePad * 2);
  const availableH = Math.max(40, height - hudTop - hudBottom);
  const scale = Math.max(
    0.05,
    Math.min(availableW / (halfExtentX * 2), availableH / (halfExtentY * 2 * yScale))
  );
  const screenCenter: Vec2 = { x: width / 2, y: hudTop + availableH / 2 };

  const screenToWorld = (point: Vec2): Vec2 => ({
    x: worldCenter.x + (point.x - screenCenter.x) / scale,
    y: worldCenter.y + (point.y - screenCenter.y) / (scale * yScale),
  });
  const worldToScreen = (point: Vec2): Vec2 => ({
    x: screenCenter.x + (point.x - worldCenter.x) * scale,
    y: screenCenter.y + (point.y - worldCenter.y) * scale * yScale,
  });

  // Reserve stacks live in the free corners of the play area. The rope is an
  // ellipse inscribed in that area, so the corners are always outside it.
  const compact = playerCount > 2;
  const plaqueW = compact ? 84 : 104;
  const plaqueH = compact ? 22 : 30;
  const stackH = compact ? 30 : 40;
  const margin = 6;
  const leftX = sidePad + plaqueW / 2 + margin;
  const rightX = width - sidePad - plaqueW / 2 - margin;
  const bottomY = height - hudBottom - margin - plaqueH - 10;
  const upperY = bottomY - stackH - 14;
  const topY = hudTop + 26;
  const slots: Vec2[] = [
    { x: leftX, y: bottomY },
    { x: rightX, y: bottomY },
    { x: leftX, y: upperY },
    { x: rightX, y: upperY },
    { x: leftX, y: topY },
    { x: rightX, y: topY },
  ];
  const reserveAnchorsScreen = slots.slice(0, Math.max(2, Math.min(playerCount || 2, 6)));
  const reserveAnchorsWorld = reserveAnchorsScreen.map(screenToWorld);

  return {
    scale,
    worldCenter,
    screenCenter,
    halfExtentX,
    halfExtentY,
    yScale,
    playArea: { x: sidePad, y: hudTop, width: availableW, height: availableH },
    reserveAnchorsScreen,
    reserveAnchorsWorld,
    screenToWorld,
    worldToScreen,
  };
}

let arenaDebugCache: boolean | null = null;

/** Opt-in diagnostics via `?arenaDebug=1`; always false in normal play. */
export function isArenaDebugEnabled(): boolean {
  if (arenaDebugCache !== null) return arenaDebugCache;
  try {
    arenaDebugCache =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('arenaDebug') === '1';
  } catch {
    arenaDebugCache = false;
  }
  return arenaDebugCache;
}

/** Plain snapshot used by the debug overlay and by layout tests. */
export function describeArenaLayout(
  layout: ArenaLayout,
  width: number,
  height: number
): ArenaDebugInfo {
  const ropeW = layout.halfExtentX * 2 * layout.scale;
  const ropeH = layout.halfExtentY * 2 * layout.scale * layout.yScale;
  const coverageX = ropeW / layout.playArea.width;
  const coverageY = ropeH / layout.playArea.height;
  return {
    width,
    height,
    scale: layout.scale,
    playArea: layout.playArea,
    rope: {
      left: layout.screenCenter.x - ropeW / 2,
      top: layout.screenCenter.y - ropeH / 2,
      right: layout.screenCenter.x + ropeW / 2,
      bottom: layout.screenCenter.y + ropeH / 2,
    },
    coverageX,
    coverageY,
    coverage: Math.min(coverageX, coverageY),
    limitingAxis: coverageX >= coverageY ? 'x' : 'y',
    reserveAnchors: layout.reserveAnchorsScreen,
  };
}
