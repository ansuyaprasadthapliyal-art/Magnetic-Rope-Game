import { FP_ONE, fpClamp, fpDiv, fpMul, toFp } from './math/fixedPoint.js';
import { DeterministicRng } from './math/prng.js';
import type { Vec2Fp } from './math/vec2Fp.js';
import { MAGNET_PROFILES } from './presets.js';
import type { MagnetVariantId, RopeState, WorldState } from './types.js';

export type PlacementValidationError =
  | 'INVALID_COORDINATES'
  | 'OUT_OF_ROPE_BOUNDS'
  | 'TOO_CLOSE_TO_ROPE'
  | 'OVERLAPS_EXISTING_MAGNET';

export interface ValidationResult {
  valid: boolean;
  reason?: PlacementValidationError;
}

/**
 * Deterministic ray-casting point-in-polygon check against the cyclic rope nodes.
 */
export function isPointInsideRope(point: Vec2Fp, rope: RopeState): boolean {
  const nodes = rope.nodes;
  const n = nodes.length;
  let inside = false;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = nodes[i].pos.x;
    const yi = nodes[i].pos.y;
    const xj = nodes[j].pos.x;
    const yj = nodes[j].pos.y;

    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < fpDiv(fpMul(xj - xi, point.y - yi), yj - yi) + xi;

    if (intersect) {
      inside = !inside;
    }
  }

  return inside;
}

/**
 * Validates that a candidate placement is:
 * 1. Finite integer coordinates
 * 2. Inside the deformed rope polygon
 * 3. Clear of the rope wall (dist >= magnetRadius + ropeRadius)
 * 4. Not overlapping any existing magnet on the board
 */
export function validatePlacement(
  world: WorldState,
  point: Vec2Fp,
  variantId: MagnetVariantId = 'STANDARD'
): ValidationResult {
  if (!Number.isSafeInteger(point.x) || !Number.isSafeInteger(point.y)) {
    return { valid: false, reason: 'INVALID_COORDINATES' };
  }

  if (!isPointInsideRope(point, world.rope)) {
    return { valid: false, reason: 'OUT_OF_ROPE_BOUNDS' };
  }

  const profile = MAGNET_PROFILES[variantId];
  const minRopeDist = profile.radiusFp + world.rope.ropeRadiusFp;
  const minRopeDistSq = fpMul(minRopeDist, minRopeDist);

  const nodes = world.rope.nodes;
  const count = nodes.length;
  for (let i = 0; i < count; i++) {
    const a = nodes[i].pos;
    const b = nodes[(i + 1) % count].pos;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abLenSq = fpMul(abx, abx) + fpMul(aby, aby);
    if (abLenSq === 0) continue;

    const apx = point.x - a.x;
    const apy = point.y - a.y;
    const t = fpClamp(fpDiv(fpMul(apx, abx) + fpMul(apy, aby), abLenSq), 0, FP_ONE);

    const cx = point.x - (a.x + fpMul(abx, t));
    const cy = point.y - (a.y + fpMul(aby, t));
    const distSq = fpMul(cx, cx) + fpMul(cy, cy);

    if (distSq < minRopeDistSq) {
      return { valid: false, reason: 'TOO_CLOSE_TO_ROPE' };
    }
  }

  for (const m of world.magnets) {
    const minMagDist = profile.radiusFp + m.radiusFp;
    const minMagDistSq = fpMul(minMagDist, minMagDist);
    const dx = point.x - m.pos.x;
    const dy = point.y - m.pos.y;
    const distSq = fpMul(dx, dx) + fpMul(dy, dy);
    if (distSq < minMagDistSq) {
      return { valid: false, reason: 'OVERLAPS_EXISTING_MAGNET' };
    }
  }

  return { valid: true };
}

// 16 unit-circle directions scaled to Q16.16 FP_ONE (65536) for 100% deterministic ring scanning.
const AUTO_DROP_DIRS_FP: ReadonlyArray<readonly [number, number]> = [
  [65536, 0],
  [60547, 25080],
  [46341, 46341],
  [25080, 60547],
  [0, 65536],
  [-25080, 60547],
  [-46341, 46341],
  [-60547, 25080],
  [-65536, 0],
  [-60547, -25080],
  [-46341, -46341],
  [-25080, -60547],
  [0, -65536],
  [25080, -60547],
  [46341, -46341],
  [60547, -25080],
];

/**
 * Deterministically selects a valid placement inside the rope for turn-timeout auto-drop.
 * Scans concentric rings around the rope centroid with a seeded angular offset, then falls
 * back to seeded bounding-box sampling if the interior is crowded.
 */
export function pickAutoDropPoint(
  world: WorldState,
  seed: number,
  variantId: MagnetVariantId = 'STANDARD'
): Vec2Fp | null {
  const nodes = world.rope.nodes;
  if (nodes.length === 0) return null;

  let sumX = 0;
  let sumY = 0;
  let minX = nodes[0].pos.x;
  let maxX = nodes[0].pos.x;
  let minY = nodes[0].pos.y;
  let maxY = nodes[0].pos.y;

  for (const node of nodes) {
    sumX += node.pos.x;
    sumY += node.pos.y;
    if (node.pos.x < minX) minX = node.pos.x;
    if (node.pos.x > maxX) maxX = node.pos.x;
    if (node.pos.y < minY) minY = node.pos.y;
    if (node.pos.y > maxY) maxY = node.pos.y;
  }

  const cx = Math.trunc(sumX / nodes.length);
  const cy = Math.trunc(sumY / nodes.length);
  const rng = new DeterministicRng(seed);
  const startDir = rng.nextInt(0, AUTO_DROP_DIRS_FP.length - 1);

  if (validatePlacement(world, { x: cx, y: cy }, variantId).valid) {
    return { x: cx, y: cy };
  }

  const ringRadii = [22, 44, 66, 88, 110, 132, 154, 176, 198];
  for (const radius of ringRadii) {
    const rFp = toFp(radius);
    const dirOffset = (startDir + rng.nextInt(0, 3)) % AUTO_DROP_DIRS_FP.length;
    for (let i = 0; i < AUTO_DROP_DIRS_FP.length; i++) {
      const [dxFp, dyFp] = AUTO_DROP_DIRS_FP[(dirOffset + i) % AUTO_DROP_DIRS_FP.length];
      const candidate: Vec2Fp = {
        x: cx + fpMul(rFp, dxFp),
        y: cy + fpMul(rFp, dyFp),
      };
      if (validatePlacement(world, candidate, variantId).valid) {
        return candidate;
      }
    }
  }

  // Fallback: seeded random samples inside the rope bounding box
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  for (let attempt = 0; attempt < 48; attempt++) {
    const candidate: Vec2Fp = {
      x: minX + (rng.nextUint32() % spanX),
      y: minY + (rng.nextUint32() % spanY),
    };
    if (validatePlacement(world, candidate, variantId).valid) {
      return candidate;
    }
  }

  return null;
}
