import { MAGNET_SKINS, type MagnetSkinId } from '../engine/magnetSkins';
import type { MagnetVariantId } from '@mrg/physics';

export type HematiteShape = 'TRIANGLE' | 'STAR' | 'HEART' | 'PEBBLE';

const spriteCache = new Map<MagnetSkinId, HTMLImageElement>();
let activeSkinId: MagnetSkinId = 'hematite';

function getSkinSprite(skinId: MagnetSkinId): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = spriteCache.get(skinId);
  if (!img) {
    const def = MAGNET_SKINS.find((s) => s.id === skinId) ?? MAGNET_SKINS[0];
    img = new Image();
    img.decoding = 'async';
    img.src = def.spriteUrl;
    spriteCache.set(skinId, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function setActiveMagnetSkin(skinId: MagnetSkinId): void {
  activeSkinId = skinId;
  getSkinSprite(skinId);
}

export function getActiveMagnetSkin(): MagnetSkinId {
  return activeSkinId;
}

const SHAPES: HematiteShape[] = ['TRIANGLE', 'STAR', 'HEART', 'PEBBLE'];

const VARIANT_RING_COLORS: Partial<Record<MagnetVariantId, string>> = {
  HEAVY_PULL: '#fb923c',
  REPULSOR: '#38bdf8',
  MINI_LOW_PULL: '#a3e635',
};

export function getShapeForMagnet(id: number): HematiteShape {
  return SHAPES[Math.abs(id) % SHAPES.length];
}

function traceShapePath(
  ctx: CanvasRenderingContext2D,
  shape: HematiteShape,
  r: number
): void {
  ctx.beginPath();
  if (shape === 'PEBBLE') {
    ctx.ellipse(0, 0, r * 1.08, r * 0.84, 0, 0, Math.PI * 2);
  } else if (shape === 'TRIANGLE') {
    const pts = 3;
    for (let i = 0; i < pts; i++) {
      const a = (i * Math.PI * 2) / pts - Math.PI / 2;
      const nextA = ((i + 1) * Math.PI * 2) / pts - Math.PI / 2;
      const x1 = Math.cos(a) * r * 1.12;
      const y1 = Math.sin(a) * r * 1.12;
      const x2 = Math.cos(nextA) * r * 1.12;
      const y2 = Math.sin(nextA) * r * 1.12;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      if (i === 0) ctx.moveTo(mx, my);
      ctx.quadraticCurveTo(x2, y2, (x2 + Math.cos(((i + 2) * Math.PI * 2) / pts - Math.PI / 2) * r * 1.12) / 2, (y2 + Math.sin(((i + 2) * Math.PI * 2) / pts - Math.PI / 2) * r * 1.12) / 2);
    }
    ctx.closePath();
  } else if (shape === 'STAR') {
    const spikes = 5;
    const outerR = r * 1.15;
    const innerR = r * 0.62;
    for (let i = 0; i < spikes * 2; i++) {
      const rad = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else {
    // Sculpted Heart
    const s = r * 0.95;
    ctx.moveTo(0, s * 0.95);
    ctx.bezierCurveTo(-s * 1.25, s * 0.15, -s * 1.05, -s * 0.95, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 1.05, -s * 0.95, s * 1.25, s * 0.15, 0, s * 0.95);
    ctx.closePath();
  }
}

export interface DrawMagnetOptions {
  x: number;
  y: number;
  radius: number;
  shape: HematiteShape;
  stoneIndex?: number;
  zHeight?: number;
  rotation?: number;
  playerColor: string;
  /** Overrides the globally equipped skin for this stone. */
  skinId?: MagnetSkinId;
  /** Special magnet type, drawn with a distinct dashed ring. */
  variantId?: MagnetVariantId;
  isClustered?: boolean;
  alpha?: number;
}

/**
 * Renders a 2.5D sculpted glossy black hematite magnet with height-aware drop shadow,
 * extruded bevel thickness, specular highlight, and subtle player identity glint.
 */
export function drawHematiteMagnet(
  ctx: CanvasRenderingContext2D,
  opts: DrawMagnetOptions
): void {
  const {
    x,
    y,
    radius,
    shape,
    zHeight = 0,
    rotation = 0,
    playerColor,
    skinId,
    variantId,
    isClustered = false,
    alpha = 1,
  } = opts;

  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. Dynamic Z-Height Soft Drop Shadow (upper-right sun -> lower-left shadow)
  const shOffX = -3.5 - zHeight * 0.52;
  const shOffY = 4.5 + zHeight * 0.68;
  const shAlpha = Math.max(0.14, 0.48 - zHeight * 0.009);
  const shScale = 1 + zHeight * 0.006;

  ctx.save();
  ctx.translate(x + shOffX, y + shOffY);
  ctx.rotate(rotation);
  ctx.scale(shScale, shScale * 0.88);
  traceShapePath(ctx, shape, radius);
  ctx.fillStyle = `rgba(12, 6, 2, ${shAlpha})`;
  ctx.fill();
  ctx.restore();

  // 2. Render Equipped Magnet Sprite (with procedural fallback while loading)
  const bodyY = y - zHeight;
  const sprite = getSkinSprite(skinId ?? activeSkinId);
  if (sprite) {
    ctx.save();
    ctx.translate(x, bodyY);
    ctx.rotate(rotation);

    // Subtle player-ownership / cluster-snap halo ring underneath the stone
    ctx.beginPath();
    ctx.ellipse(0, 1, radius * 1.12, radius * 0.94, 0, 0, Math.PI * 2);
    ctx.lineWidth = isClustered ? 2.6 : 1.8;
    ctx.strokeStyle = isClustered ? '#facc15' : playerColor;
    ctx.globalAlpha = alpha * (isClustered ? 0.95 : 0.72);
    ctx.stroke();

    ctx.globalAlpha = alpha;
    const size = radius * 2.38;
    ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
    if (variantId && variantId !== 'STANDARD') {
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.3, 0, Math.PI * 2);
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = VARIANT_RING_COLORS[variantId] ?? playerColor;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  // Fallback: Extruded 2.5D Side Bevel (thickness = 5px)
  ctx.save();
  ctx.translate(x, bodyY + 4.5);
  ctx.rotate(rotation);
  ctx.scale(1, 0.88);
  traceShapePath(ctx, shape, radius);
  ctx.fillStyle = '#07090c';
  ctx.fill();
  ctx.restore();

  // 3. Glossy Sculpted Hematite Top Face
  ctx.save();
  ctx.translate(x, bodyY);
  ctx.rotate(rotation);
  ctx.scale(1, 0.88);
  traceShapePath(ctx, shape, radius);

  const grad = ctx.createRadialGradient(
    radius * 0.35,
    -radius * 0.38,
    radius * 0.1,
    0,
    0,
    radius * 1.25
  );
  grad.addColorStop(0, '#5a6575');
  grad.addColorStop(0.32, '#232830');
  grad.addColorStop(0.78, '#101318');
  grad.addColorStop(1, '#07080a');
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp metallic rim
  ctx.lineWidth = isClustered ? 2.4 : 1.3;
  ctx.strokeStyle = isClustered ? '#facc15' : 'rgba(203, 213, 225, 0.32)';
  ctx.stroke();

  // Glossy upper-right specular crescent
  ctx.beginPath();
  ctx.ellipse(radius * 0.24, -radius * 0.28, radius * 0.34, radius * 0.15, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.38)';
  ctx.fill();

  // Subtle player color pin-dot in center
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = playerColor;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/** World-space reserve anchors from the latest arena layout (set every frame). */
let latestReserveAnchorsWorld: Array<{ x: number; y: number }> = [];

export function setReserveAnchorsWorld(anchors: Array<{ x: number; y: number }>): void {
  latestReserveAnchorsWorld = anchors;
}

/**
 * Target of the snap fly-back animation. The y value is returned pre-scaled
 * because `JuiceAnimator` draws inside the un-foreshortened world transform.
 */
export function getReserveAnchorForPlayer(
  playerIndex: number,
  yScale: number
): { x: number; y: number } {
  const anchor = latestReserveAnchorsWorld[playerIndex];
  if (!anchor) {
    // No arena rendered yet: fall back to a harmless point near the board.
    return { x: 0, y: 0 };
  }
  return { x: anchor.x, y: anchor.y * yScale };
}

const plaqueCache = new Map<string, HTMLCanvasElement>();

/** Pre-renders the static reserve plaque (rect + text) once per unique state. */
function getPlaqueSprite(
  compact: boolean,
  label: string,
  count: number,
  active: boolean
): HTMLCanvasElement {
  const key = `${compact ? 'c' : 'f'}|${label}|${count}|${active ? 1 : 0}`;
  const cached = plaqueCache.get(key);
  if (cached) return cached;

  const plaqueW = compact ? 84 : 104;
  const plaqueH = compact ? 22 : 30;
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(plaqueW * dpr);
  canvas.height = Math.ceil(plaqueH * dpr);
  const g = canvas.getContext('2d')!;
  g.scale(dpr, dpr);

  g.fillStyle = active ? 'rgba(66, 44, 24, 0.88)' : 'rgba(38, 25, 14, 0.78)';
  g.strokeStyle = active ? '#ecc283' : 'rgba(216, 174, 114, 0.35)';
  g.lineWidth = active ? 1.6 : 1;
  g.beginPath();
  g.roundRect(0.5, 0.5, plaqueW - 1, plaqueH - 1, 8);
  g.fill();
  g.stroke();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#d9c2a3';
  g.font = compact ? '700 7px Inter, sans-serif' : '700 8.5px Inter, sans-serif';
  g.fillText(label, plaqueW / 2, compact ? 7 : 10);
  g.fillStyle = '#fff5e4';
  g.font = compact ? '800 8.5px Inter, sans-serif' : '800 10.5px Inter, sans-serif';
  g.fillText(`${count} LEFT`, plaqueW / 2, compact ? 16 : 22);

  if (plaqueCache.size > 40) plaqueCache.clear();
  plaqueCache.set(key, canvas);
  return canvas;
}

/**
 * Renders reserve magnet towers in screen space (CSS px) at the corners of the
 * play area, with warm wood plaques ("YOUR RESERVE: 6 LEFT"). Fixed pixel sizes
 * keep them readable on every device instead of shrinking with the arena.
 */
export function drawReserveStacks(
  ctx: CanvasRenderingContext2D,
  players: Array<{
    id: string;
    name: string;
    color: string;
    remainingMagnets: number;
    skinId?: MagnetSkinId;
  }>,
  activePlayerIndex: number,
  anchorsScreen: Array<{ x: number; y: number }>
): void {
  const compact = players.length > 2;
  const stoneRadius = compact ? 6.5 : 9.5;
  // Show the whole reserve (up to the 18-magnet room cap) instead of silently
  // capping a 10-magnet reserve at 6 stones.
  const maxStones = compact ? 12 : 18;
  const rowCount = compact ? 4 : 6;
  const columnGap = compact ? 14 : 22;
  const plaqueW = compact ? 84 : 104;
  const plaqueH = compact ? 22 : 30;

  players.forEach((p, idx) => {
    const anchor = anchorsScreen[idx];
    if (!anchor) return;
    const isActive = idx === activePlayerIndex;

    const visibleCount = Math.min(p.remainingMagnets, maxStones);
    for (let s = 0; s < visibleCount; s++) {
      const col = Math.floor(s / rowCount);
      const row = s % rowCount;
      const sx = anchor.x + col * columnGap - (visibleCount > rowCount ? columnGap / 2 : 0);
      drawHematiteMagnet(ctx, {
        x: sx,
        y: anchor.y,
        radius: stoneRadius,
        shape: SHAPES[(idx + row) % SHAPES.length],
        zHeight: row * (compact ? 2.4 : 3.4),
        playerColor: p.color,
        skinId: p.skinId,
      });
    }

    const plaqueY = anchor.y + (compact ? 10 : 14);
    const label =
      idx === 0 && players.length === 2
        ? 'YOUR RESERVE:'
        : `${p.name.toUpperCase().slice(0, compact ? 8 : 10)}:`;
    const plaque = getPlaqueSprite(compact, label, p.remainingMagnets, isActive);
    ctx.drawImage(plaque, anchor.x - plaqueW / 2, plaqueY, plaqueW, plaqueH);
  });
}
