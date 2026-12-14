import type { FastifyInstance } from 'fastify';
import {
  DeterministicRng,
  cloneWorldState,
  createInitialWorldState,
  placeMagnetAndSimulate,
  toFp,
  validatePlacement,
} from '@mrg/physics';

export function registerPuzzleRoutes(app: FastifyInstance): void {
  app.get('/v1/puzzles/daily', async (_req, reply) => {
    const dateKey = new Date().toISOString().slice(0, 10);
    const seed = dateKey
      .split('')
      .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 17);

    const rng = new DeterministicRng(seed);
    let world = createInitialWorldState('MEDIUM', 'FELT');

    // Place 4–6 magnets in evenly distributed angular sectors so they don't snap immediately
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

    return reply.send({
      date: dateKey,
      parMoves: 3,
      worldState: world,
    });
  });
}
