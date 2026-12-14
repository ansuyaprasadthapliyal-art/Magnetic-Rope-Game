import type { Hono } from 'hono';
import {
  DeterministicRng,
  cloneWorldState,
  createInitialWorldState,
  placeMagnetAndSimulate,
  toFp,
  validatePlacement,
} from '@mrg/physics';
import type { Env } from '../env.js';

export function registerWorkerPuzzleRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/v1/puzzles/daily', (c) => {
    const dateKey = new Date().toISOString().slice(0, 10);
    const seed = dateKey
      .split('')
      .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 17);

    const rng = new DeterministicRng(seed);
    let world = createInitialWorldState('MEDIUM', 'FELT');

    const count = 4 + (rng.nextUint32() % 3);
    for (let i = 0; i < count; i++) {
      const baseAngle = (i / count) * Math.PI * 2;
      for (let attempt = 0; attempt < 8; attempt++) {
        const angle = baseAngle + ((rng.nextUint32() % 40) - 20) * (Math.PI / 180);
        const radius = 100 + (rng.nextUint32() % 65);
        const x = Math.round(Math.cos(angle) * radius);
        const y = Math.round(Math.sin(angle) * radius);
        if (!validatePlacement(world, { x: toFp(x), y: toFp(y) }).valid) continue;

        const candidateWorld = cloneWorldState(world);
        const sim = placeMagnetAndSimulate(
          candidateWorld,
          'puzzle',
          { x: toFp(x), y: toFp(y) },
          'STANDARD',
          { recordKeyframes: false, maxTicks: 120 }
        );
        if (sim.snappedClusters.length === 0) {
          world = candidateWorld;
          break;
        }
      }
    }

    return c.json({
      date: dateKey,
      parMoves: 3,
      worldState: world,
    });
  });
}
