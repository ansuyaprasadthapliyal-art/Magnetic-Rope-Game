import { DurableObject } from 'cloudflare:workers';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './env.js';
import { registerWorkerAuthRoutes } from './routes/auth.js';
import { registerWorkerHoneypotAndGuard } from './routes/honeypot.js';
import { registerWorkerMatchmakingRoutes } from './routes/matchmaking.js';
import { registerWorkerPuzzleRoutes } from './routes/puzzles.js';
import { registerWorkerRoomRoutes } from './routes/rooms.js';

/**
 * Hibernatable WebSocket Room Relay Durable Object.
 * Routes each roomId to a dedicated edge instance for ~20-45ms push sync
 * and zero-DB ephemeral 20Hz opponent drag-preview streaming.
 */
export class RoomRelayDO extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const url = new URL(request.url);
    const userId = url.searchParams.get('userId') ?? 'anon';
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server, [userId]);

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    const sockets = this.ctx.getWebSockets();
    for (const peer of sockets) {
      if (peer !== ws && peer.readyState === WebSocket.OPEN) {
        try {
          peer.send(message);
        } catch {
          // Ignore closing peer sockets
        }
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      // Already closed
    }
  }
}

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

registerWorkerHoneypotAndGuard(app);
registerWorkerAuthRoutes(app);
registerWorkerRoomRoutes(app);
registerWorkerMatchmakingRoutes(app);
registerWorkerPuzzleRoutes(app);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const wsMatch = url.pathname.match(/^\/ws\/([a-zA-Z0-9_-]{4,64})$/);
    if (wsMatch) {
      const roomId = wsMatch[1];
      const stub = env.ROOM_RELAY.getByName(roomId);
      return stub.fetch(request);
    }

    return app.fetch(request, env, ctx);
  },
};
