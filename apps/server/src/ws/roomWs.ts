import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { WebSocket, WebSocketServer } from 'ws';
import { RedisKeys, type KeyValueStore } from '@mrg/database';
import {
  createInitialWorldState,
  placeMagnetAndSimulate,
  validatePlacement,
} from '@mrg/physics';
import {
  PLAYER_COLORS,
  applyStartReady,
  beginMatchStart,
  canUseVariant,
  consumeVariant,
  parseMagnetVariantId,
  type DragPreviewPayload,
  type MatchOverPayload,
  type PlaceMagnetPayload,
  type RoomConfig,
  type RoomSnapshotPayload,
  type TurnSimulationPayload,
  type WsEnvelope,
} from '@mrg/shared';
import { verifyJwt, type RoomTokenClaims } from '../auth/jwt.js';
import { clearStartDeadline, scheduleStartDeadline } from '../start-timer.js';

interface SocketSession {
  ws: WebSocket;
  userId?: string;
  username?: string;
  roomId?: string;
  role?: 'PLAYER' | 'SPECTATOR';
  unsubscribe?: () => Promise<void>;
  lastDragSentMs: number;
}

function sendEnvelope<T>(ws: WebSocket, type: string, payload: T): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  const env: WsEnvelope<T> = { type, ts: Date.now(), payload };
  ws.send(JSON.stringify(env));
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

export function attachRoomWebSocketServer(
  app: FastifyInstance,
  deps: { store: KeyValueStore; jwtSecret: string }
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  app.server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    const session: SocketSession = { ws, lastDragSentMs: 0 };

    ws.on('message', async (raw) => {
      let msg: WsEnvelope<any>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'ROOM_AUTH') {
        const { roomToken } = (msg.payload ?? {}) as { roomToken?: string };
        const claims = roomToken ? verifyJwt<RoomTokenClaims>(roomToken, deps.jwtSecret) : null;
        if (!claims) {
          sendEnvelope(ws, 'ERROR', { code: 'INVALID_ROOM_TOKEN' });
          ws.close();
          return;
        }

        session.userId = claims.sub;
        session.username = claims.username;
        session.roomId = claims.roomId;
        session.role = claims.role;

        // Subscribe this socket to the room's Pub/Sub channel
        if (session.unsubscribe) {
          await session.unsubscribe();
        }
        session.unsubscribe = await deps.store.subscribe(
          RedisKeys.roomPubChannel(claims.roomId),
          (serialized) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(serialized);
            }
          }
        );

        const snapshot = await withRoomLock(deps.store, claims.roomId, async () => {
          const rawState = await deps.store.get(RedisKeys.roomState(claims.roomId));
          if (!rawState) return null;
          const room = JSON.parse(rawState) as RoomSnapshotPayload;

          if (claims.role === 'PLAYER') {
            const existing = room.players.find((p) => p.id === claims.sub);
            if (existing) {
              existing.connected = true;
            } else if (room.players.length < room.config.playerCap) {
              room.players.push({
                id: claims.sub,
                name: claims.username,
                color: PLAYER_COLORS[room.players.length % PLAYER_COLORS.length],
                isBot: false,
                mmr: 1000,
                remainingMagnets: room.config.magnetsPerPlayer,
                connected: true,
                ready: false,
                isHost: room.players.length === 0,
              });
            }
          } else {
            room.spectatorCount += 1;
          }

          await deps.store.set(RedisKeys.roomState(claims.roomId), JSON.stringify(room), 7200);
          return room;
        });

        if (!snapshot) {
          sendEnvelope(ws, 'ERROR', { code: 'ROOM_NOT_FOUND' });
          ws.close();
          return;
        }

        // Send full snapshot to everyone via Pub/Sub so all clients sync roster
        await deps.store.publish(
          RedisKeys.roomPubChannel(claims.roomId),
          JSON.stringify({ type: 'ROOM_SNAPSHOT', ts: Date.now(), payload: snapshot })
        );
        return;
      }

      if (!session.roomId || !session.userId) {
        sendEnvelope(ws, 'ERROR', { code: 'UNAUTHENTICATED' });
        return;
      }

      const roomId = session.roomId;
      const userId = session.userId;

      if (msg.type === 'LOBBY_READY') {
        const { ready } = (msg.payload ?? {}) as { ready: boolean };
        const updated = await withRoomLock(deps.store, roomId, async () => {
          const rawState = await deps.store.get(RedisKeys.roomState(roomId));
          if (!rawState) return null;
          const room = JSON.parse(rawState) as RoomSnapshotPayload;
          if (room.phase !== 'LOBBY') return null;

          const player = room.players.find((p) => p.id === userId);
          if (player) player.ready = Boolean(ready);

          await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
          return room;
        });

        if (updated) {
          await deps.store.publish(
            RedisKeys.roomPubChannel(roomId),
            JSON.stringify({ type: 'ROOM_SNAPSHOT', ts: Date.now(), payload: updated })
          );
        }
        return;
      }

      if (msg.type === 'LOBBY_UPDATE_CONFIG') {
        const patch = (msg.payload ?? {}) as Partial<RoomConfig>;
        const updated = await withRoomLock(deps.store, roomId, async () => {
          const rawState = await deps.store.get(RedisKeys.roomState(roomId));
          if (!rawState) return null;
          const room = JSON.parse(rawState) as RoomSnapshotPayload;
          const player = room.players.find((p) => p.id === userId);
          if (!player?.isHost || room.phase !== 'LOBBY') return null;

          room.config = { ...room.config, ...patch };
          room.worldState = createInitialWorldState(room.config.ropeSize, room.config.surface);
          for (const p of room.players) {
            p.remainingMagnets = room.config.magnetsPerPlayer;
          }
          await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
          return room;
        });

        if (updated) {
          await deps.store.publish(
            RedisKeys.roomPubChannel(roomId),
            JSON.stringify({ type: 'ROOM_SNAPSHOT', ts: Date.now(), payload: updated })
          );
        }
        return;
      }

      if (msg.type === 'LOBBY_START_MATCH') {
        const started = await withRoomLock(deps.store, roomId, async () => {
          const rawState = await deps.store.get(RedisKeys.roomState(roomId));
          if (!rawState) return null;
          const room = JSON.parse(rawState) as RoomSnapshotPayload;
          const player = room.players.find((p) => p.id === userId);
          if (!player?.isHost || room.phase !== 'LOBBY' || room.players.length < 2) return null;

          beginMatchStart(room, userId, randomUUID(), Date.now());
          await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
          return room;
        });

        if (started) {
          scheduleStartDeadline(deps.store, roomId, started.autoReadyAtMs ?? Date.now() + 9000);
          await deps.store.publish(
            RedisKeys.roomPubChannel(roomId),
            JSON.stringify({ type: 'ROOM_SNAPSHOT', ts: Date.now(), payload: started })
          );
        }
        return;
      }

      if (msg.type === 'MATCH_READY') {
        const payload = (msg.payload ?? {}) as { ready?: boolean; startRoundId?: string };
        const outcome = await withRoomLock(deps.store, roomId, async () => {
          const rawState = await deps.store.get(RedisKeys.roomState(roomId));
          if (!rawState) return null;
          const room = JSON.parse(rawState) as RoomSnapshotPayload;
          if (room.phase === 'PLAYING') return { room, started: true };
          if (
            room.phase !== 'STARTING' ||
            !payload.startRoundId ||
            payload.startRoundId !== room.startRoundId
          ) {
            return null;
          }
          const result = applyStartReady(
            room,
            userId,
            payload.ready !== false,
            payload.startRoundId
          );
          if (result === 'IGNORED') return null;
          await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
          return { room, started: result === 'STARTED' };
        });

        if (outcome) {
          if (outcome.started) clearStartDeadline(roomId);
          await deps.store.publish(
            RedisKeys.roomPubChannel(roomId),
            JSON.stringify({ type: 'ROOM_SNAPSHOT', ts: Date.now(), payload: outcome.room })
          );
        }
        return;
      }

      if (msg.type === 'DRAG_PREVIEW') {
        const now = Date.now();
        if (now - session.lastDragSentMs < 45) return; // Max ~20Hz throttle
        session.lastDragSentMs = now;

        const payload = msg.payload as DragPreviewPayload;
        const rawState = await deps.store.get(RedisKeys.roomState(roomId));
        if (!rawState) return;
        const room = JSON.parse(rawState) as RoomSnapshotPayload;
        if (room.phase !== 'PLAYING' || room.activePlayerId !== userId) return;

        const check = validatePlacement(
          room.worldState,
          { x: payload.xFp, y: payload.yFp },
          payload.variantId ?? 'STANDARD'
        );

        await deps.store.publish(
          RedisKeys.roomPubChannel(roomId),
          JSON.stringify({
            type: 'OPPONENT_DRAG_PREVIEW',
            ts: now,
            payload: {
              playerId: userId,
              xFp: payload.xFp,
              yFp: payload.yFp,
              active: Boolean(payload.active),
              isValid: check.valid,
            },
          })
        );
        return;
      }

      if (msg.type === 'PLACE_MAGNET') {
        const payload = msg.payload as PlaceMagnetPayload;
        const outcome = await withRoomLock(deps.store, roomId, async () => {
          const rawState = await deps.store.get(RedisKeys.roomState(roomId));
          if (!rawState) return { error: 'ROOM_NOT_FOUND' as const };
          const room = JSON.parse(rawState) as RoomSnapshotPayload;

          if (room.phase !== 'PLAYING') return { error: 'MATCH_NOT_ACTIVE' as const };
          if (room.activePlayerId !== userId) return { error: 'NOT_YOUR_TURN' as const };
          if (payload.turn !== room.currentTurn) return { error: 'STALE_TURN' as const };

          const variant = parseMagnetVariantId(payload.variantId);
          const check = validatePlacement(
            room.worldState,
            { x: payload.xFp, y: payload.yFp },
            variant
          );
          if (!check.valid) {
            return { error: check.reason ?? 'INVALID_PLACEMENT' };
          }

          const activeIdx = room.players.findIndex((p) => p.id === userId);
          const activePlayer = room.players[activeIdx];
          if (!activePlayer) return { error: 'PLAYER_NOT_IN_ROOM' as const };
          if (!canUseVariant(activePlayer, variant)) {
            return { error: 'VARIANT_UNAVAILABLE' as const };
          }
          consumeVariant(activePlayer, variant);
          activePlayer.remainingMagnets -= 1;

          const simResult = placeMagnetAndSimulate(
            room.worldState,
            userId,
            { x: payload.xFp, y: payload.yFp },
            variant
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

          const simPayload: TurnSimulationPayload = {
            turn: room.currentTurn,
            placedBy: userId,
            placement: { xFp: payload.xFp, yFp: payload.yFp, variantId: variant },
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
            matchOver = {
              winnerId: activePlayer.id,
              reason: 'EMPTY_HAND',
            };
          } else {
            room.currentTurn += 1;
            const nextPlayer = room.players[(activeIdx + 1) % room.players.length];
            room.activePlayerId = nextPlayer.id;
            room.turnDeadlineMs =
              room.config.turnTimerSec > 0 ? Date.now() + room.config.turnTimerSec * 1000 : null;
          }

          await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
          return { room, simPayload, matchOver };
        });

        if (!outcome) {
          sendEnvelope(ws, 'ACTION_REJECTED', { reason: 'LOCK_TIMEOUT' });
          return;
        }
        if ('error' in outcome) {
          sendEnvelope(ws, 'ACTION_REJECTED', { reason: outcome.error });
          return;
        }

        await deps.store.publish(
          RedisKeys.roomPubChannel(roomId),
          JSON.stringify({
            type: 'TURN_SIMULATION',
            ts: Date.now(),
            payload: outcome.simPayload,
          })
        );

        if (outcome.matchOver) {
          await deps.store.publish(
            RedisKeys.roomPubChannel(roomId),
            JSON.stringify({
              type: 'MATCH_OVER',
              ts: Date.now(),
              payload: outcome.matchOver,
            })
          );
        } else {
          await deps.store.publish(
            RedisKeys.roomPubChannel(roomId),
            JSON.stringify({
              type: 'TURN_START',
              ts: Date.now(),
              payload: {
                turn: outcome.room.currentTurn,
                activePlayerId: outcome.room.activePlayerId,
                turnDeadlineMs: outcome.room.turnDeadlineMs,
              },
            })
          );
        }
        return;
      }

      if (msg.type === 'SEND_EMOTE') {
        const { emoteId } = (msg.payload ?? {}) as { emoteId?: string };
        if (!emoteId) return;
        await deps.store.publish(
          RedisKeys.roomPubChannel(roomId),
          JSON.stringify({
            type: 'EMOTE',
            ts: Date.now(),
            payload: {
              id: randomUUID(),
              playerId: userId,
              emoteId: emoteId.slice(0, 16),
              ts: Date.now(),
            },
          })
        );
        return;
      }

      if (msg.type === 'REQUEST_REMATCH') {
        const restarted = await withRoomLock(deps.store, roomId, async () => {
          const rawState = await deps.store.get(RedisKeys.roomState(roomId));
          if (!rawState) return null;
          const room = JSON.parse(rawState) as RoomSnapshotPayload;
          if (room.phase !== 'FINISHED') return null;

          room.phase = 'PLAYING';
          room.currentTurn = 1;
          room.activePlayerId = room.players[0]?.id ?? null;
          room.turnDeadlineMs =
            room.config.turnTimerSec > 0 ? Date.now() + room.config.turnTimerSec * 1000 : null;
          room.worldState = createInitialWorldState(room.config.ropeSize, room.config.surface);
          for (const p of room.players) {
            p.remainingMagnets = room.config.magnetsPerPlayer;
          }

          await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
          return room;
        });

        if (restarted) {
          await deps.store.publish(
            RedisKeys.roomPubChannel(roomId),
            JSON.stringify({ type: 'ROOM_SNAPSHOT', ts: Date.now(), payload: restarted })
          );
        }
      }
    });

    ws.on('close', async () => {
      if (session.unsubscribe) {
        await session.unsubscribe();
      }
      if (session.roomId && session.userId && session.role === 'PLAYER') {
        const roomId = session.roomId;
        const userId = session.userId;
        await withRoomLock(deps.store, roomId, async () => {
          const rawState = await deps.store.get(RedisKeys.roomState(roomId));
          if (!rawState) return;
          const room = JSON.parse(rawState) as RoomSnapshotPayload;
          const player = room.players.find((p) => p.id === userId);
          if (player) {
            player.connected = false;
            await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200);
          }
        });

        await deps.store.publish(
          RedisKeys.roomPubChannel(roomId),
          JSON.stringify({
            type: 'PLAYER_CONNECTION_STATUS',
            ts: Date.now(),
            payload: {
              playerId: userId,
              status: 'DISCONNECTED',
              graceDeadlineMs: Date.now() + 45_000,
            },
          })
        );
      }
    });
  });

  return wss;
}
