import { fpMul, fromFp, toFp } from '../math/fixedPoint.js';
import { DeterministicRng } from '../math/prng.js';
import { ROPE_PRESETS } from '../presets.js';
import { cloneWorldState } from '../rope.js';
import { placeMagnetAndSimulate } from '../simulation.js';
import { evaluateMagneticTensionAt } from '../solver/dipoleForces.js';
import type { MagnetVariantId, WorldState } from '../types.js';
import { validatePlacement } from '../validation.js';

export type BotDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface BotMoveDecision {
  xFp: number;
  yFp: number;
  variantId: MagnetVariantId;
  expectedSnaps: number;
}

/**
 * Samples valid interior placements, runs lookahead @mrg/physics simulations
 * on cloned world states, and selects the best strategic move for the bot.
 */
export function chooseBotPlacement(
  world: WorldState,
  botPlayerId: string,
  difficulty: BotDifficulty = 'MEDIUM',
  seed = world.turnNumber * 7919 + 42
): BotMoveDecision | null {
  const preset = ROPE_PRESETS[world.config.ropeSize];
  const rng = new DeterministicRng(seed);

  const maxAttempts = difficulty === 'EASY' ? 30 : difficulty === 'MEDIUM' ? 50 : 75;
  const maxSimulations = difficulty === 'EASY' ? 6 : difficulty === 'MEDIUM' ? 10 : 14;

  const rx = fromFp(preset.radiusXFp) * 0.88;
  const ry = fromFp(preset.radiusYFp) * 0.88;

  const candidates: Array<{ xFp: number; yFp: number }> = [];
  for (let i = 0; i < maxAttempts && candidates.length < maxSimulations; i++) {
    const u = (rng.nextUint32() / 0xffffffff) * 2 - 1;
    const v = (rng.nextUint32() / 0xffffffff) * 2 - 1;
    const xFp = toFp(u * rx);
    const yFp = toFp(v * ry);

    if (validatePlacement(world, { x: xFp, y: yFp }, 'STANDARD').valid) {
      candidates.push({ xFp, yFp });
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  let bestMove: BotMoveDecision | null = null;
  let bestScore = -Infinity;

  for (const cand of candidates) {
    const simWorld = cloneWorldState(world);
    const simRes = placeMagnetAndSimulate(
      simWorld,
      botPlayerId,
      { x: cand.xFp, y: cand.yFp },
      'STANDARD',
      { recordKeyframes: false, maxTicks: 150 }
    );

    let snappedCount = 0;
    for (const cluster of simRes.snappedClusters) {
      snappedCount += cluster.length;
    }

    // Primary objective: avoid snapping!
    let score = -snappedCount * 10_000;

    // Secondary objective (on MEDIUM/HARD): place near existing magnets to create high-tension traps
    if (snappedCount === 0) {
      const tension = evaluateMagneticTensionAt(world, { x: cand.xFp, y: cand.yFp });
      const tensionVal = fromFp(tension.netForceMagFp);
      if (difficulty === 'HARD') {
        score += tensionVal * 1.5;
      } else if (difficulty === 'MEDIUM') {
        score += tensionVal * 0.7 + (rng.nextUint32() % 50);
      } else {
        score += rng.nextUint32() % 250;
      }
    }

    // Small tie-breaker toward center stability
    const distFromCenterSq = fromFp(fpMul(cand.xFp, cand.xFp) + fpMul(cand.yFp, cand.yFp));
    score -= distFromCenterSq * 0.002;

    if (score > bestScore) {
      bestScore = score;
      bestMove = {
        xFp: cand.xFp,
        yFp: cand.yFp,
        variantId: 'STANDARD',
        expectedSnaps: snappedCount,
      };
    }
  }

  return bestMove;
}
