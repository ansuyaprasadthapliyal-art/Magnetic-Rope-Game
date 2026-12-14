import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { Pool } from 'pg';
import type { KeyValueStore } from '@mrg/database';
import { registerAuthRoutes } from './routes/auth.js';
import { registerHoneypotAndGuard } from './middleware/honeypot.js';
import { registerMatchmakingRoutes } from './routes/matchmaking.js';
import { registerPuzzleRoutes } from './routes/puzzles.js';
import { registerRoomRoutes } from './routes/rooms.js';
import { attachRoomWebSocketServer } from './ws/roomWs.js';

export interface ServerDeps {
  store: KeyValueStore;
  pgPool?: Pool | null;
  jwtSecret: string;
  publicWsUrl: string;
  googleClientId?: string;
}

const ALLOWED_ORIGINS = new Set([
  'https://magnetic-rope-game.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

export async function buildApp(deps: ServerDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || ALLOWED_ORIGINS.has(origin) || origin.endsWith('-shivam-0222.vercel.app')) {
        cb(null, true);
        return;
      }
      cb(new Error('CORS_ORIGIN_FORBIDDEN'), false);
    },
    credentials: true,
  });

  registerHoneypotAndGuard(app, deps.store);

  app.get('/health', async () => ({ ok: true }));

  registerAuthRoutes(app, {
    store: deps.store,
    pgPool: deps.pgPool,
    jwtSecret: deps.jwtSecret,
    googleClientId: deps.googleClientId,
  });
  registerRoomRoutes(app, {
    store: deps.store,
    jwtSecret: deps.jwtSecret,
    publicWsUrl: deps.publicWsUrl,
  });
  registerMatchmakingRoutes(app, {
    store: deps.store,
    jwtSecret: deps.jwtSecret,
    publicWsUrl: deps.publicWsUrl,
  });
  registerPuzzleRoutes(app);

  attachRoomWebSocketServer(app, {
    store: deps.store,
    jwtSecret: deps.jwtSecret,
  });

  return app;
}
