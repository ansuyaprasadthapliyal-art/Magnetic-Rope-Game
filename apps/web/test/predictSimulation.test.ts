import { describe, expect, it } from 'vitest';
import { createInitialWorldState, placeMagnetAndSimulate } from '@mrg/physics';
import { computeSyncStateHash } from '@mrg/shared';
import { predictSimulation } from '../src/engine/predictSimulation';

describe('predictSimulation', () => {
  it('matches the authoritative simulation for the same input', () => {
    const world = createInitialWorldState('MEDIUM', 'WOOD');
    placeMagnetAndSimulate(world, 'p1', { x: 0, y: 0 });

    const position = { x: 60 * 65536, y: 20 * 65536 };
    const predicted = predictSimulation({
      world: structuredClone(world),
      playerId: 'p2',
      xFp: position.x,
      yFp: position.y,
      variantId: 'STANDARD',
      turn: 2,
      playerCounts: { p1: 10, p2: 10 },
    });

    const authoritativeWorld = structuredClone(world);
    const authoritative = placeMagnetAndSimulate(
      authoritativeWorld,
      'p2',
      position,
      'STANDARD'
    );

    expect(predicted.finalStateHash).toBe(computeSyncStateHash(authoritative.finalState));
    expect(predicted.snappedClusters).toEqual(authoritative.snappedClusters);
    expect(predicted.keyframes.length).toBe(authoritative.keyframes.length);
    expect(predicted.updatedPlayerCounts.p2).toBe(10 - 1 + predicted.pickedUpCount);
  });

  it('is deterministic across runs', () => {
    const world = createInitialWorldState('FIGURE8', 'FELT');
    const args = {
      world: structuredClone(world),
      playerId: 'p1',
      xFp: 0,
      yFp: 0,
      variantId: 'REPULSOR' as const,
      turn: 1,
      playerCounts: { p1: 10, p2: 10 },
    };
    const a = predictSimulation({ ...args, world: structuredClone(world) });
    const b = predictSimulation({ ...args, world: structuredClone(world) });
    expect(a.finalStateHash).toBe(b.finalStateHash);
    expect(a.keyframes).toEqual(b.keyframes);
  });
});
