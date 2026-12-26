import type { Context, Hono } from 'hono';
import { RedisKeys } from '@mrg/database/keys';
import type { WorkerKeyValueStore } from '@mrg/database/worker';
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
  computeSyncStateHash,
  consumeVariant,
  enforceStartDeadline,
  parseMagnetVariantId,
  sanitizeSkinId,
  startReadyKey,
  type MatchOverPayload,
  type RoomConfig,
  type RoomSnapshotPayload,
  type TurnSimulationPayload,
} from '@mrg/shared';
import { getRuntimeDeps, type Env } from '../env.js';
import { readPlayerLevel } from '../progression-store.js';
import { updateRatingsAfterMatch } from '../player-uid.js';
import { getLiveDoState, invalidateDoRoom, setMatchStartAlarm } from '../start-alarm.js';
import { signJwt, verifyJwt, type AuthTokenClaims, type RoomTokenClaims } from '../jwt.js';
import {
  prepareRoomLocationHint,
  readRoomLocationHint,
  roomRelay,
  rememberPlayerRegion,
} from '../region.js';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const REJOIN_GRACE_MS = 90_000;

function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

async function getRoomTokenClaims(
  c: Context<{ Bindings: Env }>,
  jwtSecret: string
): Promise<RoomTokenClaims | null> {
  const headerToken = c.req.header('x-room-token');
  const authHeader = c.req.header('authorization');
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const token = headerToken && headerToken.length > 0 ? headerToken : bearer;
  if (!token) return null;
  return verifyJwt<RoomTokenClaims>(token, jwtSecret);
}

async function withRoomLock<T>(
  store: WorkerKeyValueStore,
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

async function persistStartTransition(
  store: WorkerKeyValueStore,
  roomId: string,
  room: RoomSnapshotPayload
): Promise<void> {
  await Promise.all([
    store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200),
    store.del(roomSimKey(roomId)),
    store.del(roomDragKey(roomId)),
    store.del(roomEmoteKey(roomId)),
    store.del(roomOverKey(roomId)),
  ]);
}

/**
 * REST /emote is used in lobby/STARTING/result screens where the relay socket
 * is not open. Wake the room DO so already-connected peers get the emote now;
 * REST polling with sinceEmote remains the authoritative fallback.
 */
async function wakeRelayWithEmote(
  env: Env,
  store: WorkerKeyValueStore,
  jwtSecret: string,
  roomId: string,
  request: Request,
  payload: { id: string; playerId: string; emoteId: string; ts: number }
): Promise<void> {
  const locationHint = await readRoomLocationHint(store, roomId, request);
  const stub = roomRelay(env.ROOM_RELAY, roomId, locationHint);

  try {
    await stub.fetch(
      new Request(`https://relay.internal/internal/rooms/${roomId}/external-emote`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-secret': jwtSecret,
        },
        body: JSON.stringify(payload),
      })
    );
  } catch {
    // Relay wake is best-effort; /state?sinceEmote delivers the emote anyway.
  }
}

async function applyLiveConnectionFlags(
  store: WorkerKeyValueStore,
  roomId: string,
  room: RoomSnapshotPayload,
  requesterId: string
): Promise<void> {
  const flags = await Promise.all(
    room.players.map((player) =>
      player.id === requesterId
        ? Promise.resolve('1')
        : store.get(roomHeartbeatKey(roomId, player.id))
    )
  );
  room.players = room.players.map((player, idx) => ({
    ...player,
    connected: Boolean(flags[idx]),
  }));
}

async function nextTurnDeadlineMs(
  store: WorkerKeyValueStore,
  roomId: string,
  room: RoomSnapshotPayload,
  nextPlayerId: string | null,
  requesterId: string
): Promise<number | null> {
  if (!nextPlayerId || room.config.turnTimerSec <= 0) return null;
  if (nextPlayerId !== requesterId) {
    const heartbeat = await store.get(roomHeartbeatKey(roomId, nextPlayerId));
    if (!heartbeat) return null;
  }
  return Date.now() + room.config.turnTimerSec * 1000;
}

interface RejoinSync {
  deadlines: Record<string, number>;
  changed: boolean;
  expired: string[];
}

function syncRejoinDeadlines(room: RoomSnapshotPayload, now: number): RejoinSync {
  const deadlines: Record<string, number> = { ...(room.rejoinDeadlines ?? {}) };
  for (const player of room.players) {
    if (player.isBot) continue;
    if (!player.connected && deadlines[player.id] === undefined) {
      deadlines[player.id] = now + REJOIN_GRACE_MS;
    } else if (player.connected && deadlines[player.id] !== undefined) {
      delete deadlines[player.id];
    }
  }
  for (const id of Object.keys(deadlines)) {
    if (!room.players.some((p) => p.id === id)) delete deadlines[id];
  }
  const expired = Object.entries(deadlines)
    .filter(([, deadline]) => deadline <= now)
    .map(([id]) => id);
  const changed = JSON.stringify(room.rejoinDeadlines ?? {}) !== JSON.stringify(deadlines);
  return { deadlines, changed, expired };
}

function rejoinKey(room: RoomSnapshotPayload): string {
  return Object.entries(room.rejoinDeadlines ?? {})
    .map(([id, deadline]) => `${id}:${deadline}`)
    .sort()
    .join('|');
}

export function registerWorkerRoomRoutes(app: Hono<{ Bindings: Env }>): void {
  app.post('/v1/rooms', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) {
      return c.json({ error: 'AUTH_REQUIRED' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as Partial<RoomConfig> & {
      skinId?: unknown;
    };
    const hostSkinId = sanitizeSkinId(body?.skinId);
    const roomId = crypto.randomUUID();
    const roomCode = generateRoomCode();
    const config: RoomConfig = {
      ropeSize: body?.ropeSize ?? DEFAULT_OFFLINE_CONFIG.ropeSize,
      surface: body?.surface ?? DEFAULT_OFFLINE_CONFIG.surface,
      magnetsPerPlayer: body?.magnetsPerPlayer ?? 10,
      turnTimerSec: body?.turnTimerSec ?? 25,
      playerCap: Math.min(6, Math.max(2, body?.playerCap ?? 2)),
      allowSpectators: body?.allowSpectators ?? true,
    };

    const [profileRaw, myLevel] = await Promise.all([
      deps.store.get(`user:profile:${claims.sub}`),
      readPlayerLevel(deps, claims.sub),
    ]);
    const myProfile = profileRaw ? JSON.parse(profileRaw) : {};
    const myAvatarUrl: string | null = myProfile.avatarUrl ?? null;
    await rememberPlayerRegion(deps.store, roomId, claims.sub, c.req.raw);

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
          level: myLevel,
        },
      ],
      spectatorCount: 0,
      currentTurn: 1,
      activePlayerId: null,
      turnDeadlineMs: null,
      rejoinDeadlines: {},
      worldState: createInitialWorldState(config.ropeSize, config.surface),
    };

    await Promise.all([
      deps.store.set(RedisKeys.roomCode(roomCode), roomId, 7200),
      deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(initialSnapshot), 7200),
    ]);

    const roomToken = await signJwt<RoomTokenClaims>(
      {
        sub: claims.sub,
        username: claims.username,
        roomId,
        role: 'PLAYER',
        exp: Math.floor(Date.now() / 1000) + 7200,
      },
      deps.jwtSecret
    );

    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json({
      roomId,
      roomCode,
      wsUrl: deps.publicWsUrl,
      roomToken,
      config,
      snapshot: initialSnapshot,
    });
  });

  app.get('/v1/rooms/:code', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) {
      return c.json({ error: 'AUTH_REQUIRED' }, 401);
    }

    const code = c.req.param('code').trim().toUpperCase();
    const joinerSkinId = sanitizeSkinId(c.req.query('skinId'));
    const roomId = await deps.store.get(RedisKeys.roomCode(code));
    if (!roomId) {
      return c.json({ error: 'ROOM_NOT_FOUND' }, 404);
    }

    const result = await withRoomLock(deps.store, roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(roomId));
      if (!rawState) return { error: 'ROOM_EXPIRED' as const, status: 404 as const };

      const snapshot = JSON.parse(rawState) as RoomSnapshotPayload;
      const existing = snapshot.players.find((p) => p.id === claims.sub);

      const [profileRaw, myLevel] = await Promise.all([
        deps.store.get(`user:profile:${claims.sub}`),
        readPlayerLevel(deps, claims.sub),
      ]);
      const myProfile = profileRaw ? JSON.parse(profileRaw) : {};
      const myAvatarUrl: string | null = myProfile.avatarUrl ?? null;
      await rememberPlayerRegion(deps.store, roomId, claims.sub, c.req.raw);

      if (existing) {
        existing.connected = true;
        existing.name = claims.username;
        existing.avatarUrl = myAvatarUrl;
        existing.level = myLevel;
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
          level: myLevel,
        });
      } else {
        snapshot.spectatorCount += 1;
      }

      await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(snapshot), 7200);
      return { snapshot, role };
    });

    if (!result) return c.json({ error: 'ROOM_BUSY' }, 503);
    if ('error' in result) return c.json({ error: result.error }, result.status);

    const roomToken = await signJwt<RoomTokenClaims>(
      {
        sub: claims.sub,
        username: claims.username,
        roomId,
        role: result.role,
        exp: Math.floor(Date.now() / 1000) + 7200,
      },
      deps.jwtSecret
    );

    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json({
      roomId,
      roomCode: code,
      wsUrl: deps.publicWsUrl,
      roomToken,
      role: result.role,
      config: result.snapshot.config,
      snapshot: result.snapshot,
    });
  });

  app.get('/v1/rooms/id/:roomId/state', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    const roomIdParam = c.req.param('roomId');
    if (!claims || claims.roomId !== roomIdParam) {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
    }

    const roomId = claims.roomId;
    // This poller is live by definition. Refresh its heartbeat first so the
    // connection mask and the active-player pause check see it immediately.
    await deps.store.set(roomHeartbeatKey(roomId, claims.sub), '1', 10);

    const rawState = await deps.store.get(RedisKeys.roomState(roomId));
    if (!rawState) {
      return c.json({ error: 'ROOM_NOT_FOUND' }, 404);
    }

    let snapshot = JSON.parse(rawState) as RoomSnapshotPayload;
    let doSimOverride: TurnSimulationPayload | null = null;
    if (snapshot.phase === 'PLAYING') {
      const doLive = await getLiveDoState(c.env, deps.store, roomId, c.req.raw);
      if (doLive?.snapshot) {
        snapshot = doLive.snapshot as RoomSnapshotPayload;
        doSimOverride = (doLive.lastSimulation as TurnSimulationPayload | null) ?? null;
      }
    }
    await applyLiveConnectionFlags(deps.store, roomId, snapshot, claims.sub);

    let stateChanged = false;

    if (snapshot.phase === 'STARTING' && Date.now() >= (snapshot.autoReadyAtMs ?? snapshot.startDeadlineMs ?? Infinity)) {
      // Browser timers can be throttled. Every poll is also an authoritative
      // start check, so both devices transition even in background tabs.
      const updated = await withRoomLock(deps.store, roomId, async () => {
        const freshRaw = await deps.store.get(RedisKeys.roomState(roomId));
        if (!freshRaw) return snapshot;
        const room = JSON.parse(freshRaw) as RoomSnapshotPayload;
        if (!enforceStartDeadline(room, Date.now())) return room;
        await persistStartTransition(deps.store, roomId, room);
        return room;
      });
      if (updated) {
        snapshot = updated;
        await applyLiveConnectionFlags(deps.store, roomId, snapshot, claims.sub);
        stateChanged = true;
        await setMatchStartAlarm(c.env, deps.store, roomId, c.req.raw, {
          roundId: '',
          atMs: null,
        });
      }
    }

    if (snapshot.phase === 'PLAYING') {
      const sync = syncRejoinDeadlines(snapshot, Date.now());

      if (sync.expired.length > 0) {
        // A disconnected player used up the full 90s grace window. The match
        // ends immediately with a forfeit instead of waiting forever.
        const updated = await withRoomLock(deps.store, roomId, async () => {
          const freshRaw = await deps.store.get(RedisKeys.roomState(roomId));
          if (!freshRaw) return snapshot;
          const room = JSON.parse(freshRaw) as RoomSnapshotPayload;
          await applyLiveConnectionFlags(deps.store, roomId, room, claims.sub);
          const freshSync = syncRejoinDeadlines(room, Date.now());

          if (freshSync.changed) room.rejoinDeadlines = freshSync.deadlines;
          if (room.phase !== 'PLAYING' || freshSync.expired.length === 0) {
            if (freshSync.changed) {
              await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
            }
            return room;
          }

          const forfeitedId = [...freshSync.expired].sort(
            (a, b) => (freshSync.deadlines[a] ?? 0) - (freshSync.deadlines[b] ?? 0)
          )[0];
          const winner = room.players.find((p) => p.id !== forfeitedId && !p.isBot);
          room.phase = 'FINISHED';
          room.activePlayerId = null;
          room.turnDeadlineMs = null;
          room.rejoinDeadlines = {};
          const matchOver: MatchOverPayload = {
            winnerId: winner?.id ?? forfeitedId,
            reason: 'OPPONENT_FORFEIT',
          };
          await Promise.all([
            deps.store.set(roomOverKey(roomId), JSON.stringify(matchOver), 7200),
            deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200),
          ]);
          return room;
        });
        if (updated) {
          snapshot = updated;
          await applyLiveConnectionFlags(deps.store, roomId, snapshot, claims.sub);
          stateChanged = true;
        }
      } else if (sync.changed) {
        const updated = await withRoomLock(deps.store, roomId, async () => {
          const freshRaw = await deps.store.get(RedisKeys.roomState(roomId));
          if (!freshRaw) return snapshot;
          const room = JSON.parse(freshRaw) as RoomSnapshotPayload;
          await applyLiveConnectionFlags(deps.store, roomId, room, claims.sub);
          const freshSync = syncRejoinDeadlines(room, Date.now());
          room.rejoinDeadlines = freshSync.deadlines;
          await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
          return room;
        });
        if (updated) {
          snapshot = updated;
          await applyLiveConnectionFlags(deps.store, roomId, snapshot, claims.sub);
          stateChanged = true;
        }
      }

      if (snapshot.phase === 'PLAYING' && snapshot.config.turnTimerSec > 0) {
        const active = snapshot.players.find((p) => p.id === snapshot.activePlayerId);
        const activeOffline = Boolean(snapshot.activePlayerId) && !active?.connected;

        if (activeOffline && snapshot.turnDeadlineMs !== null) {
          // Never burn a turn while its owner has no network. Pause instead and
          // give the full timer back when they reconnect.
          const updated = await withRoomLock(deps.store, roomId, async () => {
            const freshRaw = await deps.store.get(RedisKeys.roomState(roomId));
            if (!freshRaw) return null;
            const room = JSON.parse(freshRaw) as RoomSnapshotPayload;
            if (room.phase !== 'PLAYING' || room.turnDeadlineMs === null) return room;
            room.turnDeadlineMs = null;
            await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
            return room;
          });
          if (updated) {
            snapshot = updated;
            await applyLiveConnectionFlags(deps.store, roomId, snapshot, claims.sub);
            stateChanged = true;
          }
        } else if (!activeOffline && snapshot.turnDeadlineMs === null) {
          // A live active player with a configured timer means the turn was
          // paused by the branch above. Restore a fresh deadline.
          const updated = await withRoomLock(deps.store, roomId, async () => {
            const freshRaw = await deps.store.get(RedisKeys.roomState(roomId));
            if (!freshRaw) return null;
            const room = JSON.parse(freshRaw) as RoomSnapshotPayload;
            if (room.phase !== 'PLAYING' || room.turnDeadlineMs !== null) return room;
            room.turnDeadlineMs = Date.now() + room.config.turnTimerSec * 1000;
            await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
            return room;
          });
          if (updated) {
            snapshot = updated;
            await applyLiveConnectionFlags(deps.store, roomId, snapshot, claims.sub);
            stateChanged = true;
          }
        } else if (
          !activeOffline &&
          snapshot.turnDeadlineMs &&
          snapshot.players.length >= 2 &&
          Date.now() > snapshot.turnDeadlineMs + 2500
        ) {
          const updated = await withRoomLock(deps.store, roomId, async () => {
            const freshRaw = await deps.store.get(RedisKeys.roomState(roomId));
            if (!freshRaw) return snapshot;
            const room = JSON.parse(freshRaw) as RoomSnapshotPayload;
            await applyLiveConnectionFlags(deps.store, roomId, room, claims.sub);
            const freshActive = room.players.find((p) => p.id === room.activePlayerId);
            if (
              room.phase !== 'PLAYING' ||
              !room.turnDeadlineMs ||
              room.players.length < 2 ||
              !freshActive?.connected ||
              Date.now() <= room.turnDeadlineMs + 2500
            ) {
              return room;
            }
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
                finalStateHash: computeSyncStateHash(simResult.finalState),
              };

              await Promise.all([
                deps.store.set(roomSimKey(roomId), JSON.stringify(simulation), 7200),
                deps.store.del(roomDragKey(roomId)),
              ]);

              if (activePlayer.remainingMagnets <= 0) {
                activePlayer.remainingMagnets = 0;
                room.phase = 'FINISHED';
                room.activePlayerId = null;
                room.turnDeadlineMs = null;
                room.rejoinDeadlines = {};
                const matchOver: MatchOverPayload = {
                  winnerId: activePlayer.id,
                  reason: 'EMPTY_HAND',
                };
                await deps.store.set(roomOverKey(roomId), JSON.stringify(matchOver), 7200);
                await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
                return room;
              }
            }

            const nextPlayer = room.players[(curIdx + 1) % room.players.length];
            room.currentTurn += 1;
            room.activePlayerId = nextPlayer.id;
            room.turnDeadlineMs = await nextTurnDeadlineMs(
              deps.store,
              roomId,
              room,
              nextPlayer.id,
              claims.sub
            );
            await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
            return room;
          });
          if (updated) {
            snapshot = updated;
            stateChanged = true;
          }
        }
      }
    }

    const readyMask = snapshot.players.map((p) => (p.ready ? '1' : '0')).join('');
    const connectionMask = snapshot.players.map((p) => (p.connected ? '1' : '0')).join('');
    const deadlineKey = snapshot.turnDeadlineMs === null ? 'paused' : String(snapshot.turnDeadlineMs);
    const rejoinSyncKey = rejoinKey(snapshot);
    const startSyncKey = startReadyKey(snapshot);
    const emoteRaw = await deps.store.get(roomEmoteKey(roomId));
    const lastEmote = emoteRaw ? JSON.parse(emoteRaw) : null;
    const emoteSyncKey = lastEmote?.id
      ? String(lastEmote.id)
      : lastEmote
        ? `${String(lastEmote.playerId ?? '')}:${String(lastEmote.emoteId ?? '')}:${String(lastEmote.ts ?? '')}`
        : '';
    const sinceEmote = c.req.query('sinceEmote');
    if (
      !stateChanged &&
      c.req.query('sincePhase') === snapshot.phase &&
      c.req.query('sinceTurn') === String(snapshot.currentTurn) &&
      c.req.query('sincePlayers') === String(snapshot.players.length) &&
      c.req.query('sinceReady') === readyMask &&
      c.req.query('sinceDeadline') === deadlineKey &&
      c.req.query('sinceConnections') === connectionMask &&
      c.req.query('sinceRejoin') === rejoinSyncKey &&
      c.req.query('sinceStart') === startSyncKey &&
      (sinceEmote === undefined ? emoteSyncKey === '' : sinceEmote === emoteSyncKey)
    ) {
      c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
      return c.body(null, 204);
    }

    const [simRaw, dragRaw, overRaw] = await Promise.all([
      deps.store.get(roomSimKey(roomId)),
      deps.store.get(roomDragKey(roomId)),
      deps.store.get(roomOverKey(roomId)),
    ]);

    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json({
      snapshot,
      lastSimulation: doSimOverride ?? (simRaw ? (JSON.parse(simRaw) as TurnSimulationPayload) : null),
      dragPreview: dragRaw ? JSON.parse(dragRaw) : null,
      lastEmote,
      matchOver: overRaw ? (JSON.parse(overRaw) as MatchOverPayload) : null,
      serverNow: Date.now(),
    });
  });

  app.post('/v1/rooms/id/:roomId/ready', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    if (!claims || claims.roomId !== c.req.param('roomId')) {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as { ready?: boolean };
    const snapshot = await withRoomLock(deps.store, claims.roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
      if (!rawState) return null;
      const room = JSON.parse(rawState) as RoomSnapshotPayload;
      const player = room.players.find((p) => p.id === claims.sub);
      if (player && room.phase === 'LOBBY') {
        player.ready = Boolean(body?.ready);
        await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
      }
      return room;
    });

    if (!snapshot) return c.json({ error: 'ROOM_NOT_FOUND' }, 404);
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json({ snapshot });
  });

  app.post('/v1/rooms/id/:roomId/match-ready', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    if (!claims || claims.roomId !== c.req.param('roomId')) {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      ready?: boolean;
      startRoundId?: string;
    };
    const result = await withRoomLock(deps.store, claims.roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
      if (!rawState) return { error: 'ROOM_NOT_FOUND' as const, status: 404 as const };
      const room = JSON.parse(rawState) as RoomSnapshotPayload;

      if (room.phase === 'PLAYING') return { snapshot: room };
      if (
        room.phase !== 'STARTING' ||
        !body.startRoundId ||
        body.startRoundId !== room.startRoundId
      ) {
        return { error: 'START_ROUND_ENDED' as const, status: 409 as const };
      }

      const now = Date.now();
      if (
        room.autoReadyAtMs !== undefined &&
        room.autoReadyAtMs !== null &&
        now >= room.autoReadyAtMs
      ) {
        enforceStartDeadline(room, now);
        await persistStartTransition(deps.store, claims.roomId, room);
        return { snapshot: room };
      }

      const outcome = applyStartReady(
        room,
        claims.sub,
        body.ready !== false,
        body.startRoundId,
        now
      );
      if (outcome === 'IGNORED') {
        return { error: 'START_ROUND_ENDED' as const, status: 409 as const };
      }
      if (outcome === 'STARTED') {
        await persistStartTransition(deps.store, claims.roomId, room);
      } else {
        await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
      }
      return { snapshot: room };
    });

    if (!result) return c.json({ error: 'ROOM_BUSY' }, 503);
    if ('error' in result) return c.json({ error: result.error }, result.status);
    if (result.snapshot.phase === 'PLAYING') {
      await setMatchStartAlarm(c.env, deps.store, claims.roomId, c.req.raw, {
        roundId: '',
        atMs: null,
      });
    }
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json(result);
  });

  app.post('/v1/rooms/id/:roomId/config', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    if (!claims || claims.roomId !== c.req.param('roomId')) {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
    }

    const patch = (await c.req.json().catch(() => ({}))) as Partial<RoomConfig>;
    const result = await withRoomLock(deps.store, claims.roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
      if (!rawState) return { error: 'ROOM_NOT_FOUND' as const, status: 404 as const };
      const room = JSON.parse(rawState) as RoomSnapshotPayload;
      const player = room.players.find((p) => p.id === claims.sub);
      if (!player?.isHost || room.phase !== 'LOBBY') {
        return { error: 'FORBIDDEN' as const, status: 403 as const };
      }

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

    if (!result) return c.json({ error: 'ROOM_BUSY' }, 503);
    if ('error' in result) return c.json({ error: result.error }, result.status);
    return c.json(result);
  });

  app.post('/v1/rooms/id/:roomId/start', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    if (!claims || claims.roomId !== c.req.param('roomId')) {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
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
      // Lobby START now opens the authoritative 10s READY intro. The match
      // itself begins when both players tap READY or the server auto-ready fires.
      const roundId = crypto.randomUUID();
      const startedAt = Date.now();
      beginMatchStart(room, claims.sub, roundId, startedAt);

      // The relay DO is first created when clients connect after the match
      // begins. Pick its home from both players before that happens.
      await prepareRoomLocationHint(
        deps.store,
        claims.roomId,
        room.players.map((p) => p.id),
        c.req.raw
      );

      await persistStartTransition(deps.store, claims.roomId, room);
      return {
        snapshot: room,
        alarm: { roundId, atMs: room.autoReadyAtMs ?? room.startDeadlineMs ?? startedAt + 9000 },
      };
    });

    if (!result) return c.json({ error: 'ROOM_BUSY' }, 503);
    if ('error' in result) return c.json({ error: result.error }, result.status);
    await invalidateDoRoom(c.env, deps.store, claims.roomId, c.req.raw);
    await setMatchStartAlarm(c.env, deps.store, claims.roomId, c.req.raw, {
      roundId: result.alarm.roundId,
      atMs: result.alarm.atMs,
    });
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json({ snapshot: result.snapshot });
  });

  app.post('/v1/rooms/id/:roomId/place', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    if (!claims || claims.roomId !== c.req.param('roomId') || claims.role !== 'PLAYER') {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      turn?: number;
      xFp?: number;
      yFp?: number;
      variantId?: string;
    };
    const { turn, xFp, yFp } = body;
    const variantId = parseMagnetVariantId(body.variantId);
    if (typeof turn !== 'number' || typeof xFp !== 'number' || typeof yFp !== 'number') {
      return c.json({ error: 'INVALID_PAYLOAD' }, 400);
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
        finalStateHash: computeSyncStateHash(simResult.finalState),
      };

      let matchOver: MatchOverPayload | null = null;
      if (activePlayer.remainingMagnets <= 0) {
        activePlayer.remainingMagnets = 0;
        room.phase = 'FINISHED';
        room.activePlayerId = null;
        room.turnDeadlineMs = null;
        room.rejoinDeadlines = {};
        matchOver = { winnerId: activePlayer.id, reason: 'EMPTY_HAND' };
        await deps.store.set(roomOverKey(claims.roomId), JSON.stringify(matchOver), 7200);
        if (deps.sql && room.players.length === 2) {
          const loser = room.players.find((p) => p.id !== activePlayer.id);
          if (loser) {
            void updateRatingsAfterMatch(deps.sql, activePlayer.id, loser.id);
          }
        }
      } else {
        room.currentTurn += 1;
        const nextPlayer = room.players[(activeIdx + 1) % room.players.length];
        room.activePlayerId = nextPlayer.id;
        room.turnDeadlineMs = await nextTurnDeadlineMs(
          deps.store,
          claims.roomId,
          room,
          nextPlayer.id,
          claims.sub
        );
      }

      await Promise.all([
        deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200),
        deps.store.set(roomSimKey(claims.roomId), JSON.stringify(simulation), 7200),
        deps.store.del(roomDragKey(claims.roomId)),
      ]);

      return { snapshot: room, simulation, matchOver };
    });

    if (!outcome) return c.json({ error: 'ROOM_BUSY' }, 503);
    if ('error' in outcome) return c.json({ error: outcome.error }, outcome.status);
    await invalidateDoRoom(c.env, deps.store, claims.roomId, c.req.raw);
    return c.json(outcome);
  });

  app.post('/v1/rooms/id/:roomId/drag', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    if (!claims || claims.roomId !== c.req.param('roomId') || claims.role !== 'PLAYER') {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
    }
    const body = (await c.req.json().catch(() => ({}))) as {
      xFp?: number;
      yFp?: number;
      active?: boolean;
    };
    const payload = {
      playerId: claims.sub,
      xFp: body?.xFp ?? 0,
      yFp: body?.yFp ?? 0,
      active: Boolean(body?.active),
      isValid: true,
    };
    await deps.store.set(roomDragKey(claims.roomId), JSON.stringify(payload), 4);
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json({ ok: true });
  });

  app.post('/v1/rooms/id/:roomId/emote', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    if (!claims || claims.roomId !== c.req.param('roomId')) {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
    }
    const body = (await c.req.json().catch(() => ({}))) as { emoteId?: string };
    const payload = {
      id: crypto.randomUUID(),
      playerId: claims.sub,
      emoteId: body?.emoteId ?? '👍',
      ts: Date.now(),
    };
    await deps.store.set(roomEmoteKey(claims.roomId), JSON.stringify(payload), 30);
    await wakeRelayWithEmote(
      c.env,
      deps.store,
      deps.jwtSecret,
      claims.roomId,
      c.req.raw,
      payload
    );
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json({ ok: true });
  });

  app.post('/v1/rooms/id/:roomId/rematch', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    if (!claims || claims.roomId !== c.req.param('roomId') || claims.role !== 'PLAYER') {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
    }

    const result = await withRoomLock(deps.store, claims.roomId, async () => {
      const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
      if (!rawState) return { error: 'ROOM_NOT_FOUND' as const, status: 404 as const };
      const room = JSON.parse(rawState) as RoomSnapshotPayload;
      if (room.phase !== 'FINISHED') {
        return { error: 'REMATCH_NOT_AVAILABLE' as const, status: 409 as const };
      }

      // A rematch needs two present players. Without this check a rematch from
      // a player whose opponent already exited would auto-start a solo board.
      await applyLiveConnectionFlags(deps.store, claims.roomId, room, claims.sub);
      const humans = room.players.filter((p) => !p.isBot);
      if (humans.length < 2 || humans.some((p) => !p.connected)) {
        await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
        return { error: 'OPPONENT_LEFT' as const, status: 409 as const };
      }

      const roundId = crypto.randomUUID();
      const startedAt = Date.now();
      beginMatchStart(room, claims.sub, roundId, startedAt);
      await persistStartTransition(deps.store, claims.roomId, room);
      return {
        snapshot: room,
        alarm: { roundId, atMs: room.autoReadyAtMs ?? startedAt + 9000 },
      };
    });

    if (!result) return c.json({ error: 'ROOM_BUSY' }, 503);
    if ('error' in result) return c.json({ error: result.error }, result.status);
    await invalidateDoRoom(c.env, deps.store, claims.roomId, c.req.raw);
    await setMatchStartAlarm(c.env, deps.store, claims.roomId, c.req.raw, {
      roundId: result.alarm.roundId,
      atMs: result.alarm.atMs,
    });
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json({ snapshot: result.snapshot });
  });

  app.post('/v1/rooms/id/:roomId/leave', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const claims = await getRoomTokenClaims(c, deps.jwtSecret);
    if (!claims || claims.roomId !== c.req.param('roomId')) {
      return c.json({ error: 'INVALID_ROOM_TOKEN' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as { forfeit?: boolean };
    const forfeit = body.forfeit === true;
    let matchOver: MatchOverPayload | null = null;
    let updatedSnapshot: RoomSnapshotPayload | null = null;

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
        // Leaving the READY intro cancels the countdown. Matchmaking rooms have
        // no lobby to fall back to, so there it is a forfeit instead.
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
      } else if (forfeit && room.phase === 'PLAYING') {
        // Explicit leave is a forfeit, not a temporary disconnect. The room
        // becomes FINISHED so the remaining player gets the win immediately.
        const opponent = room.players.find((p) => p.id !== claims.sub && !p.isBot);
        room.phase = 'FINISHED';
        room.activePlayerId = null;
        room.turnDeadlineMs = null;
        room.rejoinDeadlines = {};
        matchOver = {
          winnerId: opponent?.id ?? claims.sub,
          reason: 'OPPONENT_FORFEIT',
        };
        await Promise.all([
          deps.store.set(roomOverKey(claims.roomId), JSON.stringify(matchOver), 7200),
          deps.store.del(roomSimKey(claims.roomId)),
          deps.store.del(roomDragKey(claims.roomId)),
          deps.store.del(roomEmoteKey(claims.roomId)),
        ]);
        const leaver = room.players.find((p) => p.id === claims.sub);
        if (leaver) leaver.connected = false;
      } else if (room.phase === 'FINISHED') {
        // Idempotent retry: the result already exists. Return it so a second
        // tap cannot put the leaver back into a playable board.
        const overRaw = await deps.store.get(roomOverKey(claims.roomId));
        matchOver = overRaw
          ? (JSON.parse(overRaw) as MatchOverPayload)
          : {
              winnerId: room.players.find((p) => p.id !== claims.sub)?.id ?? claims.sub,
              reason: 'OPPONENT_FORFEIT',
            };
      } else {
        const p = room.players.find((pl) => pl.id === claims.sub);
        if (p) p.connected = false;
      }

      await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
      updatedSnapshot = room;
    });

    if (!updatedSnapshot) return c.json({ error: 'ROOM_NOT_FOUND' }, 404);
    await invalidateDoRoom(c.env, deps.store, claims.roomId, c.req.raw);
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    return c.json({ ok: true, matchOver, snapshot: updatedSnapshot });
  });
}
