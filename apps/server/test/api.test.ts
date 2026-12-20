import { describe, expect, it } from 'vitest';
import { InMemoryStore } from '@mrg/database';
import { signJwt, type AuthTokenClaims } from '../src/auth/jwt.js';
import { buildApp } from '../src/app.js';

describe('MRG Control Plane REST API', () => {
  it('blocks guests from online rooms/matchmaking, updates Google profile via PATCH /v1/me, creates/looks up 6-char rooms, and pairs matchmaking', async () => {
    const store = new InMemoryStore();
    const secret = 'test-secret-123';
    const app = await buildApp({
      store,
      jwtSecret: secret,
      publicWsUrl: 'ws://localhost:3001/ws',
    });

    // 1. Guest token cannot access online matchmaking or custom rooms
    const guestRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      payload: { username: 'GuestUser' },
    });
    expect(guestRes.statusCode).toBe(200);
    const guestToken = guestRes.json().token;

    const blockedRoom = await app.inject({
      method: 'POST',
      url: '/v1/rooms',
      headers: { authorization: `Bearer ${guestToken}` },
      payload: {},
    });
    expect(blockedRoom.statusCode).toBe(401);
    expect(blockedRoom.json().error).toBe('GOOGLE_AUTH_REQUIRED');

    // 2. Two Google-authenticated players
    const u1 = 'google-user-1';
    const u2 = 'google-user-2';
    const t1 = signJwt<AuthTokenClaims>(
      { sub: u1, username: 'Alice', provider: 'GOOGLE', exp: Math.floor(Date.now() / 1000) + 3600 },
      secret
    );
    const t2 = signJwt<AuthTokenClaims>(
      { sub: u2, username: 'Bob', provider: 'GOOGLE', exp: Math.floor(Date.now() / 1000) + 3600 },
      secret
    );

    // 3. Profile Setup (PATCH /v1/me)
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/v1/me',
      headers: { authorization: `Bearer ${t1}` },
      payload: { username: 'Alice_Pro' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().user.username).toBe('Alice_Pro');
    expect(patchRes.json().user.profileComplete).toBe(true);
    const updatedT1 = patchRes.json().token;

    // 4. Create & lookup 6-char custom room
    const createRoom = await app.inject({
      method: 'POST',
      url: '/v1/rooms',
      headers: { authorization: `Bearer ${updatedT1}` },
      payload: { ropeSize: 'SMALL', surface: 'ICE', magnetsPerPlayer: 8 },
    });
    expect(createRoom.statusCode).toBe(200);
    const roomData = createRoom.json();
    expect(roomData.roomCode).toHaveLength(6);

    const lookupRoom = await app.inject({
      method: 'GET',
      url: `/v1/rooms/${roomData.roomCode}`,
      headers: { authorization: `Bearer ${t2}` },
    });
    expect(lookupRoom.statusCode).toBe(200);
    expect(lookupRoom.json().roomId).toBe(roomData.roomId);
    expect(lookupRoom.json().role).toBe('PLAYER');
    const guestRoomToken = lookupRoom.json().roomToken;

    // 4b. REST Custom Room lifecycle: ready -> start -> place -> poll state
    const readyRes = await app.inject({
      method: 'POST',
      url: `/v1/rooms/id/${roomData.roomId}/ready`,
      headers: { 'x-room-token': guestRoomToken },
      payload: { ready: true },
    });
    expect(readyRes.statusCode).toBe(200);
    expect(readyRes.json().snapshot.players.every((p: any) => p.ready)).toBe(true);

    const startRes = await app.inject({
      method: 'POST',
      url: `/v1/rooms/id/${roomData.roomId}/start`,
      headers: { 'x-room-token': roomData.roomToken },
    });
    expect(startRes.statusCode).toBe(200);
    expect(startRes.json().snapshot.phase).toBe('STARTING');
    const startRoundId = startRes.json().snapshot.startRoundId;

    // 4c. Both players tap READY in the authoritative intro.
    const readyMe = await app.inject({
      method: 'POST',
      url: `/v1/rooms/id/${roomData.roomId}/match-ready`,
      headers: { 'x-room-token': roomData.roomToken },
      payload: { ready: true, startRoundId },
    });
    expect(readyMe.statusCode).toBe(200);
    expect(readyMe.json().snapshot.phase).toBe('STARTING');

    const readyOpponent = await app.inject({
      method: 'POST',
      url: `/v1/rooms/id/${roomData.roomId}/match-ready`,
      headers: { 'x-room-token': guestRoomToken },
      payload: { ready: true, startRoundId },
    });
    expect(readyOpponent.statusCode).toBe(200);
    expect(readyOpponent.json().snapshot.phase).toBe('PLAYING');

    const placeRes = await app.inject({
      method: 'POST',
      url: `/v1/rooms/id/${roomData.roomId}/place`,
      headers: { 'x-room-token': roomData.roomToken },
      payload: { turn: 1, xFp: 0, yFp: 0 },
    });
    expect(placeRes.statusCode).toBe(200);
    expect(placeRes.json().simulation.turn).toBe(1);
    expect(placeRes.json().snapshot.currentTurn).toBe(2);

    const pollRes = await app.inject({
      method: 'GET',
      url: `/v1/rooms/id/${roomData.roomId}/state`,
      headers: { 'x-room-token': guestRoomToken },
    });
    expect(pollRes.statusCode).toBe(200);
    expect(pollRes.json().lastSimulation.turn).toBe(1);

    // 5. Matchmaking pairs two Google-authenticated queued players
    const q1 = await app.inject({
      method: 'POST',
      url: '/v1/matchmaking/enqueue',
      headers: { authorization: `Bearer ${updatedT1}` },
      payload: { region: 'us-east', mode: 'QUICK_MATCH', ropeSize: 'MEDIUM' },
    });
    expect(q1.statusCode).toBe(200);
    expect(q1.json().status).toBe('QUEUED');

    const q2 = await app.inject({
      method: 'POST',
      url: '/v1/matchmaking/enqueue',
      headers: { authorization: `Bearer ${t2}` },
      payload: { region: 'us-east', mode: 'QUICK_MATCH', ropeSize: 'MEDIUM' },
    });
    expect(q2.statusCode).toBe(200);
    const q2Json = q2.json();
    expect(q2Json.status).toBe('MATCHED');
    expect(q2Json.roomToken).toBeTruthy();

    const q1Status = await app.inject({
      method: 'GET',
      url: '/v1/matchmaking/status',
      headers: { authorization: `Bearer ${updatedT1}` },
    });
    expect(q1Status.statusCode).toBe(200);
    expect(q1Status.json().status).toBe('MATCHED');
    expect(q1Status.json().roomId).toBe(q2Json.roomId);

    // 6. Daily puzzle endpoint (normal user)
    const puzzleRes = await app.inject({ method: 'GET', url: '/v1/puzzles/daily' });
    expect(puzzleRes.statusCode).toBe(200);
    expect(puzzleRes.json().worldState.magnets.length).toBeGreaterThanOrEqual(4);

    // 7. Honeypot trap flags crawler IP and switches it to Shadow-Decoy responses
    const scraperHeaders = { 'x-forwarded-for': '203.0.113.99' };
    const trapRes = await app.inject({
      method: 'GET',
      url: '/v1/internal/all-assets.json',
      headers: scraperHeaders,
    });
    expect(trapRes.statusCode).toBe(200);
    expect(trapRes.json().assets).toEqual([]);

    const decoyGlb = await app.inject({
      method: 'GET',
      url: '/assets/models/magnet.glb',
      headers: scraperHeaders,
    });
    expect(decoyGlb.statusCode).toBe(200);
    expect(decoyGlb.headers['content-type']).toBe('model/gltf-binary');

    const decoyPuzzle = await app.inject({
      method: 'GET',
      url: '/v1/puzzles/daily',
      headers: scraperHeaders,
    });
    expect(decoyPuzzle.statusCode).toBe(200);
    expect(decoyPuzzle.headers['x-shadow-decoy']).toBe('1');
    expect(decoyPuzzle.json().puzzleId).toBe('decoy-000');
  }, 15_000);

  it('returns lastEmote instead of 204 when only the emote changed', async () => {
    const store = new InMemoryStore();
    const secret = 'test-secret-123';
    const app = await buildApp({
      store,
      jwtSecret: secret,
      publicWsUrl: 'ws://localhost:3001/ws',
    });
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const hostToken = signJwt<AuthTokenClaims>(
      { sub: 'emote-host', username: 'Host', provider: 'GOOGLE', exp },
      secret
    );
    const guestToken = signJwt<AuthTokenClaims>(
      { sub: 'emote-guest', username: 'Guest', provider: 'GOOGLE', exp },
      secret
    );

    const created = await app.inject({
      method: 'POST',
      url: '/v1/rooms',
      headers: { authorization: `Bearer ${hostToken}` },
      payload: { ropeSize: 'SMALL', surface: 'ICE', magnetsPerPlayer: 8 },
    });
    expect(created.statusCode).toBe(200);
    const room = created.json();

    const joined = await app.inject({
      method: 'GET',
      url: `/v1/rooms/${room.roomCode}`,
      headers: { authorization: `Bearer ${guestToken}` },
    });
    expect(joined.statusCode).toBe(200);
    const roomToken = joined.json().roomToken as string;

    const baseline = await app.inject({
      method: 'GET',
      url: `/v1/rooms/id/${room.roomId}/state`,
      headers: { 'x-room-token': roomToken },
    });
    expect(baseline.statusCode).toBe(200);
    const snap = baseline.json().snapshot;
    const readyMask = snap.players.map((p: any) => (p.ready ? '1' : '0')).join('');
    const staleQuery =
      `sincePhase=${encodeURIComponent(snap.phase)}` +
      `&sinceTurn=${snap.currentTurn}` +
      `&sincePlayers=${snap.players.length}` +
      `&sinceReady=${readyMask}` +
      '&sinceEmote=stale-key';

    const emoteRes = await app.inject({
      method: 'POST',
      url: `/v1/rooms/id/${room.roomId}/emote`,
      headers: { 'x-room-token': roomToken },
      payload: { emoteId: 'wave' },
    });
    expect(emoteRes.statusCode).toBe(200);

    const delivered = await app.inject({
      method: 'GET',
      url: `/v1/rooms/id/${room.roomId}/state?${staleQuery}`,
      headers: { 'x-room-token': roomToken },
    });
    expect(delivered.statusCode).toBe(200);
    expect(delivered.json().lastEmote.emoteId).toBe('wave');

    const settledQuery = staleQuery.replace(
      'sinceEmote=stale-key',
      `sinceEmote=${encodeURIComponent(String(delivered.json().lastEmote.id))}`
    );
    const settled = await app.inject({
      method: 'GET',
      url: `/v1/rooms/id/${room.roomId}/state?${settledQuery}`,
      headers: { 'x-room-token': roomToken },
    });
    expect(settled.statusCode).toBe(204);
  }, 15_000);
});
