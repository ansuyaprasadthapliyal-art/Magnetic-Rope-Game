import { fpMul, toFp } from './math/fixedPoint.js';
import type { Vec2Fp } from './math/vec2Fp.js';
import { MAGNET_PROFILES } from './presets.js';
import { accumulateDipoleForce, integrateMagnet } from './solver/dipoleForces.js';
import { detectAndBindSnaps, extractSnappedClusters } from './solver/unionFindSnap.js';
import {
  isRopeQuiet,
  solveMagnetRopeCollisions,
  solveRopeDistanceConstraints,
  stepRopeVerlet,
} from './solver/verletRope.js';
import type {
  MagnetEntity,
  MagnetVariantId,
  PhysicsKeyframe,
  SimResult,
  WorldState,
} from './types.js';

export const FIXED_DT_FP = 1092; // ~1/60s in Q16.16 (round(65536 / 60))
export const MAX_SIM_TICKS = 240; // 4.0 seconds hard cap
export const REQUIRED_QUIET_TICKS = 10; // ~0.17s continuous stillness
const SETTLE_VEL_SQ_FP = toFp(0.05);
const ROPE_RELAX_ITERATIONS = 5;

function captureKeyframe(
  world: WorldState,
  tick: number,
  snapEvents?: number[][]
): PhysicsKeyframe {
  return {
    tick,
    magnets: world.magnets.map((m) => ({
      id: m.id,
      xFp: m.pos.x,
      yFp: m.pos.y,
      clusterId: m.clusterId,
    })),
    rope: world.rope.nodes.map((n) => ({
      xFp: n.pos.x,
      yFp: n.pos.y,
    })),
    ...(snapEvents && snapEvents.length > 0 ? { snapEvents } : {}),
  };
}

export interface SimOptions {
  recordKeyframes?: boolean;
  maxTicks?: number;
  /** Exit as soon as a snap is detected (bot lookahead only needs the verdict). */
  stopOnSnap?: boolean;
}

/**
 * Spawns a new magnet into the WorldState (keeping canonical ascending ID order)
 * and runs the deterministic physics simulation until equilibrium or MAX_SIM_TICKS.
 *
 * Note: Mutates `world` in place and removes snapped clusters from `world.magnets`
 * after simulation settles (returning their IDs in `snappedClusters`).
 */
export function placeMagnetAndSimulate(
  world: WorldState,
  ownerId: string,
  pos: Vec2Fp,
  variantId: MagnetVariantId = 'STANDARD',
  options?: SimOptions
): SimResult {
  const profile = MAGNET_PROFILES[variantId];
  const magnet: MagnetEntity = {
    id: world.nextMagnetId++,
    ownerId,
    variantId,
    pos: { x: pos.x, y: pos.y },
    vel: { x: 0, y: 0 },
    force: { x: 0, y: 0 },
    radiusFp: profile.radiusFp,
    massFp: profile.massFp,
    dipoleStrengthFp: profile.dipoleStrengthFp,
    polarity: profile.polarity,
    clusterId: -1,
  };

  world.magnets.push(magnet);
  // Enforce canonical ascending ID order
  world.magnets.sort((a, b) => a.id - b.id);

  const result = runTurnSimulation(world, options);

  // Remove collected magnets (any cluster of size >= 2) from the board
  if (result.snappedClusters.length > 0) {
    const collectedIds = new Set<number>();
    for (const cluster of result.snappedClusters) {
      for (const id of cluster) {
        collectedIds.add(id);
      }
    }
    world.magnets = world.magnets.filter((m) => !collectedIds.has(m.id));
  }

  world.turnNumber += 1;
  return result;
}

/**
 * Runs deterministic fixed-point physics simulation on `world` until equilibrium
 * or MAX_SIM_TICKS is reached.
 */
export function runTurnSimulation(world: WorldState, options?: SimOptions): SimResult {
  const recordKeyframes = options?.recordKeyframes ?? true;
  const maxTicks = options?.maxTicks ?? MAX_SIM_TICKS;
  let quietTicks = 0;
  let totalTicks = 0;
  const keyframes: PhysicsKeyframe[] = recordKeyframes ? [captureKeyframe(world, 0)] : [];

  while (totalTicks < maxTicks) {
    totalTicks++;

    // 1. Zero forces & compute pairwise magnetic dipole interactions
    for (const m of world.magnets) {
      m.force.x = 0;
      m.force.y = 0;
    }
    for (let i = 0; i < world.magnets.length; i++) {
      for (let j = i + 1; j < world.magnets.length; j++) {
        accumulateDipoleForce(world.magnets[i], world.magnets[j], world.config);
      }
    }

    // 2. Integrate magnet velocities/positions & check stillness
    let allQuiet = true;
    const staticThreshSq = fpMul(
      world.surfaceProfile.staticFrictionThresholdFp,
      world.surfaceProfile.staticFrictionThresholdFp
    );
    for (const m of world.magnets) {
      integrateMagnet(m, world.surfaceProfile, FIXED_DT_FP);

      const vSq = fpMul(m.vel.x, m.vel.x) + fpMul(m.vel.y, m.vel.y);
      const fSq = fpMul(m.force.x, m.force.x) + fpMul(m.force.y, m.force.y);
      if (vSq > SETTLE_VEL_SQ_FP || fSq >= staticThreshSq) {
        allQuiet = false;
      }
    }

    // 3. Verlet rope step & iterative constraints + magnet-rope collisions
    stepRopeVerlet(world.rope);
    for (let iter = 0; iter < ROPE_RELAX_ITERATIONS; iter++) {
      solveRopeDistanceConstraints(world.rope);
      solveMagnetRopeCollisions(world.magnets, world.rope);
    }

    // 4. Union-Find snap detection
    const newSnaps = detectAndBindSnaps(world.magnets, world.config.snapGapFp);
    if (newSnaps.length > 0) {
      allQuiet = false;
      if (recordKeyframes) {
        keyframes.push(captureKeyframe(world, totalTicks, newSnaps));
      }
      if (options?.stopOnSnap) break;
    } else if (recordKeyframes && totalTicks % 2 === 0) {
      keyframes.push(captureKeyframe(world, totalTicks));
    }

    // 5. Equilibrium check
    if (allQuiet && isRopeQuiet(world.rope)) {
      quietTicks++;
      if (quietTicks >= REQUIRED_QUIET_TICKS) {
        break;
      }
    } else {
      quietTicks = 0;
    }
  }

  const settledReason =
    totalTicks >= maxTicks ? 'TIMEOUT_FORCED' : 'EQUILIBRIUM';

  if (settledReason === 'TIMEOUT_FORCED') {
    for (const m of world.magnets) {
      m.vel.x = 0;
      m.vel.y = 0;
      m.force.x = 0;
      m.force.y = 0;
    }
  }

  // Always capture final settled frame
  if (recordKeyframes && keyframes[keyframes.length - 1]?.tick !== totalTicks) {
    keyframes.push(captureKeyframe(world, totalTicks));
  }

  const snappedClusters = extractSnappedClusters(world.magnets);

  return {
    settledReason,
    totalTicks,
    keyframes,
    snappedClusters,
    finalState: world,
  };
}

/**
 * Computes a deterministic 32-bit FNV-1a hash of the canonical Q16.16 WorldState
 * so peers running input-only sync can verify bit-identical physics outcomes.
 */
export function computeWorldStateHash(world: WorldState): string {
  let h = 2166136261 >>> 0;
  const mix = (n: number) => {
    h ^= n & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (n >>> 8) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (n >>> 16) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (n >>> 24) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
  };
  mix(world.turnNumber);
  mix(world.magnets.length);
  for (const m of world.magnets) {
    mix(m.id);
    mix(m.pos.x);
    mix(m.pos.y);
  }
  return h.toString(16).padStart(8, '0');
}
