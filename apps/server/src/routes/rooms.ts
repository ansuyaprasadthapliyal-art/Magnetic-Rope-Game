import crypto from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { RedisKeys, type KeyValueStore } from '@mrg/database';
import {
  createInitialWorldState,
  pickAutoDropPoint,
  placeMagnetAndSimulate,
  validatePlacement,
} from '@mrg/physics';
import {
  DEFAULT_OFFLINE_CONFIG,
  PLAYER_COLORS,
  applyStartReady,
  beginMatchStart,
  cancelMatchStart,
  canUseVariant,
  consumeVariant,
  parseMagnetVariantId,
  sanitizeSkinId,
  type MatchOverPayload,
  type RoomConfig,
  type RoomSnapshotPayload,
  type TurnSimulationPayload,
} from '@mrg/shared';
import { signJwt, verifyJwt, type AuthTokenClaims, type RoomTokenClaims } from '../auth/jwt.js';
import { clearStartDeadline, scheduleStartDeadline } from '../start-timer.js';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function getRoomTokenClaims(req: FastifyRequest, jwtSecret: string): RoomTokenClaims | null {
  const headerToken = req.headers['x-room-token'];
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const token = typeof headerToken === 'string' && headerToken ? headerToken : bearer;
  if (!token) return null;
  return verifyJwt<RoomTokenClaims>(token, jwtSecret);
}

async function withRoomLock<T>(
  store: KeyValueStore,
  roomId: string,
  fn: () => Promise<T>
): Promise<T | null> {
  const lockKey = RedisKeys.roomLock(roomId);
  for (let attempt = 0; attempt < 15; attempt++) {
    if (await store.acquireLock(lockKey, 3000)) {
      try {
        return await fn();
      } finally {
        await store.releaseLock(lockKey);
      }
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  return null;
}

const roomSimKey = (roomId: string) => `room:sim:${roomId}`;
const roomDragKey = (roomId: string) => `room:drag:${roomId}`;
const roomEmoteKey = (roomId: string) => `room:emote:${roomId}`;
const roomOverKey = (roomId: string) => `room:over:${roomId}`;
const roomHeartbeatKey = (roomId: string, userId: string) => `room:hb:${roomId}:${userId}`;

export interface RoomRoutesDeps {
  store: KeyValueStore;
  jwtSecret: string;
  publicWsUrl: string;
}

export function registerRoomRoutes(app: FastifyInstance, deps: RoomRoutesDeps): void {
  app.post<{ Body: Partial<RoomConfig> & { skinId?: unknown } }>('/v1/rooms', async (req, reply) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return reply.status(401).send({ error: 'GOOGLE_AUTH_REQUIRED' });
    }

    const roomId = crypto.randomUUID();
    const roomCode = generateRoomCode();
    const hostSkinId = sanitizeSkinId(req.body?.skinId);
    const config: RoomConfig = {
      ropeSize: req.body?.ropeSize ?? DEFAULT_OFFLINE_CONFIG.ropeSize,
      surface: req.body?.surface ?? DEFAULT_OFFLINE_CONFIG.surface,
      magnetsPerPlayer: req.body?.magnetsPerPlayer ?? 10,
      turnTimerSec: req.body?.turnTimerSec ?? 25,
      playerCap: Math.min(6, Math.max(2, req.body?.playerCap ?? 2)),
      allowSpectators: req.body?.allowSpectators ?? true,
    };

    const profileRaw = await deps.store.get(`user:profile:${claims.sub}`);
    const myProfile = profileRaw ? JSON.parse(profileRaw) : {};
    const myAvatarUrl: string | null = myProfile.avatarUrl ?? null;

    const initialSnapshot: RoomSnapshotPayload = {
      roomId,
      roomCode,
      phase: 'LOBBY',
      config,
      players: [
        {
          id: claims.sub,
          name: claims.username,
          avatarUrl: myAvatarUrl,
          skinId: hostSkinId,
          color: PLAYER_COLORS[0],
          remainingMagnets: config.magnetsPerPlayer,
          isHost: true,
          ready: true,
          connected: true,
          isBot: false,
          mmr: 1000,
        },
      ],
      spectatorCount: 0,
      currentTurn: 1,
      activePlayerId: null,
      turnDeadlineMs: null,
      worldState: createInitialWorldState(config.ropeSize, config.surface),
    };

    await deps.store.set(RedisKeys.roomCode(roomCode), roomId, 7200);
    await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(initialSnapshot), 7200);

    const roomToken = signJwt<RoomTokenClaims>(
      {
        sub: claims.sub,
        username: claims.username,
        roomId,
        role: 'PLAYER',
        exp: Math.floor(Date.now() / 1000) + 7200,
      },
      deps.jwtSecret
    );

    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return reply.send({
      roomId,
      roomCode,
      wsUrl: deps.publicWsUrl,
      roomToken,
      config,
      snapshot: initialSnapshot,
    });
  });

  app.get<{ Params: { code: string }; Querystring: { skinId?: string } }>('/v1/rooms/:code', async (req, reply) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return reply.status(401).send({ error: 'GOOGLE_AUTH_REQUIRED' });
    }

    const code = req.params.code.trim().toUpperCase();
    const joinerSkinId = sanitizeSkinId(req.query?.skinId);
    const roomId = await deps.store.get(RedisKeys.roomCode(code));
    if (!roomId) {
      return reply.status(404).send({ error: 'ROOM_NOT_FOUND' });
    }

    const result = await withRoomLock(deps.store, roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(roomId));
      if (!rawState) return { error: 'ROOM_EXPIRED' as const, status: 404 as const };

      const snapshot = JSON.parse(rawState) as RoomSnapshotPayload;
      const existing = snapshot.players.find((p) => p.id === claims.sub);

      const profileRaw = await deps.store.get(`user:profile:${claims.sub}`);
      const myProfile = profileRaw ? JSON.parse(profileRaw) : {};
      const myAvatarUrl: string | null = myProfile.avatarUrl ?? null;

      if (existing) {
        existing.connected = true;
        existing.name = claims.username;
        existing.avatarUrl = myAvatarUrl;
        if (joinerSkinId) existing.skinId = joinerSkinId;
        await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(snapshot), 7200);
        return { snapshot, role: 'PLAYER' as const };
      }

      const isFull = snapshot.players.length >= snapshot.config.playerCap;
      if (isFull && !snapshot.config.allowSpectators) {
        return { error: 'ROOM_FULL' as const, status: 409 as const };
      }

      const role: 'PLAYER' | 'SPECTATOR' =
        !isFull && snapshot.phase === 'LOBBY' ? 'PLAYER' : 'SPECTATOR';

      if (role === 'PLAYER') {
        snapshot.players.push({
          id: claims.sub,
          name: claims.username,
          avatarUrl: myAvatarUrl,
          skinId: joinerSkinId,
          color: PLAYER_COLORS[snapshot.players.length % PLAYER_COLORS.length],
          remainingMagnets: snapshot.config.magnetsPerPlayer,
          isHost: snapshot.players.length === 0,
          ready: false,
          connected: true,
          isBot: false,
          mmr: 1000,
        });
      } else {
        snapshot.spectatorCount += 1;
      }

      await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(snapshot), 7200);
      return { snapshot, role };
    });

    if (!result) {
      return reply.status(503).send({ error: 'ROOM_BUSY' });
    }
    if ('error' in result) {
      return reply.status(result.status ?? 400).send({ error: result.error });
    }

    const roomToken = signJwt<RoomTokenClaims>(
      {
        sub: claims.sub,
        username: claims.username,
        roomId,
        role: result.role,
        exp: Math.floor(Date.now() / 1000) + 7200,
      },
      deps.jwtSecret
    );

    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return reply.send({
      roomId,
      roomCode: code,
      wsUrl: deps.publicWsUrl,
      roomToken,
      role: result.role,
      config: result.snapshot.config,
      snapshot: result.snapshot,
    });
  });

  app.get<{
    Params: { roomId: string };
    Querystring: {
      sinceTurn?: string;
      sincePhase?: string;
      sincePlayers?: string;
      sinceReady?: string;
      sinceEmote?: string;
    };
  }>('/v1/rooms/id/:roomId/state', async (req, reply) => {
    const claims = getRoomTokenClaims(req, deps.jwtSecret);
    if (!claims || claims.roomId !== req.params.roomId) {
      return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
    }

    const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
    if (!rawState) {
      return reply.status(404).send({ error: 'ROOM_NOT_FOUND' });
    }

    const snapshot = JSON.parse(rawState) as RoomSnapshotPayload;
    let turnAutoAdvanced = false;
    if (
      snapshot.phase === 'PLAYING' &&
      snapshot.turnDeadlineMs &&
      snapshot.players.length >= 2 &&
      Date.now() > snapshot.turnDeadlineMs + 2500
    ) {
      const updated = await withRoomLock(deps.store, claims.roomId, async () => {
        const freshRaw = await deps.store.get(RedisKeys.roomState(claims.roomId));
        if (!freshRaw) return snapshot;
        const room = JSON.parse(freshRaw) as RoomSnapshotPayload;
        if (
          room.phase === 'PLAYING' &&
          room.turnDeadlineMs &&
          room.players.length >= 2 &&
          Date.now() > room.turnDeadlineMs + 2500
        ) {
          const curIdx = Math.max(0, room.players.findIndex((p) => p.id === room.activePlayerId));
          const activePlayer = room.players[curIdx];
          const seed = (room.currentTurn + 1) * 2654435761 + room.worldState.magnets.length * 1013904223;
          const autoPoint = activePlayer
            ? pickAutoDropPoint(room.worldState, seed, 'STANDARD')
            : null;

          if (activePlayer && autoPoint && activePlayer.remainingMagnets > 0) {
            activePlayer.remainingMagnets -= 1;
            const simResult = placeMagnetAndSimulate(
              room.worldState,
              activePlayer.id,
              autoPoint,
              'STANDARD'
            );
            let pickedUpCount = 0;
            for (const cluster of simResult.snappedClusters) {
              pickedUpCount += cluster.length;
            }
            activePlayer.remainingMagnets += pickedUpCount;

            const updatedCounts: Record<string, number> = {};
            for (const p of room.players) {
              updatedCounts[p.id] = p.remainingMagnets;
            }

            const simulation: TurnSimulationPayload = {
              turn: room.currentTurn,
              placedBy: activePlayer.id,
              placement: { xFp: autoPoint.x, yFp: autoPoint.y, variantId: 'STANDARD' },
              settledReason: simResult.settledReason,
              totalTicks: simResult.totalTicks,
              keyframes: simResult.keyframes,
              snappedClusters: simResult.snappedClusters,
              pickedUpCount,
              updatedPlayerCounts: updatedCounts,
            };

            await Promise.all([
              deps.store.set(roomSimKey(claims.roomId), JSON.stringify(simulation), 7200),
              deps.store.del(roomDragKey(claims.roomId)),
            ]);

            if (activePlayer.remainingMagnets <= 0) {
              activePlayer.remainingMagnets = 0;
              room.phase = 'FINISHED';
              room.activePlayerId = null;
              room.turnDeadlineMs = null;
              const matchOver: MatchOverPayload = {
                winnerId: activePlayer.id,
                reason: 'EMPTY_HAND',
              };
              await deps.store.set(roomOverKey(claims.roomId), JSON.stringify(matchOver), 7200);
              await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
              turnAutoAdvanced = true;
              return room;
            }
          }

          const nextPlayer = room.players[(curIdx + 1) % room.players.length];
          room.currentTurn += 1;
          room.activePlayerId = nextPlayer.id;
          room.turnDeadlineMs =
            room.config.turnTimerSec > 0 ? Date.now() + room.config.turnTimerSec * 1000 : null;
          await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
          turnAutoAdvanced = true;
        }
        return room;
      });
      if (updated) {
        Object.assign(snapshot, updated);
      }
    }

    // Lightweight 204 No Content fast-path when room state hasn't changed.
    // Emote changes must bypass 204 even when the snapshot itself is unchanged.
    const readyMask = snapshot.players.map((p) => (p.ready ? '1' : '0')).join('');
    const emoteRaw = await deps.store.get(roomEmoteKey(claims.roomId));
    const lastEmote = emoteRaw ? JSON.parse(emoteRaw) : null;
    const emoteSyncKey = lastEmote?.id
      ? String(lastEmote.id)
      : lastEmote
        ? `${String(lastEmote.playerId ?? '')}:${String(lastEmote.emoteId ?? '')}:${String(lastEmote.ts ?? '')}`
        : '';
    const sinceEmote = typeof req.query.sinceEmote === 'string' ? req.query.sinceEmote : undefined;
    if (
      !turnAutoAdvanced &&
      req.query.sincePhase === snapshot.phase &&
      req.query.sinceTurn === String(snapshot.currentTurn) &&
      req.query.sincePlayers === String(snapshot.players.length) &&
      req.query.sinceReady === readyMask &&
      (sinceEmote === undefined || sinceEmote === emoteSyncKey)
    ) {
      void deps.store.set(roomHeartbeatKey(claims.roomId, claims.sub), '1', 10);
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
      return reply.status(204).send();
    }

    const [simRaw, dragRaw, overRaw] = await Promise.all([
      deps.store.get(roomSimKey(claims.roomId)),
      deps.store.get(roomDragKey(claims.roomId)),
      deps.store.get(roomOverKey(claims.roomId)),
      deps.store.set(roomHeartbeatKey(claims.roomId, claims.sub), '1', 10),
    ]);

    if (snapshot.players.length > 0) {
      const heartbeats = await Promise.all(
        snapshot.players.map((p) =>
          p.id === claims.sub ? Promise.resolve('1') : deps.store.get(roomHeartbeatKey(claims.roomId, p.id))
        )
      );
      snapshot.players = snapshot.players.map((p, idx) => ({
        ...p,
        connected: Boolean(heartbeats[idx]),
      }));
    }

    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return reply.send({
      snapshot,
      lastSimulation: simRaw ? (JSON.parse(simRaw) as TurnSimulationPayload) : null,
      dragPreview: dragRaw ? JSON.parse(dragRaw) : null,
      lastEmote,
      matchOver: overRaw ? (JSON.parse(overRaw) as MatchOverPayload) : null,
    });
  });

  app.post<{ Params: { roomId: string }; Body: { ready?: boolean } }>(
    '/v1/rooms/id/:roomId/ready',
    async (req, reply) => {
      const claims = getRoomTokenClaims(req, deps.jwtSecret);
      if (!claims || claims.roomId !== req.params.roomId) {
        return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
      }

      const snapshot = await withRoomLock(deps.store, claims.roomId, async () => {
        const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
        if (!rawState) return null;
        const room = JSON.parse(rawState) as RoomSnapshotPayload;
        const player = room.players.find((p) => p.id === claims.sub);
        if (player && room.phase === 'LOBBY') {
          player.ready = Boolean(req.body?.ready);
          await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
        }
        return room;
      });

      if (!snapshot) return reply.status(404).send({ error: 'ROOM_NOT_FOUND' });
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return reply.send({ snapshot });
    }
  );

  app.post<{ Params: { roomId: string }; Body: Partial<RoomConfig> }>(
    '/v1/rooms/id/:roomId/config',
    async (req, reply) => {
      const claims = getRoomTokenClaims(req, deps.jwtSecret);
      if (!claims || claims.roomId !== req.params.roomId) {
        return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
      }

      const result = await withRoomLock(deps.store, claims.roomId, async () => {
        const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
        if (!rawState) return { error: 'ROOM_NOT_FOUND' as const, status: 404 as const };
        const room = JSON.parse(rawState) as RoomSnapshotPayload;
        const player = room.players.find((p) => p.id === claims.sub);
        if (!player?.isHost || room.phase !== 'LOBBY') {
          return { error: 'FORBIDDEN' as const, status: 403 as const };
        }

        const patch = req.body ?? {};
        room.config = {
          ...room.config,
          ...patch,
          magnetsPerPlayer: Math.min(14, Math.max(4, patch.magnetsPerPlayer ?? room.config.magnetsPerPlayer)),
          turnTimerSec: Math.min(60, Math.max(10, patch.turnTimerSec ?? room.config.turnTimerSec)),
          playerCap: Math.min(6, Math.max(2, patch.playerCap ?? room.config.playerCap)),
        };

        for (const p of room.players) {
          p.remainingMagnets = room.config.magnetsPerPlayer;
        }
        room.worldState = createInitialWorldState(room.config.ropeSize, room.config.surface);
        await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
        return { snapshot: room };
      });

      if (!result) return reply.status(503).send({ error: 'ROOM_BUSY' });
      if ('error' in result) return reply.status(result.status ?? 400).send({ error: result.error });
      return reply.send(result);
    }
  );

  app.post<{ Params: { roomId: string } }>('/v1/rooms/id/:roomId/start', async (req, reply) => {
    const claims = getRoomTokenClaims(req, deps.jwtSecret);
    if (!claims || claims.roomId !== req.params.roomId) {
      return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
    }

    const result = await withRoomLock(deps.store, claims.roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
      if (!rawState) return { error: 'ROOM_NOT_FOUND' as const, status: 404 as const };
      const room = JSON.parse(rawState) as RoomSnapshotPayload;
      const host = room.players.find((p) => p.id === claims.sub);
      if (!host?.isHost) {
        return { error: 'ONLY_HOST_CAN_START' as const, status: 403 as const };
      }
      if (room.players.length < 2) {
        return { error: 'NEED_AT_LEAST_2_PLAYERS' as const, status: 400 as const };
      }
      if (room.phase !== 'LOBBY') {
        return { error: 'START_ALREADY_IN_PROGRESS' as const, status: 409 as const };
      }

      // START opens the same authoritative READY intro as production.
      const roundId = crypto.randomUUID();
      const startedAt = Date.now();
      beginMatchStart(room, claims.sub, roundId, startedAt);

      await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
      await deps.store.del(roomSimKey(claims.roomId));
      await deps.store.del(roomOverKey(claims.roomId));
      return { snapshot: room, autoReadyAtMs: room.autoReadyAtMs ?? startedAt + 9000 };
    });

    if (!result) return reply.status(503).send({ error: 'ROOM_BUSY' });
    if ('error' in result) return reply.status(result.status ?? 400).send({ error: result.error });
    scheduleStartDeadline(deps.store, claims.roomId, result.autoReadyAtMs ?? Date.now() + 9000);
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return reply.send({ snapshot: result.snapshot });
  });

  app.post<{ Params: { roomId: string }; Body: { ready?: boolean; startRoundId?: string } }>(
    '/v1/rooms/id/:roomId/match-ready',
    async (req, reply) => {
      const claims = getRoomTokenClaims(req, deps.jwtSecret);
      if (!claims || claims.roomId !== req.params.roomId) {
        return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
      }

      const { ready = true, startRoundId } = req.body ?? {};
      const result = await withRoomLock(deps.store, claims.roomId, async () => {
        const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
        if (!rawState) return { error: 'ROOM_NOT_FOUND' as const, status: 404 as const };
        const room = JSON.parse(rawState) as RoomSnapshotPayload;

        if (room.phase === 'PLAYING') return { snapshot: room, started: true };
        if (
          room.phase !== 'STARTING' ||
          !startRoundId ||
          startRoundId !== room.startRoundId
        ) {
          return { error: 'START_ROUND_ENDED' as const, status: 409 as const };
        }

        const outcome = applyStartReady(room, claims.sub, ready, startRoundId);
        if (outcome === 'IGNORED') {
          return { error: 'START_ROUND_ENDED' as const, status: 409 as const };
        }
        const started = outcome === 'STARTED';
        await Promise.all([
          deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200),
          started ? deps.store.del(roomSimKey(claims.roomId)) : Promise.resolve(),
          started ? deps.store.del(roomOverKey(claims.roomId)) : Promise.resolve(),
        ]);
        return { snapshot: room, started };
      });

      if (!result) return reply.status(503).send({ error: 'ROOM_BUSY' });
      if ('error' in result) return reply.status(result.status ?? 400).send({ error: result.error });
      if (result.started) clearStartDeadline(claims.roomId);
      await deps.store.publish(
        RedisKeys.roomPubChannel(claims.roomId),
        JSON.stringify({ type: 'ROOM_SNAPSHOT', ts: Date.now(), payload: result.snapshot })
      );
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
      return reply.send({ snapshot: result.snapshot });
    }
  );

  app.post<{
    Params: { roomId: string };
    Body: { turn?: number; xFp?: number; yFp?: number; variantId?: string };
  }>('/v1/rooms/id/:roomId/place', async (req, reply) => {
    const claims = getRoomTokenClaims(req, deps.jwtSecret);
    if (!claims || claims.roomId !== req.params.roomId || claims.role !== 'PLAYER') {
      return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
    }

    const { turn, xFp, yFp } = req.body ?? {};
    const variantId = parseMagnetVariantId(req.body?.variantId);
    if (typeof turn !== 'number' || typeof xFp !== 'number' || typeof yFp !== 'number') {
      return reply.status(400).send({ error: 'INVALID_PAYLOAD' });
    }

    const outcome = await withRoomLock(deps.store, claims.roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
      if (!rawState) return { error: 'ROOM_NOT_FOUND' as const, status: 404 as const };
      const room = JSON.parse(rawState) as RoomSnapshotPayload;

      if (room.phase !== 'PLAYING') return { error: 'MATCH_NOT_ACTIVE' as const, status: 400 as const };
      if (room.activePlayerId !== claims.sub) return { error: 'NOT_YOUR_TURN' as const, status: 403 as const };
      if (turn !== room.currentTurn) return { error: 'STALE_TURN' as const, status: 409 as const };

      const activeIdx = room.players.findIndex((p) => p.id === claims.sub);
      const activePlayer = room.players[activeIdx];
      if (!activePlayer) return { error: 'PLAYER_NOT_IN_ROOM' as const, status: 403 as const };
      if (!canUseVariant(activePlayer, variantId)) {
        return { error: 'VARIANT_UNAVAILABLE' as const, status: 400 as const };
      }

      const check = validatePlacement(room.worldState, { x: xFp, y: yFp }, variantId);
      if (!check.valid) {
        return { error: check.reason ?? 'INVALID_PLACEMENT', status: 400 as const };
      }

      consumeVariant(activePlayer, variantId);
      activePlayer.remainingMagnets -= 1;

      const simResult = placeMagnetAndSimulate(
        room.worldState,
        claims.sub,
        { x: xFp, y: yFp },
        variantId
      );

      let pickedUpCount = 0;
      for (const cluster of simResult.snappedClusters) {
        pickedUpCount += cluster.length;
      }
      activePlayer.remainingMagnets += pickedUpCount;

      const updatedCounts: Record<string, number> = {};
      for (const p of room.players) {
        updatedCounts[p.id] = p.remainingMagnets;
      }

      const simulation: TurnSimulationPayload = {
        turn: room.currentTurn,
        placedBy: claims.sub,
        placement: { xFp, yFp, variantId },
        settledReason: simResult.settledReason,
        totalTicks: simResult.totalTicks,
        keyframes: simResult.keyframes,
        snappedClusters: simResult.snappedClusters,
        pickedUpCount,
        updatedPlayerCounts: updatedCounts,
      };

      let matchOver: MatchOverPayload | null = null;
      if (activePlayer.remainingMagnets <= 0) {
        activePlayer.remainingMagnets = 0;
        room.phase = 'FINISHED';
        room.activePlayerId = null;
        room.turnDeadlineMs = null;
        matchOver = { winnerId: activePlayer.id, reason: 'EMPTY_HAND' };
        await deps.store.set(roomOverKey(claims.roomId), JSON.stringify(matchOver), 7200);
      } else {
        room.currentTurn += 1;
        const nextPlayer = room.players[(activeIdx + 1) % room.players.length];
        room.activePlayerId = nextPlayer.id;
        room.turnDeadlineMs =
          room.config.turnTimerSec > 0 ? Date.now() + room.config.turnTimerSec * 1000 : null;
      }

      await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
      await deps.store.set(roomSimKey(claims.roomId), JSON.stringify(simulation), 7200);
      await deps.store.del(roomDragKey(claims.roomId));

      return { snapshot: room, simulation, matchOver };
    });

    if (!outcome) return reply.status(503).send({ error: 'ROOM_BUSY' });
    if ('error' in outcome) return reply.status(outcome.status ?? 400).send({ error: outcome.error });
    return reply.send(outcome);
  });

  app.post<{
    Params: { roomId: string };
    Body: { xFp?: number; yFp?: number; active?: boolean };
  }>('/v1/rooms/id/:roomId/drag', async (req, reply) => {
    const claims = getRoomTokenClaims(req, deps.jwtSecret);
    if (!claims || claims.roomId !== req.params.roomId || claims.role !== 'PLAYER') {
      return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
    }
    const payload = {
      playerId: claims.sub,
      xFp: req.body?.xFp ?? 0,
      yFp: req.body?.yFp ?? 0,
      active: Boolean(req.body?.active),
      isValid: true,
    };
    await deps.store.set(roomDragKey(claims.roomId), JSON.stringify(payload), 4);
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return reply.send({ ok: true });
  });

  app.post<{ Params: { roomId: string }; Body: { emoteId?: string } }>(
    '/v1/rooms/id/:roomId/emote',
    async (req, reply) => {
      const claims = getRoomTokenClaims(req, deps.jwtSecret);
      if (!claims || claims.roomId !== req.params.roomId) {
        return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
      }
      const payload = {
        id: crypto.randomUUID(),
        playerId: claims.sub,
        emoteId: req.body?.emoteId ?? '👍',
        ts: Date.now(),
      };
      await deps.store.set(roomEmoteKey(claims.roomId), JSON.stringify(payload), 30);
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return reply.send({ ok: true });
    }
  );

  app.post<{ Params: { roomId: string } }>('/v1/rooms/id/:roomId/rematch', async (req, reply) => {
    const claims = getRoomTokenClaims(req, deps.jwtSecret);
    if (!claims || claims.roomId !== req.params.roomId || claims.role !== 'PLAYER') {
      return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
    }

    const result = await withRoomLock(deps.store, claims.roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
      if (!rawState) return { error: 'ROOM_NOT_FOUND' as const, status: 404 as const };
      const room = JSON.parse(rawState) as RoomSnapshotPayload;
      if (room.phase !== 'FINISHED') {
        return { error: 'REMATCH_NOT_AVAILABLE' as const, status: 409 as const };
      }
      if (room.players.filter((p) => !p.isBot).length < 2) {
        return { error: 'OPPONENT_LEFT' as const, status: 409 as const };
      }

      const roundId = crypto.randomUUID();
      const startedAt = Date.now();
      beginMatchStart(room, claims.sub, roundId, startedAt);
      await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
      await deps.store.del(roomSimKey(claims.roomId));
      await deps.store.del(roomOverKey(claims.roomId));
      return { snapshot: room, autoReadyAtMs: room.autoReadyAtMs ?? startedAt + 9000 };
    });

    if (!result) return reply.status(404).send({ error: 'ROOM_NOT_FOUND' });
    if ('error' in result) return reply.status(result.status ?? 400).send({ error: result.error });
    scheduleStartDeadline(deps.store, claims.roomId, result.autoReadyAtMs ?? Date.now() + 9000);
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return reply.send({ snapshot: result.snapshot });
  });

  app.post<{ Params: { roomId: string } }>('/v1/rooms/id/:roomId/leave', async (req, reply) => {
    const claims = getRoomTokenClaims(req, deps.jwtSecret);
    if (!claims || claims.roomId !== req.params.roomId) {
      return reply.status(401).send({ error: 'INVALID_ROOM_TOKEN' });
    }

    let updated: RoomSnapshotPayload | null = null;
    let matchOver: MatchOverPayload | null = null;

    await withRoomLock(deps.store, claims.roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
      if (!rawState) return;
      const room = JSON.parse(rawState) as RoomSnapshotPayload;
      if (room.phase === 'LOBBY') {
        room.players = room.players.filter((p) => p.id !== claims.sub);
        if (room.players.length > 0 && !room.players.some((p) => p.isHost)) {
          room.players[0].isHost = true;
          room.players[0].ready = true;
        }
      } else if (room.phase === 'STARTING') {
        room.players = room.players.filter((p) => p.id !== claims.sub);
        if (room.quickMatch) {
          const opponent = room.players.find((p) => p.id !== claims.sub && !p.isBot);
          room.phase = 'FINISHED';
          room.currentTurn = 1;
          room.activePlayerId = null;
          room.turnDeadlineMs = null;
          room.rejoinDeadlines = {};
          matchOver = {
            winnerId: opponent?.id ?? claims.sub,
            reason: 'OPPONENT_FORFEIT',
          };
          await deps.store.set(roomOverKey(claims.roomId), JSON.stringify(matchOver), 7200);
        } else {
          cancelMatchStart(room);
          if (room.players.length > 0 && !room.players.some((p) => p.isHost)) {
            room.players[0].isHost = true;
            room.players[0].ready = true;
          }
        }
        clearStartDeadline(claims.roomId);
      } else {
        const p = room.players.find((pl) => pl.id === claims.sub);
        if (p) p.connected = false;
      }
      await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
      updated = room;
    });
    if (updated) {
      await deps.store.publish(
        RedisKeys.roomPubChannel(claims.roomId),
        JSON.stringify({ type: 'ROOM_SNAPSHOT', ts: Date.now(), payload: updated })
      );
    }
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return reply.send({ ok: true, snapshot: updated, matchOver });
  });
}
