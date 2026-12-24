import { placeMagnetAndSimulate, type MagnetVariantId, type WorldState } from '@mrg/physics';
import { computeSyncStateHash, type TurnSimulationPayload } from '@mrg/shared';

export interface PredictSimulationInput {
  world: WorldState;
  playerId: string;
  xFp: number;
  yFp: number;
  variantId: MagnetVariantId;
  turn: number;
  playerCounts: Record<string, number>;
}

/**
 * Deterministic optimistic replay for an opponent's accepted input. Mirrors
 * the authoritative turn simulation closely enough to animate immediately;
 * the authoritative `MATCH_UPDATE` is deduped by `finalStateHash` afterwards.
 */
export function predictSimulation(input: PredictSimulationInput): TurnSimulationPayload {
  const { world, playerId, xFp, yFp, variantId, turn, playerCounts } = input;
  const result = placeMagnetAndSimulate(world, playerId, { x: xFp, y: yFp }, variantId);
  const pickedUpCount = result.snappedClusters.reduce((n, cluster) => n + cluster.length, 0);
  const updatedPlayerCounts: Record<string, number> = { ...playerCounts };
  updatedPlayerCounts[playerId] = Math.max(
    0,
    (updatedPlayerCounts[playerId] ?? 0) - 1 + pickedUpCount
  );
  return {
    turn,
    placedBy: playerId,
    placement: { xFp, yFp, variantId },
    settledReason: result.settledReason,
    totalTicks: result.totalTicks,
    keyframes: result.keyframes,
    snappedClusters: result.snappedClusters,
    pickedUpCount,
    updatedPlayerCounts,
    finalStateHash: computeSyncStateHash(result.finalState),
  };
}
