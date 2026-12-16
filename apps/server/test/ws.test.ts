import { afterAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { InMemoryStore } from '@mrg/database';
import { signJwt, type AuthTokenClaims } from '../src/auth/jwt.js';
import { buildApp } from '../src/app.js';

function nextMsgOfType(ws: WebSocket, type: string, timeoutMs = 3000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error(`Timeout waiting for WS message type=${type}`));
    }, timeoutMs);

    const onMsg = (raw: WebSocket.RawData) => {
      const parsed = JSON.parse(raw.toString());
      if (parsed.type === type) {
        clearTimeout(timer);
        ws.off('message', onMsg);
        resolve(parsed);
      }
    };
    ws.on('message', onMsg);
  });
}

describe('Real-Time WebSocket Room Server', () => {
  let closeServer: (() => Promise<void>) | null = null;

  afterAll(async () => {
    if (closeServer) await closeServer();
  });

  it('orchestrates custom room join, start, drag preview, authoritative turn simulation, and reconnect snapshot', async () => {
    const store = new InMemoryStore();
    const app = await buildApp({
      store,
      jwtSecret: 'ws-test-secret',
      publicWsUrl: 'ws://127.0.0.1/ws',
    });

    await app.listen({ port: 0, host: '127.0.0.1' });
    const addr = app.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 3001;
    const wsUrl = `ws://127.0.0.1:${port}/ws`;
    closeServer = async () => {
      await app.close();
    };

    // 1. Auth two Google players & create custom room
    const u1 = 'ws-google-1';
    const u2 = 'ws-google-2';
    const t1 = signJwt<AuthTokenClaims>(
      { sub: u1, username: 'Alice', provider: 'GOOGLE', exp: Math.floor(Date.now() / 1000) + 3600 },
      'ws-test-secret'
    );
    const t2 = signJwt<AuthTokenClaims>(
      { sub: u2, username: 'Bob', provider: 'GOOGLE', exp: Math.floor(Date.now() / 1000) + 3600 },
      'ws-test-secret'
    );

    const roomCreated = (
      await app.inject({
        method: 'POST',
        url: '/v1/rooms',
        headers: { authorization: `Bearer ${t1}` },
        payload: { ropeSize: 'MEDIUM', surface: 'FELT', magnetsPerPlayer: 6 },
      })
    ).json();

    const roomJoined = (
      await app.inject({
        method: 'GET',
        url: `/v1/rooms/${roomCreated.roomCode}`,
        headers: { authorization: `Bearer ${t2}` },
      })
    ).json();

    // 2. Connect both WebSockets
    const ws1 = new WebSocket(wsUrl);
    const ws2 = new WebSocket(wsUrl);
    await Promise.all([
      new Promise((r) => ws1.once('open', r)),
      new Promise((r) => ws2.once('open', r)),
    ]);

    const snap1P = nextMsgOfType(ws1, 'ROOM_SNAPSHOT');
    ws1.send(JSON.stringify({ type: 'ROOM_AUTH', ts: Date.now(), payload: { roomToken: roomCreated.roomToken } }));
    const snap1 = await snap1P;
    expect(snap1.payload.players).toHaveLength(2);

    const snap2P = nextMsgOfType(ws2, 'ROOM_SNAPSHOT');
    ws2.send(JSON.stringify({ type: 'ROOM_AUTH', ts: Date.now(), payload: { roomToken: roomJoined.roomToken } }));
    const snap2 = await snap2P;
    expect(snap2.payload.players).toHaveLength(2);

    // 3. Host opens the authoritative READY intro
    const startP1 = nextMsgOfType(ws1, 'ROOM_SNAPSHOT');
    const startP2 = nextMsgOfType(ws2, 'ROOM_SNAPSHOT');
    ws1.send(JSON.stringify({ type: 'LOBBY_START_MATCH', ts: Date.now(), payload: {} }));
    const [started1, started2] = await Promise.all([startP1, startP2]);
    expect(started1.payload.phase).toBe('STARTING');
    expect(started2.payload.phase).toBe('STARTING');
    expect(started1.payload.startDeadlineMs).toBeGreaterThan(Date.now());
    const startRoundId = started1.payload.startRoundId;

    // 3b. First READY only updates the intro
    const readyP1 = nextMsgOfType(ws1, 'ROOM_SNAPSHOT');
    const readyP2 = nextMsgOfType(ws2, 'ROOM_SNAPSHOT');
    ws1.send(
      JSON.stringify({
        type: 'MATCH_READY',
        ts: Date.now(),
        payload: { ready: true, startRoundId },
      })
    );
    const [ready1, ready2] = await Promise.all([readyP1, readyP2]);
    expect(ready1.payload.phase).toBe('STARTING');
    expect(ready1.payload.startReady[u1]).toBe(true);
    expect(ready2.payload.phase).toBe('STARTING');

    // 3c. Second READY starts the arena on both devices
    const playingP1 = nextMsgOfType(ws1, 'ROOM_SNAPSHOT');
    const playingP2 = nextMsgOfType(ws2, 'ROOM_SNAPSHOT');
    ws2.send(
      JSON.stringify({
        type: 'MATCH_READY',
        ts: Date.now(),
        payload: { ready: true, startRoundId },
      })
    );
    const [playing1, playing2] = await Promise.all([playingP1, playingP2]);
    expect(playing1.payload.phase).toBe('PLAYING');
    expect(playing2.payload.activePlayerId).toBe(u1);

    // 4. Drag preview broadcast
    const previewP2 = nextMsgOfType(ws2, 'OPPONENT_DRAG_PREVIEW');
    ws1.send(
      JSON.stringify({
        type: 'DRAG_PREVIEW',
        ts: Date.now(),
        payload: { turn: 1, xFp: 0, yFp: 0, active: true },
      })
    );
    const preview = await previewP2;
    expect(preview.payload.isValid).toBe(true);

    // 5. Out-of-turn rejection for Player 2
    const rejP2 = nextMsgOfType(ws2, 'ACTION_REJECTED');
    ws2.send(
      JSON.stringify({
        type: 'PLACE_MAGNET',
        ts: Date.now(),
        payload: { turn: 1, xFp: 0, yFp: 0, variantId: 'STANDARD' },
      })
    );
    const rej = await rejP2;
    expect(rej.payload.reason).toBe('NOT_YOUR_TURN');

    // 6. Valid placement by Player 1 -> authoritative simulation
    const simP1 = nextMsgOfType(ws1, 'TURN_SIMULATION');
    const simP2 = nextMsgOfType(ws2, 'TURN_SIMULATION');
    const turn2P = nextMsgOfType(ws2, 'TURN_START');
    ws1.send(
      JSON.stringify({
        type: 'PLACE_MAGNET',
        ts: Date.now(),
        payload: { turn: 1, xFp: 0, yFp: 0, variantId: 'STANDARD' },
      })
    );
    const [sim1, sim2, turn2] = await Promise.all([simP1, simP2, turn2P]);
    expect(sim1.payload.keyframes.length).toBeGreaterThan(0);
    expect(sim2.payload.updatedPlayerCounts[u1]).toBe(5);
    expect(turn2.payload.activePlayerId).toBe(u2);

    // 7. Disconnect & Reconnect restores full ROOM_SNAPSHOT
    const discP1 = nextMsgOfType(ws1, 'PLAYER_CONNECTION_STATUS');
    ws2.close();
    const disc = await discP1;
    expect(disc.payload.status).toBe('DISCONNECTED');

    const ws2Re = new WebSocket(wsUrl);
    await new Promise((r) => ws2Re.once('open', r));
    const reSnapP = nextMsgOfType(ws2Re, 'ROOM_SNAPSHOT');
    ws2Re.send(JSON.stringify({ type: 'ROOM_AUTH', ts: Date.now(), payload: { roomToken: roomJoined.roomToken } }));
    const reSnap = await reSnapP;
    expect(reSnap.payload.phase).toBe('PLAYING');
    expect(reSnap.payload.worldState.magnets).toHaveLength(1);

    ws1.close();
    ws2Re.close();
  });
});
