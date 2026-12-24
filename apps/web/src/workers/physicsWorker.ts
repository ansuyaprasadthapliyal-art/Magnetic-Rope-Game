import {
  chooseBotPlacement,
  type BotDifficulty,
  type MagnetVariantId,
  type WorldState,
} from '@mrg/physics';
import type { TurnSimulationPayload } from '@mrg/shared';
import { predictSimulation } from '../engine/predictSimulation';

export type PhysicsWorkerRequest =
  | {
      kind: 'BOT';
      id: number;
      world: WorldState;
      botPlayerId: string;
      difficulty: BotDifficulty;
      seed?: number;
    }
  | {
      kind: 'PREDICT';
      id: number;
      world: WorldState;
      playerId: string;
      xFp: number;
      yFp: number;
      variantId: MagnetVariantId;
      turn: number;
      playerCounts: Record<string, number>;
    };

export type PhysicsWorkerResponse =
  | {
      kind: 'BOT';
      id: number;
      move: {
        xFp: number;
        yFp: number;
        variantId: MagnetVariantId;
        expectedSnaps: number;
      } | null;
    }
  | { kind: 'PREDICT'; id: number; simulation: TurnSimulationPayload | null };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<PhysicsWorkerRequest>) => void) | null;
  postMessage: (message: PhysicsWorkerResponse) => void;
};

/**
 * Runs deterministic physics off the main thread:
 * - BOT: the full bot search (HARD on a crowded board is expensive).
 * - PREDICT: optimistic opponent replay, which otherwise freezes the arena
 *   for every opponent placement.
 */
scope.onmessage = (event) => {
  const request = event.data;

  if (request.kind === 'BOT') {
    let move: Extract<PhysicsWorkerResponse, { kind: 'BOT' }>['move'] = null;
    try {
      move = chooseBotPlacement(request.world, request.botPlayerId, request.difficulty, request.seed);
    } catch {
      move = null;
    }
    scope.postMessage({ kind: 'BOT', id: request.id, move });
    return;
  }

  let simulation: TurnSimulationPayload | null = null;
  try {
    simulation = predictSimulation({
      world: request.world,
      playerId: request.playerId,
      xFp: request.xFp,
      yFp: request.yFp,
      variantId: request.variantId,
      turn: request.turn,
      playerCounts: request.playerCounts,
    });
  } catch {
    simulation = null;
  }
  scope.postMessage({ kind: 'PREDICT', id: request.id, simulation });
};
