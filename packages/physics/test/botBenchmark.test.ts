import { describe, expect, it } from 'vitest';
import {
  chooseBotPlacement,
  createInitialWorldState,
  placeMagnetAndSimulate,
  type BotDifficulty,
} from '../src/index.js';

function playHeadlessMatch(
  p1Diff: BotDifficulty,
  p2Diff: BotDifficulty,
  seed: number,
  magnetsEach = 6
): 'P1' | 'P2' | 'DRAW' {
  const world = createInitialWorldState('SMALL', 'FELT');
  let p1Left = magnetsEach;
  let p2Left = magnetsEach;
  let turn = 0;

  while (turn < 40 && p1Left > 0 && p2Left > 0) {
    const isP1 = turn % 2 === 0;
    const id = isP1 ? 'p1' : 'p2';
    const diff = isP1 ? p1Diff : p2Diff;
    const move = chooseBotPlacement(world, id, diff, seed + turn * 97);
    if (!move) break;

    if (isP1) p1Left -= 1;
    else p2Left -= 1;

    const result = placeMagnetAndSimulate(
      world,
      id,
      { x: move.xFp, y: move.yFp },
      move.variantId,
      { recordKeyframes: false, maxTicks: 200 }
    );

    let snapped = 0;
    for (const cluster of result.snappedClusters) snapped += cluster.length;
    if (snapped > 0) {
      if (isP1) p1Left += snapped;
      else p2Left += snapped;
    }

    turn += 1;
  }

  if (p1Left === 0) return 'P1';
  if (p2Left === 0) return 'P2';
  return p1Left < p2Left ? 'P1' : p2Left < p1Left ? 'P2' : 'DRAW';
}

describe('Bot AI Ladder Self-Play Benchmark', () => {
  it('HARD outperforms EASY across seeded matches without stalling', () => {
    let hardWins = 0;
    let easyWins = 0;
    const games = 4;

    for (let i = 0; i < games; i++) {
      const hardFirst = i % 2 === 0;
      const winner = playHeadlessMatch(
        hardFirst ? 'HARD' : 'EASY',
        hardFirst ? 'EASY' : 'HARD',
        1000 + i * 313
      );
      if ((hardFirst && winner === 'P1') || (!hardFirst && winner === 'P2')) {
        hardWins += 1;
      } else if (winner !== 'DRAW') {
        easyWins += 1;
      }
    }

    expect(hardWins).toBeGreaterThanOrEqual(easyWins);
  }, 45_000);
});
