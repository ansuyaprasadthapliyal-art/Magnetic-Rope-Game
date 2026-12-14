import { FP_HALF, FP_ONE, fpClamp, fpDiv, fpMul, fpSqrt, toFp } from '../math/fixedPoint.js';
import type { MagnetEntity, RopeState } from '../types.js';

const ROPE_DAMPING_FP = toFp(0.92);
const ROPE_REST_VEL_SQ_FP = 9; // (~0.045 px/tick)^2

/**
 * Advances cyclic Verlet rope nodes and gently pulls toward rest shape.
 */
export function stepRopeVerlet(rope: RopeState): void {
  const stiff = rope.shapeStiffnessFp;
  for (const node of rope.nodes) {
    const vx = fpMul(node.pos.x - node.prevPos.x, ROPE_DAMPING_FP);
    const vy = fpMul(node.pos.y - node.prevPos.y, ROPE_DAMPING_FP);

    node.prevPos.x = node.pos.x;
    node.prevPos.y = node.pos.y;

    node.pos.x += vx;
    node.pos.y += vy;

    // Soft restoring spring toward restPos so the rope holds its arena shape
    node.pos.x += fpMul(node.restPos.x - node.pos.x, stiff);
    node.pos.y += fpMul(node.restPos.y - node.pos.y, stiff);
  }
}

/**
 * Relaxes adjacent cyclic rope segment distance constraints.
 */
export function solveRopeDistanceConstraints(rope: RopeState): void {
  const nodes = rope.nodes;
  const count = nodes.length;
  const restLen = rope.restSegmentLengthFp;

  for (let i = 0; i < count; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % count];

    const dx = b.pos.x - a.pos.x;
    const dy = b.pos.y - a.pos.y;
    const distSq = fpMul(dx, dx) + fpMul(dy, dy);
    if (distSq === 0) continue;

    const dist = fpSqrt(distSq);
    const diff = fpDiv(dist - restLen, dist);
    const corrX = fpMul(fpMul(dx, diff), FP_HALF);
    const corrY = fpMul(fpMul(dy, diff), FP_HALF);

    a.pos.x += corrX;
    a.pos.y += corrY;
    b.pos.x -= corrX;
    b.pos.y -= corrY;
  }
}

/**
 * Resolves collisions between magnets and rope segments, transferring
 * realistic outward bulge momentum to the rope nodes.
 */
export function solveMagnetRopeCollisions(
  magnets: MagnetEntity[],
  rope: RopeState
): void {
  const nodes = rope.nodes;
  const count = nodes.length;

  for (const m of magnets) {
    const minDist = m.radiusFp + rope.ropeRadiusFp;
    const minDistSq = fpMul(minDist, minDist);

    for (let i = 0; i < count; i++) {
      const a = nodes[i];
      const b = nodes[(i + 1) % count];

      const abx = b.pos.x - a.pos.x;
      const aby = b.pos.y - a.pos.y;
      const abLenSq = fpMul(abx, abx) + fpMul(aby, aby);
      if (abLenSq === 0) continue;

      const apx = m.pos.x - a.pos.x;
      const apy = m.pos.y - a.pos.y;
      const t = fpClamp(fpDiv(fpMul(apx, abx) + fpMul(apy, aby), abLenSq), 0, FP_ONE);

      const closestX = a.pos.x + fpMul(abx, t);
      const closestY = a.pos.y + fpMul(aby, t);

      const cx = m.pos.x - closestX;
      const cy = m.pos.y - closestY;
      const distSq = fpMul(cx, cx) + fpMul(cy, cy);

      if (distSq < minDistSq && distSq > 0) {
        const dist = fpSqrt(distSq);
        const penetration = minDist - dist;
        const nx = fpDiv(cx, dist);
        const ny = fpDiv(cy, dist);

        // Push magnet away from rope (70%) and bulge rope outward (30%)
        const magPush = fpMul(penetration, toFp(0.7));
        const ropePush = penetration - magPush;

        m.pos.x += fpMul(nx, magPush);
        m.pos.y += fpMul(ny, magPush);

        // Dampen outward velocity on impact
        const vDotN = fpMul(m.vel.x, nx) + fpMul(m.vel.y, ny);
        if (vDotN < 0) {
          m.vel.x -= fpMul(nx, fpMul(vDotN, toFp(1.25)));
          m.vel.y -= fpMul(ny, fpMul(vDotN, toFp(1.25)));
        }

        const wA = FP_ONE - t;
        const wB = t;
        a.pos.x -= fpMul(nx, fpMul(ropePush, wA));
        a.pos.y -= fpMul(ny, fpMul(ropePush, wA));
        b.pos.x -= fpMul(nx, fpMul(ropePush, wB));
        b.pos.y -= fpMul(ny, fpMul(ropePush, wB));
      }
    }
  }
}

export function isRopeQuiet(rope: RopeState): boolean {
  for (const node of rope.nodes) {
    const dx = node.pos.x - node.prevPos.x;
    const dy = node.pos.y - node.prevPos.y;
    if (fpMul(dx, dx) + fpMul(dy, dy) > ROPE_REST_VEL_SQ_FP) {
      return false;
    }
  }
  return true;
}
