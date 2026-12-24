import { fpMul, fromFp, toFp } from '../math/fixedPoint.js';
import { DeterministicRng } from '../math/prng.js';
import { cloneWorldState } from '../rope.js';
import { placeMagnetAndSimulate } from '../simulation.js';
import { evaluateMagneticTensionAt } from '../solver/dipoleForces.js';
import type { MagnetVariantId, WorldState } from '../types.js';
import { pickAutoDropPoint, validatePlacement } from '../validation.js';

export type BotDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface BotMoveDecision {
  xFp: number;
  yFp: number;
  variantId: MagnetVariantId;
  expectedSnaps: number;
}

interface BotProfile {
  /** Random samples inside the real rope bounds. */
  attempts: number;
  /** Full physics rollouts for the bot's own move. */
  primarySims: number;
  /** Lookahead cap for those rollouts (the real turn cap is 240). */
  maxTicks: number;
  /** Chance to ignore the evaluation and play a random valid move. */
  blunderChance: number;
  /** Weight for the "leave the board tense for the opponent" heuristic. */
  tensionWeight: number;
  /** Spatial grid resolution per axis used to scan the board uniformly. */
  gridDivisions: number;
  /** How many top safe moves get full opponent minimax scoring (HARD). */
  minimaxTopK: number;
  /** How many of the opponent's safest-looking replies to verify with a real rollout. */
  verifyTopReplies: number;
}

const BOT_PROFILES: Record<BotDifficulty, BotProfile> = {
  // Easy makes real mistakes: small sample + a high chance to play randomly.
  EASY: {
    attempts: 28,
    primarySims: 8,
    maxTicks: 120,
    blunderChance: 0.45,
    tensionWeight: 0,
    gridDivisions: 0,
    minimaxTopK: 0,
    verifyTopReplies: 0,
  },
  // Medium avoids snaps reliably and likes moderately tense (but settled) spots.
  MEDIUM: {
    attempts: 48,
    primarySims: 20,
    maxTicks: 180,
    blunderChance: 0.14,
    tensionWeight: 0.45,
    gridDivisions: 5,
    minimaxTopK: 0,
    verifyTopReplies: 0,
  },
  // Hard ("Apex") uses full-board grid + tactical rings + 2-ply multi-reply minimax.
  HARD: {
    attempts: 72,
    primarySims: 30,
    maxTicks: 200,
    blunderChance: 0,
    tensionWeight: 0.25,
    gridDivisions: 7,
    minimaxTopK: 10,
    verifyTopReplies: 3,
  },
};

/** 16 unit-circle directions in Q16.16, for cheap deterministic ring sampling. */
const UNIT_DIRS_FP: ReadonlyArray<readonly [number, number]> = [
  [65536, 0], [60547, 25080], [46341, 46341], [25080, 60547],
  [0, 65536], [-25080, 60547], [-46341, 46341], [-60547, 25080],
  [-65536, 0], [-60547, -25080], [-46341, -46341], [-25080, -60547],
  [0, -65536], [25080, -60547], [46341, -46341], [60547, -25080],
];

interface Candidate {
  xFp: number;
  yFp: number;
}

function ropeBounds(world: WorldState): { minX: number; maxX: number; minY: number; maxY: number } {
  const nodes = world.rope.nodes;
  if (nodes.length === 0) {
    return { minX: -toFp(150), maxX: toFp(150), minY: -toFp(150), maxY: toFp(150) };
  }
  let minX = nodes[0].pos.x;
  let maxX = nodes[0].pos.x;
  let minY = nodes[0].pos.y;
  let maxY = nodes[0].pos.y;
  for (const node of nodes) {
    if (node.pos.x < minX) minX = node.pos.x;
    if (node.pos.x > maxX) maxX = node.pos.x;
    if (node.pos.y < minY) minY = node.pos.y;
    if (node.pos.y > maxY) maxY = node.pos.y;
  }
  return { minX, maxX, minY, maxY };
}

function isDuplicate(list: Candidate[], xFp: number, yFp: number, minGapFp: number): boolean {
  for (const c of list) {
    if (Math.abs(c.xFp - xFp) < minGapFp && Math.abs(c.yFp - yFp) < minGapFp) {
      return true;
    }
  }
  return false;
}

/** Uniform deterministic grid inside the real rope polygon. */
function sampleGrid(world: WorldState, divisions: number): Candidate[] {
  if (divisions <= 0) return [];
  const { minX, maxX, minY, maxY } = ropeBounds(world);
  const stepX = Math.max(1, Math.floor((maxX - minX) / (divisions + 1)));
  const stepY = Math.max(1, Math.floor((maxY - minY) / (divisions + 1)));
  const out: Candidate[] = [];
  for (let gx = 1; gx <= divisions; gx++) {
    for (let gy = 1; gy <= divisions; gy++) {
      const xFp = minX + stepX * gx;
      const yFp = minY + stepY * gy;
      if (validatePlacement(world, { x: xFp, y: yFp }, 'STANDARD').valid) {
        out.push({ xFp, yFp });
      }
    }
  }
  return out;
}

/**
 * Samples valid placements from the actual rope polygon: uniform grid points,
 * tactical rings right outside the breakaway radius of existing magnets, and
 * deterministic random spots.
 */
function sampleCandidates(
  world: WorldState,
  target: number,
  attempts: number,
  gridDivisions: number,
  rng: DeterministicRng
): Candidate[] {
  const { minX, maxX, minY, maxY } = ropeBounds(world);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const dupGap = toFp(10);

  // Tactical ring: right outside the stronger breakaway radius (~74px center-to-center on FELT)
  // so the bot spends rollouts on viable, suffocating moves rather than instant snaps.
  const ring: Candidate[] = [];
  const ringRadii = [toFp(76), toFp(92), toFp(108)];
  for (const magnet of world.magnets) {
    for (const radius of ringRadii) {
      for (let d = 0; d < UNIT_DIRS_FP.length; d += 2) {
        if (ring.length >= target * 2) break;
        const [dx, dy] = UNIT_DIRS_FP[d];
        const xFp = magnet.pos.x + fpMul(radius, dx);
        const yFp = magnet.pos.y + fpMul(radius, dy);
        if (
          validatePlacement(world, { x: xFp, y: yFp }, 'STANDARD').valid &&
          !isDuplicate(ring, xFp, yFp, dupGap)
        ) {
          ring.push({ xFp, yFp });
        }
      }
    }
  }

  const grid = sampleGrid(world, gridDivisions);

  const random: Candidate[] = [];
  for (let i = 0; i < attempts && random.length < target; i++) {
    const xFp = minX + (rng.nextUint32() % spanX);
    const yFp = minY + (rng.nextUint32() % spanY);
    if (
      validatePlacement(world, { x: xFp, y: yFp }, 'STANDARD').valid &&
      !isDuplicate(random, xFp, yFp, dupGap)
    ) {
      random.push({ xFp, yFp });
    }
  }

  // Pre-filter wildly unstable spots (> 2.2x breakaway threshold) when viable ones exist,
  // then sort by proximity to 85% of breakaway tension for suffocating placement.
  const threshold = fromFp(world.surfaceProfile.staticFrictionThresholdFp);
  const viableRing = ring.filter((c) => {
    const t = fromFp(evaluateMagneticTensionAt(world, { x: c.xFp, y: c.yFp }).netForceMagFp);
    return t <= threshold * 2.2;
  });
  const activeRing = viableRing.length > 0 ? viableRing : ring;
  activeRing.sort((a, b) => {
    const ta = fromFp(evaluateMagneticTensionAt(world, { x: a.xFp, y: a.yFp }).netForceMagFp);
    const tb = fromFp(evaluateMagneticTensionAt(world, { x: b.xFp, y: b.yFp }).netForceMagFp);
    const da = Math.abs(ta - threshold * 0.85);
    const db = Math.abs(tb - threshold * 0.85);
    return da - db;
  });

  // Interleave grid, tactical ring, and random spots for full-board diversity.
  const out: Candidate[] = [];
  const maxLen = Math.max(activeRing.length, grid.length, random.length);
  for (let i = 0; i < maxLen && out.length < target * 2; i++) {
    if (activeRing[i] && !isDuplicate(out, activeRing[i].xFp, activeRing[i].yFp, dupGap)) out.push(activeRing[i]);
    if (grid[i] && !isDuplicate(out, grid[i].xFp, grid[i].yFp, dupGap)) out.push(grid[i]);
    if (random[i] && !isDuplicate(out, random[i].xFp, random[i].yFp, dupGap)) out.push(random[i]);
  }
  return out;
}

interface Rollout {
  snapped: number;
  timedOut: boolean;
  postWorld: WorldState;
}

function rolloutMove(
  world: WorldState,
  playerId: string,
  candidate: Candidate,
  maxTicks: number
): Rollout {
  const simWorld = cloneWorldState(world);
  const result = placeMagnetAndSimulate(
    simWorld,
    playerId,
    { x: candidate.xFp, y: candidate.yFp },
    'STANDARD',
    { recordKeyframes: false, maxTicks, stopOnSnap: true }
  );
  let snapped = 0;
  for (const cluster of result.snappedClusters) snapped += cluster.length;
  return {
    snapped,
    timedOut: result.settledReason === 'TIMEOUT_FORCED',
    postWorld: simWorld,
  };
}

/**
 * Computes a fast, deterministic 2-ply minimax score for `postWorld`:
 * scans a uniform spatial grid across the rope and measures how much truly
 * safe space remains for the opponent, plus the minimum tension they MUST
 * accept on their single safest legal placement.
 *
 * Higher score = more suffocating position for the opponent.
 */
function minimaxBoardScore(
  postWorld: WorldState,
  opponentId: string,
  verifyTopReplies: number,
  maxTicks: number
): number {
  const spots = sampleGrid(postWorld, 7);
  if (spots.length === 0) return 25_000; // Checkmated: zero legal spots anywhere!

  const threshold = fromFp(postWorld.surfaceProfile.staticFrictionThresholdFp);
  let safeCount = 0;
  let criticalCount = 0;
  let tensionSum = 0;
  const scoredSpots: Array<{ spot: Candidate; tension: number }> = [];

  for (const spot of spots) {
    const tension = fromFp(
      evaluateMagneticTensionAt(postWorld, { x: spot.xFp, y: spot.yFp }).netForceMagFp
    );
    tensionSum += tension;
    scoredSpots.push({ spot, tension });
    if (tension >= threshold) {
      criticalCount += 1;
    } else {
      safeCount += 1;
    }
  }

  scoredSpots.sort((a, b) => a.tension - b.tension);
  const minTension = scoredSpots[0].tension;

  const total = spots.length;
  const dangerRatio = criticalCount / total;
  const avgTension = tensionSum / total;

  // Big bonus when the opponent's BEST spot is still tight, and when safe spots dwindle.
  let score =
    dangerRatio * 8000 +
    (1 - safeCount / total) * 4000 +
    minTension * 6.0 +
    avgTension * 1.2;

  if (safeCount === 0) {
    score += 10_000;
  }

  // Simulate the opponent's top safest-looking replies. Each reply that actually snaps
  // earns a trap bonus; snapping ALL checked replies means a forced trap / checkmate!
  if (verifyTopReplies > 0) {
    const toCheck = scoredSpots.slice(0, Math.min(verifyTopReplies, scoredSpots.length));
    let trappedCount = 0;
    for (const entry of toCheck) {
      const reply = rolloutMove(postWorld, opponentId, entry.spot, maxTicks);
      if (reply.snapped > 0) {
        trappedCount += 1;
      }
    }
    if (trappedCount === toCheck.length) {
      score += 22_000;
    } else if (trappedCount > 0) {
      score += trappedCount * 5_500;
    }
  }

  return score;
}

/**
 * Samples valid interior placements, runs deterministic lookahead simulations on
 * cloned worlds, and selects the best strategic move for the requested level.
 *
 * EASY makes frequent blunders, MEDIUM avoids snaps and plays solidly, HARD ("Apex")
 * sweeps the full board with 2-ply minimax to choke out safe area and force mistakes.
 */
export function chooseBotPlacement(
  world: WorldState,
  botPlayerId: string,
  difficulty: BotDifficulty = 'MEDIUM',
  seed = world.turnNumber * 7919 + 42
): BotMoveDecision | null {
  const profile = BOT_PROFILES[difficulty];
  const rng = new DeterministicRng(seed);

  const candidates = sampleCandidates(
    world,
    profile.primarySims,
    profile.attempts,
    profile.gridDivisions,
    rng
  );
  if (candidates.length === 0) {
    const fallback = pickAutoDropPoint(world, seed, 'STANDARD');
    if (!fallback) return null;
    return { xFp: fallback.x, yFp: fallback.y, variantId: 'STANDARD', expectedSnaps: 0 };
  }

  const evaluated: Array<{
    candidate: Candidate;
    score: number;
    snapped: number;
    postWorld: WorldState;
    baseTension: number;
  }> = [];

  for (const candidate of candidates) {
    if (evaluated.length >= profile.primarySims) break;

    const rollout = rolloutMove(world, botPlayerId, candidate, profile.maxTicks);
    const baseTension = fromFp(
      evaluateMagneticTensionAt(world, { x: candidate.xFp, y: candidate.yFp }).netForceMagFp
    );

    let score: number;
    if (rollout.snapped > 0) {
      // Snapping hands magnets back to the placer — always pick fewer snapped stones if forced.
      score = -100_000 - rollout.snapped * 5_000;
    } else {
      score = rollout.timedOut ? -800 : 0;
      if (profile.tensionWeight > 0) {
        score += baseTension * profile.tensionWeight;
      }
      if (difficulty === 'EASY') {
        score += rng.nextUint32() % 300;
      }
    }

    evaluated.push({
      candidate,
      score,
      snapped: rollout.snapped,
      postWorld: rollout.postWorld,
      baseTension,
    });
  }

  if (evaluated.length === 0) return null;

  // EASY/MEDIUM sometimes ignore the evaluation on purpose so lower levels are beatable.
  if (profile.blunderChance > 0 && rng.nextUint32() / 0xffffffff < profile.blunderChance) {
    const random = evaluated[rng.nextUint32() % evaluated.length];
    return {
      xFp: random.candidate.xFp,
      yFp: random.candidate.yFp,
      variantId: 'STANDARD',
      expectedSnaps: random.snapped,
    };
  }

  // HARD 2-ply minimax pass on the top safe candidates.
  if (profile.minimaxTopK > 0) {
    const safeMoves = evaluated
      .filter((e) => e.snapped === 0)
      .sort((a, b) => b.baseTension - a.baseTension)
      .slice(0, profile.minimaxTopK);

    const opponentId = `${botPlayerId}-opp`;
    for (const move of safeMoves) {
      move.score += minimaxBoardScore(
        move.postWorld,
        opponentId,
        profile.verifyTopReplies,
        profile.maxTicks
      );
    }
  }

  let best = evaluated[0];
  for (const entry of evaluated) {
    if (entry.score > best.score) best = entry;
  }

  return {
    xFp: best.candidate.xFp,
    yFp: best.candidate.yFp,
    variantId: 'STANDARD',
    expectedSnaps: best.snapped,
  };
}
