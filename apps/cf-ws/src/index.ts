import { DurableObject } from 'cloudflare:workers';

export interface Env {
  ROOM_RELAY: DurableObjectNamespace<RoomRelayDO>;
}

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
    // Relay lightweight JSON envelopes (~80 bytes) to all other sockets in this room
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, edge: 'cloudflare-do' });
    }

    const match = url.pathname.match(/^\/ws\/([a-zA-Z0-9_-]{4,64})$/);
    if (!match) {
      return new Response('Not found', { status: 404 });
    }

    const roomId = match[1];
    const stub = env.ROOM_RELAY.getByName(roomId);
    return stub.fetch(request);
  },
};
