import { MAGNET_SKINS, type MagnetSkinId } from '../engine/magnetSkins';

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
  const sprite = getSkinSprite(activeSkinId);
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

export const RESERVE_ANCHORS = [
  { x: -248, y: -232 },
  { x: 248, y: 224 },
  { x: 248, y: -232 },
  { x: -248, y: 224 },
  { x: -108, y: -246 },
  { x: 108, y: 246 },
];

export function getReserveAnchorForPlayer(
  playerIndex: number,
  yScale: number
): { x: number; y: number } {
  const a = RESERVE_ANCHORS[playerIndex % RESERVE_ANCHORS.length];
  return { x: a.x, y: a.y * yScale };
}

/**
 * Renders neat physical stacked reserve magnet towers outside the rope
 * with Mockup-2 warm wood plaques ("YOUR RESERVE: 6 LEFT").
 */
export function drawReserveStacks(
  ctx: CanvasRenderingContext2D,
  players: Array<{ id: string; name: string; color: string; remainingMagnets: number }>,
  activePlayerIndex: number,
  yScale: number
): void {
  players.forEach((p, idx) => {
    const anchor = getReserveAnchorForPlayer(idx, yScale);
    const isActive = idx === activePlayerIndex;

    const visibleCount = Math.min(p.remainingMagnets, 12);
    for (let s = 0; s < visibleCount; s++) {
      const col = Math.floor(s / 6);
      const row = s % 6;
      const sx = anchor.x + col * 22 - (visibleCount > 6 ? 11 : 0);
      drawHematiteMagnet(ctx, {
        x: sx,
        y: anchor.y,
        radius: 9.5,
        shape: SHAPES[(idx + row) % SHAPES.length],
        zHeight: row * 3.4,
        playerColor: p.color,
      });
    }

    // Warm translucent wood plaque beside/below reserve stack (Mockup 2)
    ctx.save();
    const plaqueW = 104;
    const plaqueH = 30;
    const plaqueY = anchor.y + 18;
    ctx.fillStyle = isActive ? 'rgba(66, 44, 24, 0.88)' : 'rgba(38, 25, 14, 0.78)';
    ctx.strokeStyle = isActive ? '#ecc283' : 'rgba(216, 174, 114, 0.35)';
    ctx.lineWidth = isActive ? 1.6 : 1;
    ctx.beginPath();
    ctx.roundRect(anchor.x - plaqueW / 2, plaqueY, plaqueW, plaqueH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#d9c2a3';
    ctx.font = '700 8.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = idx === 0 && players.length === 2 ? 'YOUR RESERVE:' : `${p.name.toUpperCase().slice(0, 10)}:`;
    ctx.fillText(label, anchor.x, plaqueY + 10);

    ctx.fillStyle = '#fff5e4';
    ctx.font = '800 10.5px Inter, sans-serif';
    ctx.fillText(`${p.remainingMagnets} LEFT`, anchor.x, plaqueY + 22);
    ctx.restore();
  });
}
