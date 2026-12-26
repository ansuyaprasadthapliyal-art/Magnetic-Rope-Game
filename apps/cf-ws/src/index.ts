import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './env.js';
import { registerWorkerAuthRoutes } from './routes/auth.js';
import { registerWorkerFriendRoutes } from './routes/friends.js';
import { registerWorkerHoneypotAndGuard } from './routes/honeypot.js';
import { registerWorkerInviteRoutes } from './routes/invites.js';
import { registerWorkerLeaderboardRoutes } from './routes/leaderboard.js';
import { registerWorkerMatchmakingRoutes } from './routes/matchmaking.js';
import { registerWorkerPlayerRoutes } from './routes/players.js';
import { registerWorkerProgressionRoutes } from './routes/progression.js';
import { registerWorkerPuzzleRoutes } from './routes/puzzles.js';
import { registerWorkerRoomRoutes } from './routes/rooms.js';
import { getRuntimeDeps } from './env.js';
import { getRequestGeo, hintForGeo, readRoomLocationHint, roomRelay } from './region.js';

// The deployment binding is still named ROOM_RELAY, so exporting MatchDO
// under the old class name avoids a Durable Object migration in production.
export { MatchDO, MatchDO as RoomRelayDO } from './match-do.js';

const app = new Hono<{ Bindings: Env }>();

const ALLOWED_ORIGINS = new Set([
  'https://magnetic-rope-game.pages.dev',
  'https://magnetic-rope-game.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

app.use(
  '*',
  cors({
    origin: (origin) => {
      if (!origin) return '*';
      if (
        ALLOWED_ORIGINS.has(origin) ||
        origin.endsWith('.magnetic-rope-game.pages.dev') ||
        origin.endsWith('-shivam-0222.vercel.app')
      ) {
        return origin;
      }
      return '';
    },
    allowHeaders: ['Content-Type', 'Authorization', 'X-Room-Token'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  })
);

app.get('/health', (c) =>
  c.json({
    ok: true,
    edge: 'cloudflare-workers',
    hasRedis: Boolean(c.env.KV_REST_API_URL && c.env.KV_REST_API_TOKEN),
    hasNeonSql: Boolean(c.env.DATABASE_URL),
  })
);

app.get('/v1/region', (c) => {
  const geo = getRequestGeo(c.req.raw);
  return c.json({
    country: geo?.country ?? null,
    region: geo?.region ?? null,
    continent: geo?.continent ?? null,
    locationHint: hintForGeo(geo),
  });
});

registerWorkerHoneypotAndGuard(app);
registerWorkerAuthRoutes(app);
registerWorkerFriendRoutes(app);
registerWorkerInviteRoutes(app);
registerWorkerLeaderboardRoutes(app);
registerWorkerRoomRoutes(app);
registerWorkerMatchmakingRoutes(app);
registerWorkerPlayerRoutes(app);
registerWorkerProgressionRoutes(app);
registerWorkerPuzzleRoutes(app);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const wsMatch = url.pathname.match(/^\/ws\/([a-zA-Z0-9_-]{4,64})$/);
    if (wsMatch) {
      const roomId = wsMatch[1];
      const deps = getRuntimeDeps(env, request.url);
      const locationHint = await readRoomLocationHint(deps.store, roomId, request);
      const stub = roomRelay(env.ROOM_RELAY, roomId, locationHint);
      return stub.fetch(request);
    }

    return app.fetch(request, env, ctx);
  },
};
