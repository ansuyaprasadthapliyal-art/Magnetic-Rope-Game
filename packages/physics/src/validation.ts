import { FP_ONE, fpClamp, fpDiv, fpMul } from './math/fixedPoint.js';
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
