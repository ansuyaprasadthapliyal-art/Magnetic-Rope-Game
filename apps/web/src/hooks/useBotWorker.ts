import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
import {
  chooseBotPlacement,
  pickAutoDropPoint,
  type BotDifficulty,
  type MagnetVariantId,
} from '@mrg/physics';
import type { KeyframeInterpolator, LocalMatchEngine } from '../engine/LocalMatchEngine';
import type { JuiceAnimator } from '../renderer/JuiceAnimator';
import type { PhysicsWorkerRequest, PhysicsWorkerResponse } from '../workers/physicsWorker';

export interface UseBotWorkerOptions {
  inMatchMode: 'NONE' | 'OFFLINE' | 'ONLINE';
  engine: LocalMatchEngine | null;
  engineRef: MutableRefObject<LocalMatchEngine | null>;
  executeOfflinePlacementRef: MutableRefObject<
    (xFp: number, yFp: number, variantId?: MagnetVariantId) => void
  >;
  interpolatorRef: MutableRefObject<KeyframeInterpolator>;
  juiceRef: MutableRefObject<JuiceAnimator>;
  botDifficulty: BotDifficulty;
  resetSeq?: number;
  paused?: boolean;
}

/**
 * Manages the dedicated physics Web Worker used for offline AI bot searches.
 * Falls back cleanly to synchronous placement when Workers are unavailable,
 * error out, or trip the 5s watchdog timer.
 */
export function useBotWorker({
  inMatchMode,
  engine,
  engineRef,
  executeOfflinePlacementRef,
  interpolatorRef,
  juiceRef,
  botDifficulty,
  resetSeq = 0,
  paused = false,
}: UseBotWorkerOptions): void {
  const botWorkerRef = useRef<Worker | null>(null);
  const botRequestSeqRef = useRef(0);
  const botRequestKeyRef = useRef<string | null>(null);
  const botRequestTimerRef = useRef<number | null>(null);

  const spawnBotWorker = useCallback(() => {
    if (typeof Worker === 'undefined') return null;
    let worker: Worker;
    try {
      worker = new Worker(new URL('../workers/physicsWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      return null;
    }

    worker.onmessage = (event: MessageEvent<PhysicsWorkerResponse>) => {
      const data = event.data;
      if (data.kind !== 'BOT') return;
      const { id, move } = data;
      if (id !== botRequestSeqRef.current) return;
      botRequestKeyRef.current = null;
      if (botRequestTimerRef.current !== null) {
        window.clearTimeout(botRequestTimerRef.current);
        botRequestTimerRef.current = null;
      }
      const current = engineRef.current;
      if (!current || current.phase !== 'PLAYING' || !current.activePlayer.isBot) return;
      if (move) {
        executeOfflinePlacementRef.current(move.xFp, move.yFp, move.variantId);
        return;
      }
      const fallback = pickAutoDropPoint(current.world, current.world.turnNumber * 37 + 1, 'STANDARD');
      if (fallback) {
        executeOfflinePlacementRef.current(fallback.x, fallback.y, 'STANDARD');
      }
    };

    worker.onerror = () => {
      if (botWorkerRef.current !== worker) return;
      const hadPending = botRequestKeyRef.current !== null;
      botRequestKeyRef.current = null;
      botRequestSeqRef.current += 1;
      if (botRequestTimerRef.current !== null) {
        window.clearTimeout(botRequestTimerRef.current);
        botRequestTimerRef.current = null;
      }
      if (botWorkerRef.current === worker) botWorkerRef.current = null;
      worker.terminate();
      if (!hadPending) return;
      const current = engineRef.current;
      if (!current || current.phase !== 'PLAYING' || !current.activePlayer.isBot) return;
      const fallback = chooseBotPlacement(current.world, current.activePlayer.id, 'MEDIUM');
      if (fallback) {
        executeOfflinePlacementRef.current(fallback.xFp, fallback.yFp, fallback.variantId);
      }
    };

    botWorkerRef.current = worker;
    return worker;
  }, [engineRef, executeOfflinePlacementRef]);

  useEffect(() => () => {
    botWorkerRef.current?.terminate();
    botWorkerRef.current = null;
    if (botRequestTimerRef.current !== null) {
      window.clearTimeout(botRequestTimerRef.current);
      botRequestTimerRef.current = null;
    }
    botRequestKeyRef.current = null;
    botRequestSeqRef.current += 1;
  }, []);

  // Reset in-flight bot request tracking whenever a new offline match or rematch starts.
  useEffect(() => {
    botRequestKeyRef.current = null;
    botRequestSeqRef.current += 1;
    if (botRequestTimerRef.current !== null) {
      window.clearTimeout(botRequestTimerRef.current);
      botRequestTimerRef.current = null;
    }
    const worker = botWorkerRef.current;
    if (worker) {
      botWorkerRef.current = null;
      worker.terminate();
    }
  }, [engine, resetSeq, inMatchMode, paused]);

  // AI bot turn execution
  const botTurnNumber = engine?.world.turnNumber ?? -1;
  const botActiveIndex = engine?.activePlayerIndex ?? -1;
  const botPhase = engine?.phase ?? null;
  const botAnimating = engine?.isAnimatingTurn ?? false;

  useEffect(() => {
    if (
      paused ||
      inMatchMode !== 'OFFLINE' ||
      !engine ||
      engine.phase !== 'PLAYING' ||
      engine.isAnimatingTurn ||
      interpolatorRef.current.isActive ||
      juiceRef.current.isCollecting
    ) {
      return;
    }
    const active = engine.activePlayer;
    if (!active.isBot) return;

    const timer = window.setTimeout(() => {
      if (engine.phase !== 'PLAYING' || engine.isAnimatingTurn || !engine.activePlayer.isBot) {
        return;
      }
      const key = `${engine.world.turnNumber}:${active.id}:${engine.world.magnets.length}:${botDifficulty}`;
      if (botRequestKeyRef.current === key) return;

      const worker = botWorkerRef.current ?? spawnBotWorker();
      if (worker) {
        botRequestKeyRef.current = key;
        const id = ++botRequestSeqRef.current;
        const request: PhysicsWorkerRequest = {
          kind: 'BOT',
          id,
          world: structuredClone(engine.world),
          botPlayerId: active.id,
          difficulty: botDifficulty,
        };
        try {
          worker.postMessage(request);
          // Watchdog: terminate a stalled worker before running a fast fallback so
          // the browser never runs two heavy HARD searches simultaneously.
          botRequestTimerRef.current = window.setTimeout(() => {
            botRequestTimerRef.current = null;
            if (botRequestKeyRef.current !== key) return;
            botRequestKeyRef.current = null;
            botRequestSeqRef.current += 1;
            if (botWorkerRef.current === worker) botWorkerRef.current = null;
            worker.terminate();
            const current = engineRef.current;
            if (!current || current.phase !== 'PLAYING' || !current.activePlayer.isBot) return;
            const fallback =
              chooseBotPlacement(current.world, current.activePlayer.id, 'MEDIUM') ??
              (() => {
                const pt = pickAutoDropPoint(current.world, current.world.turnNumber * 37 + 1, 'STANDARD');
                return pt ? { xFp: pt.x, yFp: pt.y, variantId: 'STANDARD' as const, expectedSnaps: 0 } : null;
              })();
            if (fallback) {
              executeOfflinePlacementRef.current(fallback.xFp, fallback.yFp, fallback.variantId);
            }
          }, 5000);
          return;
        } catch {
          botRequestKeyRef.current = null;
        }
      }

      const move = chooseBotPlacement(engine.world, active.id, botDifficulty);
      if (move) executeOfflinePlacementRef.current(move.xFp, move.yFp, move.variantId);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    inMatchMode,
    paused,
    resetSeq,
    engine,
    engineRef,
    executeOfflinePlacementRef,
    interpolatorRef,
    juiceRef,
    botTurnNumber,
    botActiveIndex,
    botPhase,
    botAnimating,
    botDifficulty,
    spawnBotWorker,
  ]);
}
