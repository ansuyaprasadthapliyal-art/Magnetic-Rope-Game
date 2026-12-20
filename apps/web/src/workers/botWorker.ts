import {
  chooseBotPlacement,
  type BotDifficulty,
  type MagnetVariantId,
  type WorldState,
} from '@mrg/physics';

export interface BotWorkerRequest {
  id: number;
  world: WorldState;
  botPlayerId: string;
  difficulty: BotDifficulty;
  seed?: number;
}

export interface BotWorkerResponse {
  id: number;
  move: {
    xFp: number;
    yFp: number;
    variantId: MagnetVariantId;
    expectedSnaps: number;
  } | null;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<BotWorkerRequest>) => void) | null;
  postMessage: (message: BotWorkerResponse) => void;
};

/**
 * Runs the deterministic bot search off the main thread. The UI stays at
 * 60fps even when HARD evaluates a crowded late-game board.
 */
scope.onmessage = (event) => {
  const { id, world, botPlayerId, difficulty, seed } = event.data;
  let move: BotWorkerResponse['move'] = null;
  try {
    move = chooseBotPlacement(world, botPlayerId, difficulty, seed);
  } catch {
    move = null;
  }
  scope.postMessage({ id, move });
};
