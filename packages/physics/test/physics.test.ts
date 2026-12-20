import { describe, expect, it } from 'vitest';
import {
  DeterministicRng,
  FP_HALF_PI,
  FP_ONE,
  chooseBotPlacement,
  createInitialWorldState,
  evaluateMagneticTensionAt,
  fpCos,
  fpDiv,
  fpMul,
  fpSin,
  fpSqrt,
  fromFp,
  placeMagnetAndSimulate,
  toFp,
  validatePlacement,
} from '../src/index.js';

describe('Fixed-Point Math Primitives', () => {
  it('computes exact multiplication, division, and square root', () => {
    expect(fpMul(toFp(3), toFp(4))).toBe(toFp(12));
    expect(fpDiv(toFp(15), toFp(3))).toBe(toFp(5));
    expect(fpSqrt(toFp(9))).toBe(toFp(3));
    expect(fpSqrt(toFp(0))).toBe(0);
  });

  it('computes deterministic trig LUT values', () => {
    expect(fpSin(0)).toBe(0);
    expect(Math.abs(fromFp(fpSin(FP_HALF_PI)) - 1)).toBeLessThan(0.002);
    expect(Math.abs(fromFp(fpCos(0)) - 1)).toBeLessThan(0.002);
  });

  it('produces identical PRNG sequences for identical seeds', () => {
    const a = new DeterministicRng(123456);
    const b = new DeterministicRng(123456);
    for (let i = 0; i < 20; i++) {
      expect(a.nextUint32()).toBe(b.nextUint32());
    }
  });
});

describe('Placement Validation', () => {
  it('accepts valid interior placements and rejects out-of-bounds or overlapping placements', () => {
    const world = createInitialWorldState('MEDIUM', 'FELT');

    // Center is valid
    expect(validatePlacement(world, { x: 0, y: 0 })).toEqual({ valid: true });

    // Outside medium rope (radius 210)
    expect(validatePlacement(world, { x: toFp(300), y: 0 })).toEqual({
      valid: false,
      reason: 'OUT_OF_ROPE_BOUNDS',
    });

    // Too close to rope edge
    expect(validatePlacement(world, { x: toFp(202), y: 0 })).toEqual({
      valid: false,
      reason: 'TOO_CLOSE_TO_ROPE',
    });

    // Place one magnet at center, then test overlap
    placeMagnetAndSimulate(world, 'p1', { x: 0, y: 0 });
    expect(validatePlacement(world, { x: toFp(10), y: 0 })).toEqual({
      valid: false,
      reason: 'OVERLAPS_EXISTING_MAGNET',
    });
  });
});

describe('Magnetic Dipole Simulation & Snap Resolution', () => {
  it('attracts and snaps two nearby magnets, removing the cluster from the board', () => {
    const world = createInitialWorldState('MEDIUM', 'ICE');

    const res1 = placeMagnetAndSimulate(world, 'p1', { x: toFp(-28), y: 0 });
    expect(res1.snappedClusters).toEqual([]);
    expect(world.magnets.length).toBe(1);

    // Place second magnet close enough to pull and snap on ICE
    const res2 = placeMagnetAndSimulate(world, 'p2', { x: toFp(28), y: 0 });
    expect(res2.snappedClusters).toEqual([[1, 2]]);
    expect(world.magnets.length).toBe(0);
    expect(res2.keyframes.some((kf) => (kf.snapEvents?.length ?? 0) > 0)).toBe(true);
  });

  it('does not pull or snap a distant magnet when two nearby magnets snap', () => {
    const world = createInitialWorldState('MEDIUM', 'WOOD');
    // Distant magnet at x = -140
    placeMagnetAndSimulate(world, 'p1', { x: toFp(-140), y: 0 });
    // Two nearby magnets at x = +40 and x = +80 that snap together
    placeMagnetAndSimulate(world, 'p2', { x: toFp(40), y: 0 });
    const res = placeMagnetAndSimulate(world, 'p1', { x: toFp(80), y: 0 });

    expect(res.snappedClusters).toEqual([[2, 3]]);
    // Distant magnet #1 remains untouched on the board
    expect(world.magnets.length).toBe(1);
    expect(world.magnets[0].id).toBe(1);
    expect(fromFp(world.magnets[0].pos.x)).toBe(-140);
  });

  it('repels when placing a REPULSOR near a STANDARD magnet', () => {
    const world = createInitialWorldState('MEDIUM', 'ICE');
    placeMagnetAndSimulate(world, 'p1', { x: toFp(-20), y: 0 }, 'STANDARD');
    const res2 = placeMagnetAndSimulate(world, 'p2', { x: toFp(20), y: 0 }, 'REPULSOR');

    expect(res2.snappedClusters).toEqual([]);
    expect(world.magnets.length).toBe(2);
    // Magnets should have pushed apart beyond initial 40px separation
    const sep = fromFp(world.magnets[1].pos.x - world.magnets[0].pos.x);
    expect(sep).toBeGreaterThan(40);
  });

  it('computes non-zero magnetic tension near an existing magnet', () => {
    const world = createInitialWorldState('MEDIUM', 'FELT');
    placeMagnetAndSimulate(world, 'p1', { x: 0, y: 0 });

    const near = evaluateMagneticTensionAt(world, { x: toFp(40), y: 0 });
    const far = evaluateMagneticTensionAt(world, { x: toFp(160), y: 0 });
    expect(near.netForceMagFp).toBeGreaterThan(far.netForceMagFp);
  });

  it('documents the field reach against static friction', () => {
    const world = createInitialWorldState('MEDIUM', 'WOOD');
    placeMagnetAndSimulate(world, 'p1', { x: 0, y: 0 });
    const forceAt = (centerDist: number) =>
      fromFp(evaluateMagneticTensionAt(world, { x: toFp(centerDist), y: 0 }).netForceMagFp);
    const friction = fromFp(world.surfaceProfile.staticFrictionThresholdFp);

    // Stones start sliding only when the pull beats friction, and the field
    // is strictly local: nothing beyond the configured influence radius.
    expect(forceAt(38)).toBeGreaterThan(friction);
    expect(forceAt(38)).toBeGreaterThan(forceAt(58));
    expect(forceAt(58)).toBeGreaterThan(forceAt(78));
    expect(forceAt(160)).toBe(0);
  });
});

describe('Bit-Identical Determinism', () => {
  function playScriptedMatch() {
    const world = createInitialWorldState('SMALL', 'WOOD');
    const moves = [
      { player: 'p1', x: toFp(-70), y: toFp(-20) },
      { player: 'p2', x: toFp(70), y: toFp(20) },
      { player: 'p1', x: toFp(-30), y: toFp(10) },
      { player: 'p2', x: toFp(15), y: toFp(-10) },
    ];
    const results = moves.map((m) =>
      placeMagnetAndSimulate(world, m.player, { x: m.x, y: m.y })
    );
    return { world, results };
  }

  it('produces identical keyframes and final state across independent runs', () => {
    const runA = playScriptedMatch();
    const runB = playScriptedMatch();

    expect(JSON.stringify(runA.results)).toBe(JSON.stringify(runB.results));
    expect(JSON.stringify(runA.world)).toBe(JSON.stringify(runB.world));
  });
});

describe('AI Bot Evaluator', () => {
  it('selects a valid non-snapping placement when safe spots exist', () => {
    const world = createInitialWorldState('MEDIUM', 'FELT');
    placeMagnetAndSimulate(world, 'p1', { x: 0, y: 0 });

    const move = chooseBotPlacement(world, 'bot1', 'HARD', 99);
    expect(move).not.toBeNull();
    expect(move!.expectedSnaps).toBe(0);
    expect(validatePlacement(world, { x: move!.xFp, y: move!.yFp })).toEqual({ valid: true });
  }, 60_000);

  it('never stalls on an open board at any difficulty', () => {
    const world = createInitialWorldState('SMALL', 'WOOD');
    for (const difficulty of ['EASY', 'MEDIUM', 'HARD'] as const) {
      const move = chooseBotPlacement(world, 'bot1', difficulty, 7);
      expect(move).not.toBeNull();
    }
  }, 60_000);

  it('is deterministic for the same board and seed', () => {
    const world = createInitialWorldState('FIGURE8', 'ICE');
    placeMagnetAndSimulate(world, 'p1', { x: 0, y: 0 });
    const first = chooseBotPlacement(world, 'bot1', 'HARD', 123);
    const second = chooseBotPlacement(world, 'bot1', 'HARD', 123);
    expect(first).toEqual(second);
  }, 60_000);

  it('keeps a crowded board stable on HARD', () => {
    const world = createInitialWorldState('MEDIUM', 'WOOD');
    for (const point of [
      { x: 0, y: 0 },
      { x: toFp(70), y: 0 },
      { x: toFp(-70), y: 0 },
      { x: 0, y: toFp(70) },
      { x: 0, y: toFp(-70) },
    ]) {
      placeMagnetAndSimulate(world, 'p1', point);
    }
    const move = chooseBotPlacement(world, 'bot1', 'HARD', 5);
    expect(move).not.toBeNull();
    expect(move!.expectedSnaps).toBe(0);
  }, 60_000);
});
