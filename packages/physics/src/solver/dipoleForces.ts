import { FP_ONE, fpDiv, fpMax, fpMul, fpSqrt, toFp } from '../math/fixedPoint.js';
import { vec2DistSq, type Vec2Fp } from '../math/vec2Fp.js';
import type { MagnetEntity, SurfaceProfile, WorldConfig, WorldState } from '../types.js';

const SOFTENING_FP = toFp(140);
const MAX_ACCEL_FP = toFp(4600);
const CLUSTER_PULL_ATTENUATION_FP = toFp(0.72);
const KINETIC_FRICTION_RATIO_FP = toFp(0.62);

/**
 * Accumulates pairwise deterministic magnetic dipole forces between magnets i and j
 * using edge-to-edge distance `d_edge = max(1, dist - rA - rB)` and 3-zone cutoff/taper.
 * Expects world.magnets to be sorted by ascending id.
 */
export function accumulateDipoleForce(
  a: MagnetEntity,
  b: MagnetEntity,
  config: WorldConfig
): void {
  const dx = b.pos.x - a.pos.x;
  const dy = b.pos.y - a.pos.y;
  const distSq = fpMul(dx, dx) + fpMul(dy, dy);
  if (distSq === 0) return;

  const dist = fpSqrt(distSq);
  const dEdge = fpMax(FP_ONE, dist - a.radiusFp - b.radiusFp);
  const cutoffFp = config.maxInfluenceRadiusFp;

  // Zone 1: Zero Interaction (d_edge >= R_cutoff)
  if (dEdge >= cutoffFp) {
    return;
  }

  // Smooth cubic taper approaching R_cutoff so forces never pop in abruptly
  const ratio = fpDiv(dEdge, cutoffFp);
  const taper = fpMax(0, FP_ONE - fpMul(fpMul(ratio, ratio), ratio));

  // Steep 1/d_edge^3 dipole falloff
  const dEdgeSq = fpMul(dEdge, dEdge);
  const dEdgeCube = fpMul(dEdgeSq, dEdge) + SOFTENING_FP;
  const strength = fpMul(a.dipoleStrengthFp, b.dipoleStrengthFp);
  const polarityFactor = a.polarity * b.polarity; // +1 = attract, -1 = repel

  let rawMag = fpMul(fpDiv(fpMul(config.magneticConstantFp, strength), dEdgeCube), taper);
  // Attenuate external pull from already-snapped clumps so 2-stone snaps don't vacuum distant stones
  if ((a.clusterId !== -1 || b.clusterId !== -1) && a.clusterId !== b.clusterId) {
    rawMag = fpMul(rawMag, CLUSTER_PULL_ATTENUATION_FP);
  }
  const forceMag = rawMag * polarityFactor;

  // Unit vector from a -> b
  const nx = fpDiv(dx, dist);
  const ny = fpDiv(dy, dist);

  const fx = fpMul(nx, forceMag);
  const fy = fpMul(ny, forceMag);

  a.force.x += fx;
  a.force.y += fy;
  b.force.x -= fx;
  b.force.y -= fy;
}

/**
 * Integrates magnet velocity and position using semi-implicit Euler with
 * 3-zone Static Friction Equilibrium (Zone 2) -> Kinetic Friction Slide (Zone 3).
 */
export function integrateMagnet(
  m: MagnetEntity,
  surface: SurfaceProfile,
  dtFp: number
): void {
  const vSq = fpMul(m.vel.x, m.vel.x) + fpMul(m.vel.y, m.vel.y);
  const fSq = fpMul(m.force.x, m.force.x) + fpMul(m.force.y, m.force.y);
  const vThreshSq = fpMul(surface.stopVelocityThresholdFp, surface.stopVelocityThresholdFp);
  const fThreshSq = fpMul(surface.staticFrictionThresholdFp, surface.staticFrictionThresholdFp);

  // Zone 2: Static Friction Equilibrium — stone stays anchored if net force <= static friction
  if (vSq < vThreshSq && fSq <= fThreshSq) {
    m.vel.x = 0;
    m.vel.y = 0;
    return;
  }

  // Zone 3: Kinetic Friction (mu_k = 0.65 * mu_s) opposing motion once static friction breaks
  let netFx = m.force.x;
  let netFy = m.force.y;
  if (vSq > 0) {
    const vLen = fpSqrt(vSq);
    const kineticMag = fpMul(surface.staticFrictionThresholdFp, KINETIC_FRICTION_RATIO_FP);
    netFx -= fpMul(fpDiv(m.vel.x, vLen), kineticMag);
    netFy -= fpMul(fpDiv(m.vel.y, vLen), kineticMag);
  }

  // Acceleration = netForce / mass
  let ax = fpDiv(netFx, m.massFp);
  let ay = fpDiv(netFy, m.massFp);

  // Clamp extreme acceleration for numerical stability
  const aLenSq = fpMul(ax, ax) + fpMul(ay, ay);
  const maxASq = fpMul(MAX_ACCEL_FP, MAX_ACCEL_FP);
  if (aLenSq > maxASq) {
    const aLen = fpSqrt(aLenSq);
    ax = fpMul(fpDiv(ax, aLen), MAX_ACCEL_FP);
    ay = fpMul(fpDiv(ay, aLen), MAX_ACCEL_FP);
  }

  // Update velocity
  m.vel.x += fpMul(ax, dtFp);
  m.vel.y += fpMul(ay, dtFp);

  // Apply viscous damping: v *= (1 - damping * dt), with extra drag on snapped clumps
  const effectiveDamping =
    m.clusterId !== -1 ? fpMul(surface.viscousDampingFp, toFp(1.8)) : surface.viscousDampingFp;
  const dampFactor = fpMax(0, FP_ONE - fpMul(effectiveDamping, dtFp));
  m.vel.x = fpMul(m.vel.x, dampFactor);
  m.vel.y = fpMul(m.vel.y, dampFactor);

  // Update position
  m.pos.x += fpMul(m.vel.x, dtFp);
  m.pos.y += fpMul(m.vel.y, dtFp);
}

/**
 * Read-only magnetic tension field evaluator for client drag-and-aim UI previews.
 * Returns normalized tension [0, 1+] in Q16.16 at candidate point (xFp, yFp).
 */
export function evaluateMagneticTensionAt(
  world: WorldState,
  point: Vec2Fp
): { netForceMagFp: number; nearestDistFp: number; maxPairForceFp: number } {
  let fx = 0;
  let fy = 0;
  let maxPairForceFp = 0;
  let nearestDistSq = Number.MAX_SAFE_INTEGER;
  const candidateRadiusFp = toFp(14);
  const cutoffFp = world.config.maxInfluenceRadiusFp;

  for (const m of world.magnets) {
    const distSq = vec2DistSq(point, m.pos);
    if (distSq < nearestDistSq) {
      nearestDistSq = distSq;
    }
    if (distSq === 0) continue;

    const dist = fpSqrt(distSq);
    const dEdge = fpMax(FP_ONE, dist - candidateRadiusFp - m.radiusFp);
    if (dEdge >= cutoffFp) continue;

    const ratio = fpDiv(dEdge, cutoffFp);
    const taper = fpMax(0, FP_ONE - fpMul(fpMul(ratio, ratio), ratio));
    const dEdgeCube = fpMul(fpMul(dEdge, dEdge), dEdge) + SOFTENING_FP;
    const rawMag = fpMul(fpDiv(fpMul(world.config.magneticConstantFp, m.dipoleStrengthFp), dEdgeCube), taper) * m.polarity;
    const absRawMag = Math.abs(rawMag);
    if (absRawMag > maxPairForceFp) {
      maxPairForceFp = absRawMag;
    }
    const dx = m.pos.x - point.x;
    const dy = m.pos.y - point.y;

    fx += fpMul(fpDiv(dx, dist), rawMag);
    fy += fpMul(fpDiv(dy, dist), rawMag);
  }

  const netForceMagFp = fpSqrt(fpMul(fx, fx) + fpMul(fy, fy));
  const nearestDistFp = nearestDistSq === Number.MAX_SAFE_INTEGER ? world.config.maxInfluenceRadiusFp : fpSqrt(nearestDistSq);
  return { netForceMagFp, nearestDistFp, maxPairForceFp };
}
