import { DurableObject } from 'cloudflare:workers';
import { RedisKeys } from '@mrg/database/keys';
import type { WorkerKeyValueStore } from '@mrg/database/worker';
import {
  pickAutoDropPoint,
  placeMagnetAndSimulate,
  validatePlacement,
  type MagnetVariantId,
} from '@mrg/physics';
import {
  canUseVariant,
  computeSyncStateHash,
  consumeVariant,
  enforceStartDeadline,
  type MatchOverPayload,
  type RoomSnapshotPayload,
  type TurnSimulationPayload,
} from '@mrg/shared';
import { getRuntimeDeps, type Env } from './env.js';
import { verifyJwt, type RoomTokenClaims } from './jwt.js';

const FALLBACK_JWT_SECRET = 'dev-change-this-secret-in-production';
const FALLBACK_WS_ORIGIN = 'https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev';
const DRAG_MIN_INTERVAL_MS = 40;
const EMOTE_MIN_INTERVAL_MS = 300;
const ROOM_CACHE_MS = 5000;
const MAX_RESUME_FRAMES = 80;
const ROOM_SIM_KEY_PREFIX = 'room:sim:';
const ROOM_DRAG_KEY_PREFIX = 'room:drag:';
const ROOM_OVER_KEY_PREFIX = 'room:over:';
const ROOM_EMOTE_KEY_PREFIX = 'room:emote:';
const MAGNET_VARIANTS: MagnetVariantId[] = [
  'STANDARD',
  'HEAVY_PULL',
  'REPULSOR',
  'MINI_LOW_PULL',
];

const roomSimKey = (roomId: string) => `${ROOM_SIM_KEY_PREFIX}${roomId}`;
const roomDragKey = (roomId: string) => `${ROOM_DRAG_KEY_PREFIX}${roomId}`;
const roomOverKey = (roomId: string) => `${ROOM_OVER_KEY_PREFIX}${roomId}`;
const roomEmoteKey = (roomId: string) => `${ROOM_EMOTE_KEY_PREFIX}${roomId}`;
const roomHeartbeatKey = (roomId: string, userId: string) => `room:hb:${roomId}:${userId}`;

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
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return null;
}

function parseVariant(value: unknown): MagnetVariantId {
  return typeof value === 'string' && MAGNET_VARIANTS.includes(value as MagnetVariantId)
    ? (value as MagnetVariantId)
    : 'STANDARD';
}

type SocketRole = 'PLAYER' | 'SPECTATOR' | 'ANON';

interface SessionAttachment {
  roomId: string;
  sessionId?: string;
  userId: string;
  username?: string;
  role: SocketRole;
  authenticated: boolean;
  legacy: boolean;
  region: string | null;
  joinedAt: number;
  lastSeq: number;
  lastDragAt: number;
  lastEmoteAt: number;
}

interface ClientMessage {
  type: string;
  ts?: number;
  seq?: number;
  payload?: Record<string, any>;
}

interface CfRegion {
  country?: string;
  region?: string;
  city?: string;
  continent?: string;
}

interface RelayFrame {
  seq: number;
  type: string;
  payload: unknown;
}

interface ResumeState {
  userId: string;
  lastSeq: number;
  lastSeen: number;
}

interface StartAlarm {
  roomId: string;
  roundId: string;
  atMs: number;
}

interface TurnAlarm {
  roomId: string;
  turn: number;
  atMs: number;
}

function toFixedPoint(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

function getRegionFromRequest(request: Request): string | null {
  const cf = (request as Request & { cf?: CfRegion }).cf;
  if (!cf) return null;
  const parts = [cf.country, cf.region, cf.city].filter(Boolean);
  return parts.length > 0 ? parts.join('/') : cf.continent ?? null;
}

/**
 * Authoritative per-room Durable Object.
 *
 * Phase 1 scope:
 * - authenticates sockets with the signed room token
 * - binds each socket to userId/roomId using tags + serialized attachments
 * - restores sessions after hibernation
 * - serializes all room messages through the DO event loop
 * - rejects stale turns and cross-user spoofing
 * - broadcasts drag/wakeup frames without trusting client-supplied game state
 *
 * REST remains the durable room-state owner until Phase 2 moves placements
 * onto WebSocket input frames.
 */
export class MatchDO extends DurableObject<Env> {
  private roomId: string | null = null;
  private originUrl: string | null = null;
  private sessions = new Map<WebSocket, SessionAttachment>();
  private seq = 0;
  private stateLoaded = false;
  private cachedRoom: RoomSnapshotPayload | null = null;
  private roomLoadedAt = 0;
  private frameLog: RelayFrame[] = [];
  private resumeState = new Map<string, ResumeState>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    try {
      for (const ws of this.ctx.getWebSockets()) {
        const attachment = ws.deserializeAttachment() as SessionAttachment | null;
        if (!attachment?.roomId) continue;
        this.roomId ??= attachment.roomId;
        this.sessions.set(ws, attachment);
      }
    } catch {
      // A fresh DO has no hibernated sockets yet.
    }

    try {
      this.ctx.setWebSocketAutoResponse(
        new (globalThis as any).WebSocketRequestResponsePair('ping', 'pong')
      );
    } catch {
      // Older runtimes may not expose the auto-response helper.
    }
  }

  async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const alarmMatch = url.pathname.match(
        /^\/internal\/rooms\/([a-zA-Z0-9_-]{4,64})\/start-alarm$/
      );
      if (alarmMatch && request.method === 'POST') {
        return await this.handleStartAlarmRequest(request, alarmMatch[1]);
      }

      const emoteMatch = url.pathname.match(
        /^\/internal\/rooms\/([a-zA-Z0-9_-]{4,64})\/external-emote$/
      );
      if (emoteMatch && request.method === 'POST') {
        return await this.handleExternalEmoteRequest(request, emoteMatch[1]);
      }

      const stateMatch = url.pathname.match(
        /^\/internal\/rooms\/([a-zA-Z0-9_-]{4,64})\/state$/
      );
      if (stateMatch && request.method === 'GET') {
        this.roomId = stateMatch[1];
        const room = await this.getRoomSnapshot(true);
        if (!room || room.phase !== 'PLAYING') {
          return new Response(null, { status: 204 });
        }
        const sim = (await this.ctx.storage.get<TurnSimulationPayload>('activeSim')) ?? null;
        return new Response(JSON.stringify({ snapshot: room, lastSimulation: sim }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const invalidateMatch = url.pathname.match(
        /^\/internal\/rooms\/([a-zA-Z0-9_-]{4,64})\/invalidate$/
      );
      if (invalidateMatch && request.method === 'POST') {
        this.cachedRoom = null;
        this.roomLoadedAt = 0;
        await Promise.all([
          this.ctx.storage.delete('activeRoom'),
          this.ctx.storage.delete('activeSim'),
        ]);
        return new Response('OK', { status: 200 });
      }

      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }

      const match = url.pathname.match(/^\/ws\/([a-zA-Z0-9_-]{4,64})$/);
      if (!match) {
        return new Response('Invalid room id', { status: 400 });
      }

      this.roomId = match[1];
      const region = getRegionFromRequest(request);
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];

      const session: SessionAttachment = {
        roomId: this.roomId,
        userId: url.searchParams.get('userId') ?? 'anon',
        role: 'ANON',
        authenticated: false,
        legacy: true,
        region,
        joinedAt: Date.now(),
        lastSeq: 0,
        lastDragAt: 0,
        lastEmoteAt: 0,
      };

      // Tag by roomId only. Identity comes from the verified attachment after
      // ROOM_AUTH succeeds; tags set at accept time cannot be changed later.
      this.ctx.acceptWebSocket(server, [this.roomId]);
      server.serializeAttachment(session);
      this.sessions.set(server, session);

      this.ctx.waitUntil(this.ctx.storage.put('origin', url.origin));

      return new Response(null, { status: 101, webSocket: client });
    } catch (error) {
      console.error('MatchDO upgrade failed', error);
      return new Response('MatchDO internal error', { status: 500 });
    }
  }

  private async handleStartAlarmRequest(request: Request, roomId: string): Promise<Response> {
    const deps = getRuntimeDeps(this.env, request.url);
    if (request.headers.get('x-internal-secret') !== deps.jwtSecret) {
      return new Response('FORBIDDEN', { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      roundId?: string;
      atMs?: number | null;
    };
    this.roomId = roomId;

    if (body.atMs === null || !body.roundId) {
      await this.ctx.storage.delete('startAlarm');
      await this.ctx.storage.deleteAlarm();
      return new Response(null, { status: 204 });
    }

    const atMs = Number(body.atMs);
    if (!Number.isFinite(atMs) || !body.roundId) {
      return new Response('INVALID_ALARM', { status: 400 });
    }

    const alarm: StartAlarm = { roomId, roundId: body.roundId, atMs };
    await this.ctx.storage.put('startAlarm', alarm);
    await this.ctx.storage.setAlarm(new Date(atMs));
    return new Response(null, { status: 204 });
  }

  private async handleExternalEmoteRequest(request: Request, roomId: string): Promise<Response> {
    const deps = getRuntimeDeps(this.env, request.url);
    if (request.headers.get('x-internal-secret') !== deps.jwtSecret) {
      return new Response('FORBIDDEN', { status: 403 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      id?: unknown;
      playerId?: unknown;
      emoteId?: unknown;
      ts?: unknown;
    };
    if (
      typeof body.id !== 'string' ||
      typeof body.playerId !== 'string' ||
      typeof body.emoteId !== 'string' ||
      typeof body.ts !== 'number'
    ) {
      return new Response('INVALID_EMOTE', { status: 400 });
    }

    this.roomId = roomId;
    const seq = await this.nextSeq();
    this.broadcast(
      'EMOTE',
      {
        id: body.id,
        playerId: body.playerId,
        emoteId: body.emoteId,
        seq,
        serverTs: body.ts,
      },
      undefined,
      seq
    );
    return new Response(null, { status: 204 });
  }

  /** Durable Object alarm: guarantees the READY countdown ends in background tabs, and auto-drops on turn timeout. */
  async alarm(): Promise<void> {
    const startAlarm = await this.ctx.storage.get<StartAlarm>('startAlarm');
    if (startAlarm) {
      const alarm = startAlarm;
      const now = Date.now();
      if (now < alarm.atMs - 1000) {
        await this.ctx.storage.setAlarm(new Date(alarm.atMs));
        return;
      }
      await this.ctx.storage.delete('startAlarm');
      this.roomId = alarm.roomId;

      const deps = getRuntimeDeps(this.env, await this.getOrigin());
      let completed: RoomSnapshotPayload | null = null;
      await withRoomLock(deps.store, alarm.roomId, async () => {
        const raw = await deps.store.get(RedisKeys.roomState(alarm.roomId));
        if (!raw) return;
        const room = JSON.parse(raw) as RoomSnapshotPayload;
        if (room.phase !== 'STARTING' || room.startRoundId !== alarm.roundId) return;
        if (!enforceStartDeadline(room, Date.now())) return;

        await Promise.all([
          deps.store.set(RedisKeys.roomState(alarm.roomId), JSON.stringify(room), 7200),
          deps.store.del(roomSimKey(alarm.roomId)),
          deps.store.del(roomDragKey(alarm.roomId)),
          deps.store.del(roomEmoteKey(alarm.roomId)),
          deps.store.del(roomOverKey(alarm.roomId)),
        ]);
        completed = room;
      });

      if (completed) {
        const startedRoom = completed as RoomSnapshotPayload;
        this.cachedRoom = startedRoom;
        this.roomLoadedAt = Date.now();
        if (startedRoom.phase === 'PLAYING') {
          await Promise.all([
            this.ctx.storage.put('activeRoom', startedRoom),
            this.ctx.storage.delete('activeSim'),
          ]);
        }
        const seq = await this.nextSeq();
        this.broadcast('MATCH_UPDATE', { snapshot: startedRoom }, undefined, seq);
        if (startedRoom.phase === 'PLAYING' && startedRoom.turnDeadlineMs !== null) {
          const nextAlarm: TurnAlarm = {
            roomId: alarm.roomId,
            turn: startedRoom.currentTurn,
            atMs: startedRoom.turnDeadlineMs,
          };
          await this.ctx.storage.put('turnAlarm', nextAlarm);
          await this.ctx.storage.setAlarm(new Date(nextAlarm.atMs));
        }
      }
      return;
    }

    const turnAlarm = await this.ctx.storage.get<TurnAlarm>('turnAlarm');
    if (!turnAlarm) return;

    const now = Date.now();
    if (now < turnAlarm.atMs - 250) {
      await this.ctx.storage.setAlarm(new Date(turnAlarm.atMs));
      return;
    }
    await this.ctx.storage.delete('turnAlarm');
    this.roomId = turnAlarm.roomId;

    const deps = getRuntimeDeps(this.env, await this.getOrigin());
    let autoPlayerId: string | null = null;
    let autoOutcome: {
      room: RoomSnapshotPayload;
      simulation: TurnSimulationPayload | null;
      matchOver: MatchOverPayload | null;
    } | null = null;

    const room = await this.getRoomSnapshot(true);
    if (
      room &&
      room.phase === 'PLAYING' &&
      room.currentTurn === turnAlarm.turn &&
      room.turnDeadlineMs !== null &&
      Date.now() >= room.turnDeadlineMs
    ) {
      const curIdx = Math.max(0, room.players.findIndex((p) => p.id === room.activePlayerId));
      const activePlayer = room.players[curIdx];
      autoPlayerId = activePlayer?.id ?? room.activePlayerId ?? null;
      const seed = (room.currentTurn + 1) * 2654435761 + room.worldState.magnets.length * 1013904223;
      const autoPoint = activePlayer
        ? pickAutoDropPoint(room.worldState, seed, 'STANDARD')
        : null;

      let simulation: TurnSimulationPayload | null = null;
      let matchOver: MatchOverPayload | null = null;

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

        simulation = {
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

        if (activePlayer.remainingMagnets <= 0) {
          activePlayer.remainingMagnets = 0;
          room.phase = 'FINISHED';
          room.activePlayerId = null;
          room.turnDeadlineMs = null;
          room.rejoinDeadlines = {};
          matchOver = { winnerId: activePlayer.id, reason: 'EMPTY_HAND' };
        }
      }

      if (!matchOver) {
        const nextPlayer = room.players[(curIdx + 1) % room.players.length];
        room.currentTurn += 1;
        room.activePlayerId = nextPlayer.id;
        room.turnDeadlineMs = this.isPlayerWsConnected(nextPlayer.id)
          ? room.config.turnTimerSec > 0
            ? Date.now() + room.config.turnTimerSec * 1000
            : null
          : await nextTurnDeadlineMs(
              deps.store,
              turnAlarm.roomId,
              room,
              nextPlayer.id,
              activePlayer?.id
            );
      }

      await this.persistPlayingOrFlush(deps.store, turnAlarm.roomId, room, simulation, matchOver);
      autoOutcome = { room, simulation, matchOver };
    }

    if (autoOutcome) {
      const outcome = autoOutcome as {
        room: RoomSnapshotPayload;
        simulation: TurnSimulationPayload | null;
        matchOver: MatchOverPayload | null;
      };
      this.cachedRoom = outcome.room;
      this.roomLoadedAt = Date.now();
      await deps.store.del(roomDragKey(turnAlarm.roomId)).catch(() => {});
      if (autoPlayerId) {
        const clearSeq = await this.nextSeq();
        this.broadcast(
          'DRAG_PREVIEW',
          { playerId: autoPlayerId, xFp: 0, yFp: 0, active: false, turn: turnAlarm.turn },
          undefined,
          clearSeq
        );
      }
      const seq = await this.nextSeq();
      this.broadcast(
        'MATCH_UPDATE',
        {
          snapshot: outcome.room,
          ...(outcome.simulation ? { lastSimulation: outcome.simulation } : {}),
          ...(outcome.matchOver ? { matchOver: outcome.matchOver } : {}),
        },
        undefined,
        seq
      );
      if (outcome.room.phase === 'PLAYING' && outcome.room.turnDeadlineMs !== null) {
        const nextAlarm: TurnAlarm = {
          roomId: turnAlarm.roomId,
          turn: outcome.room.currentTurn,
          atMs: outcome.room.turnDeadlineMs,
        };
        await this.ctx.storage.put('turnAlarm', nextAlarm);
        await this.ctx.storage.setAlarm(new Date(nextAlarm.atMs));
      }
    }
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;

    let msg: ClientMessage;
    try {
      msg = JSON.parse(message) as ClientMessage;
    } catch {
      return;
    }

    const session = this.getSession(ws);
    if (!session) return;

    await this.ensureStateLoaded();

    switch (msg.type) {
      case 'ROOM_AUTH':
      case 'HELLO':
        await this.handleAuth(ws, session, msg);
        return;
      case 'PING':
        this.send(ws, 'PONG', {
          sentAt: msg.payload?.sentAt ?? msg.ts ?? Date.now(),
          serverTs: Date.now(),
        });
        return;
      case 'DRAG_PREVIEW':
        await this.handleDrag(ws, session, msg);
        return;
      case 'SYNC_STATE':
      case 'SYNC_WAKEUP':
        await this.handleSyncWakeup(ws, session);
        return;
      case 'PLACE_MAGNET':
        await this.handlePlace(ws, session, msg);
        return;
      case 'SEND_EMOTE':
        await this.handleEmote(ws, session, msg);
        return;
      case 'RTC_OFFER':
      case 'RTC_ANSWER':
      case 'RTC_ICE':
        this.handleRtcSignal(ws, session, msg);
        return;
      default:
        this.reject(ws, 'UNKNOWN_MESSAGE_TYPE');
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    const session = this.getSession(ws);
    if (session?.sessionId) {
      const prior = this.resumeState.get(session.sessionId);
      if (prior) prior.lastSeq = Math.max(prior.lastSeq, this.seq);
    }
    this.sessions.delete(ws);
    try {
      ws.close(code, reason);
    } catch {
      // Already closed.
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.sessions.delete(ws);
  }

  private getSession(ws: WebSocket): SessionAttachment | null {
    let session = this.sessions.get(ws);
    if (!session) {
      const attachment = ws.deserializeAttachment() as SessionAttachment | null;
      if (attachment?.roomId) {
        session = attachment;
        this.sessions.set(ws, session);
      }
    }
    return session ?? null;
  }

  private async ensureStateLoaded(): Promise<void> {
    if (this.stateLoaded) return;
    const [storedSeq, storedOrigin] = await Promise.all([
      this.ctx.storage.get<number>('seq'),
      this.ctx.storage.get<string>('origin'),
    ]);
    if (typeof storedSeq === 'number') this.seq = storedSeq;
    if (storedOrigin) this.originUrl = storedOrigin;
    this.stateLoaded = true;
  }

  private async nextSeq(): Promise<number> {
    await this.ensureStateLoaded();
    this.seq += 1;
    await this.ctx.storage.put('seq', this.seq);
    return this.seq;
  }

  private async getOrigin(): Promise<string> {
    if (!this.originUrl) {
      this.originUrl =
        (await this.ctx.storage.get<string>('origin')) ?? FALLBACK_WS_ORIGIN;
    }
    return this.originUrl;
  }

  private isPlayerWsConnected(playerId: string): boolean {
    for (const sock of this.ctx.getWebSockets()) {
      const s = this.getSession(sock);
      if (s?.authenticated && s.userId === playerId) return true;
    }
    return false;
  }

  private async persistPlayingOrFlush(
    store: WorkerKeyValueStore,
    roomId: string,
    room: RoomSnapshotPayload,
    simulation: TurnSimulationPayload | null,
    matchOver: MatchOverPayload | null
  ): Promise<void> {
    this.cachedRoom = room;
    this.roomLoadedAt = Date.now();
    if (room.phase === 'PLAYING') {
      await this.ctx.storage.put('activeRoom', room);
      if (simulation) {
        await this.ctx.storage.put('activeSim', simulation);
      }
      return;
    }

    await Promise.all([
      this.ctx.storage.delete('activeRoom'),
      this.ctx.storage.delete('activeSim'),
      store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200),
      ...(simulation ? [store.set(roomSimKey(roomId), JSON.stringify(simulation), 7200)] : []),
      ...(matchOver ? [store.set(roomOverKey(roomId), JSON.stringify(matchOver), 7200)] : []),
      store.del(roomDragKey(roomId)),
    ]);
  }

  private handleRtcSignal(
    ws: WebSocket,
    session: SessionAttachment,
    msg: ClientMessage
  ): void {
    if (!session.authenticated) {
      this.reject(ws, 'UNAUTHENTICATED');
      return;
    }
    this.broadcast(
      msg.type,
      {
        fromUserId: session.userId,
        signal: msg.payload ?? {},
      },
      ws
    );
  }

  private async getRoomSnapshot(preferDoStorage = false): Promise<RoomSnapshotPayload | null> {
    if (!this.roomId) return null;
    if (this.cachedRoom && (this.cachedRoom.phase === 'PLAYING' || Date.now() - this.roomLoadedAt < ROOM_CACHE_MS)) {
      return this.cachedRoom;
    }

    if (preferDoStorage || !this.cachedRoom) {
      const stored = await this.ctx.storage.get<RoomSnapshotPayload>('activeRoom');
      if (stored && stored.phase === 'PLAYING') {
        this.cachedRoom = stored;
        this.roomLoadedAt = Date.now();
        return stored;
      }
    }

    try {
      const deps = getRuntimeDeps(this.env, await this.getOrigin());
      const raw = await deps.store.get(RedisKeys.roomState(this.roomId));
      if (!raw) return this.cachedRoom;
      this.cachedRoom = JSON.parse(raw) as RoomSnapshotPayload;
      this.roomLoadedAt = Date.now();
      if (this.cachedRoom.phase === 'PLAYING') {
        await this.ctx.storage.put('activeRoom', this.cachedRoom);
      }
      return this.cachedRoom;
    } catch {
      return this.cachedRoom;
    }
  }

  private async handleAuth(
    ws: WebSocket,
    session: SessionAttachment,
    msg: ClientMessage
  ): Promise<void> {
    const roomToken = msg.payload?.roomToken ?? msg.payload?.token;
    if (typeof roomToken !== 'string' || roomToken.length === 0) {
      this.reject(ws, 'ROOM_TOKEN_REQUIRED');
      return;
    }

    const claims = await verifyJwt<RoomTokenClaims>(
      roomToken,
      this.env.JWT_SECRET ?? FALLBACK_JWT_SECRET
    );

    if (!claims || claims.roomId !== this.roomId) {
      this.reject(ws, 'INVALID_ROOM_TOKEN');
      return;
    }
    if (claims.role !== 'PLAYER' && claims.role !== 'SPECTATOR') {
      this.reject(ws, 'INVALID_ROOM_ROLE');
      return;
    }

    const requestedSessionId =
      typeof msg.payload?.sessionId === 'string' && msg.payload.sessionId.length > 0
        ? msg.payload.sessionId.slice(0, 96)
        : `room-${claims.sub}`;
    const prior = this.resumeState.get(requestedSessionId);
    const canResume = prior?.userId === claims.sub;
    const claimedSeq = Number(msg.payload?.lastSeq);
    const requestedSeq = Number.isFinite(claimedSeq)
      ? Math.max(0, Math.floor(claimedSeq))
      : 0;
    const resumeFromSeq = Math.min(
      requestedSeq,
      canResume && prior ? prior.lastSeq : this.seq,
      this.seq
    );

    const updated: SessionAttachment = {
      ...session,
      sessionId: requestedSessionId,
      userId: claims.sub,
      username: claims.username,
      role: claims.role,
      authenticated: true,
      legacy: false,
      lastSeq: Math.max(session.lastSeq, resumeFromSeq),
    };

    ws.serializeAttachment(updated);
    this.sessions.set(ws, updated);
    this.resumeState.set(requestedSessionId, {
      userId: claims.sub,
      lastSeq: this.seq,
      lastSeen: Date.now(),
    });

    const snapshot = await this.getRoomSnapshot();
    const clientSentAt =
      typeof msg.payload?.sentAt === 'number' ? msg.payload.sentAt : msg.ts ?? Date.now();
    this.send(
      ws,
      'WELCOME',
      {
        sentAt: clientSentAt,
        serverNow: Date.now(),
        sessionId: requestedSessionId,
        resumed: canResume && resumeFromSeq > 0,
        resumeFromSeq,
      },
      this.seq
    );

    await this.sendResume(ws, requestedSessionId, resumeFromSeq, snapshot);
  }

  private async handleDrag(
    ws: WebSocket,
    session: SessionAttachment,
    msg: ClientMessage
  ): Promise<void> {
    if (!session.authenticated && !session.legacy) {
      this.reject(ws, 'AUTH_REQUIRED');
      return;
    }
    if (session.authenticated && session.role !== 'PLAYER') {
      this.reject(ws, 'SPECTATOR_CANNOT_DRAG');
      return;
    }

    const payload = msg.payload ?? {};
    const claimedPlayerId =
      typeof payload.playerId === 'string' ? payload.playerId : null;

    if (
      session.authenticated &&
      claimedPlayerId &&
      claimedPlayerId !== session.userId
    ) {
      this.reject(ws, 'IDENTITY_MISMATCH');
      return;
    }

    // Legacy sockets keep the query userId; authenticated sockets are bound
    // to the signed room-token subject. Never trust payload.playerId here.
    const playerId = session.userId;

    const now = Date.now();
    if (now - session.lastDragAt < DRAG_MIN_INTERVAL_MS) return;
    session.lastDragAt = now;

    const turn = typeof payload.turn === 'number' ? payload.turn : null;
    if (turn !== null) {
      const room = await this.getRoomSnapshot();
      if (room && room.phase !== 'PLAYING') {
        this.reject(ws, 'MATCH_NOT_ACTIVE');
        return;
      }
      if (room && turn < room.currentTurn) {
        this.reject(ws, 'STALE_TURN');
        return;
      }
      if (
        room &&
        session.authenticated &&
        payload.active !== false &&
        room.activePlayerId !== session.userId
      ) {
        this.reject(ws, 'NOT_YOUR_TURN');
        return;
      }
    }

    const seq = await this.nextSeq();
    session.lastSeq = seq;
    ws.serializeAttachment(session);

    this.broadcast(
      'DRAG_PREVIEW',
      {
        playerId,
        xFp: toFixedPoint(payload.xFp),
        yFp: toFixedPoint(payload.yFp),
        active: Boolean(payload.active),
        turn,
      },
      ws,
      seq
    );
  }

  private async handleSyncWakeup(
    ws: WebSocket,
    session: SessionAttachment
  ): Promise<void> {
    if (!session.authenticated && !session.legacy) {
      this.reject(ws, 'AUTH_REQUIRED');
      return;
    }

    // Client-supplied SYNC_STATE is deliberately not trusted. Phase 2 will
    // replace it with server-generated SIM_RESULT frames. For now we only
    // wake peers so they re-read the authoritative REST snapshot.
    const seq = await this.nextSeq();
    this.broadcast(
      'SYNC_WAKEUP',
      { seq, serverTs: Date.now(), reason: 'SNAPSHOT_AVAILABLE' },
      ws,
      seq
    );
  }

  private async handlePlace(
    ws: WebSocket,
    session: SessionAttachment,
    msg: ClientMessage
  ): Promise<void> {
    if (!session.authenticated) {
      this.reject(ws, 'AUTH_REQUIRED');
      return;
    }
    if (session.role !== 'PLAYER') {
      this.reject(ws, 'SPECTATOR_CANNOT_PLACE');
      return;
    }
    if (!this.roomId) {
      this.reject(ws, 'ROOM_STATE_UNAVAILABLE');
      return;
    }

    const payload = msg.payload ?? {};
    const { turn, xFp, yFp } = payload;
    if (
      typeof turn !== 'number' ||
      typeof xFp !== 'number' ||
      typeof yFp !== 'number' ||
      !Number.isFinite(turn) ||
      !Number.isFinite(xFp) ||
      !Number.isFinite(yFp)
    ) {
      this.reject(ws, 'INVALID_PAYLOAD');
      return;
    }

    const variantId = parseVariant(payload.variantId);
    const deps = getRuntimeDeps(this.env, await this.getOrigin());
    const roomId = this.roomId;

    // Input-first broadcast: peers can start the deterministic animation
    // before the authoritative simulation and persistence below finish.
    // This is advisory only - the locked section still decides the result.
    const preStateHash =
      typeof payload.preStateHash === 'string' && payload.preStateHash.length > 0
        ? payload.preStateHash.slice(0, 16)
        : null;
    let inputBroadcast = false;
    if (preStateHash) {
      const cached = this.cachedRoom;
      const inputLooksValid =
        cached &&
        cached.phase === 'PLAYING' &&
        cached.activePlayerId === session.userId &&
        turn === cached.currentTurn;
      if (inputLooksValid) {
        const inputSeq = await this.nextSeq();
        this.broadcast(
          'INPUT_ACCEPTED',
          {
            turn,
            playerId: session.userId,
            xFp,
            yFp,
            variantId,
            preStateHash,
            serverTs: Date.now(),
          },
          undefined,
          inputSeq
        );
        inputBroadcast = true;
      }
    }

    const outcome = await (async () => {
      const room = await this.getRoomSnapshot(true);
      if (!room) return { error: 'ROOM_NOT_FOUND' as const, status: 404 as const };

      if (room.phase !== 'PLAYING') {
        return { error: 'MATCH_NOT_ACTIVE' as const, status: 400 as const };
      }
      if (room.activePlayerId !== session.userId) {
        return { error: 'NOT_YOUR_TURN' as const, status: 403 as const };
      }
      if (turn !== room.currentTurn) {
        return { error: 'STALE_TURN' as const, status: 409 as const };
      }

      const check = validatePlacement(room.worldState, { x: xFp, y: yFp }, variantId);
      if (!check.valid) {
        const reason = check.reason ?? 'INVALID_PLACEMENT';
        return { error: reason, status: 400 as const };
      }

      const activeIdx = room.players.findIndex((p) => p.id === session.userId);
      if (activeIdx < 0) {
        return { error: 'PLAYER_NOT_IN_ROOM' as const, status: 403 as const };
      }
      const activePlayer = room.players[activeIdx];
      if (!canUseVariant(activePlayer, variantId)) {
        return { error: 'VARIANT_UNAVAILABLE' as const, status: 400 as const };
      }
      consumeVariant(activePlayer, variantId);
      activePlayer.remainingMagnets -= 1;

      const simResult = placeMagnetAndSimulate(
        room.worldState,
        session.userId,
        { x: xFp, y: yFp },
        variantId
      );

      let pickedUpCount = 0;
      for (const cluster of simResult.snappedClusters) {
        pickedUpCount += cluster.length;
      }
      activePlayer.remainingMagnets += pickedUpCount;

      const updatedCounts: Record<string, number> = {};
      for (const player of room.players) {
        updatedCounts[player.id] = player.remainingMagnets;
      }

      const simulation: TurnSimulationPayload = {
        turn: room.currentTurn,
        placedBy: session.userId,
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
      } else {
        room.currentTurn += 1;
        const nextPlayer = room.players[(activeIdx + 1) % room.players.length];
        room.activePlayerId = nextPlayer.id;
        room.turnDeadlineMs = this.isPlayerWsConnected(nextPlayer.id)
          ? room.config.turnTimerSec > 0
            ? Date.now() + room.config.turnTimerSec * 1000
            : null
          : await nextTurnDeadlineMs(
              deps.store,
              roomId,
              room,
              nextPlayer.id,
              session.userId
            );
      }

      await this.persistPlayingOrFlush(deps.store, roomId, room, simulation, matchOver);

      if (room.phase === 'PLAYING' && room.turnDeadlineMs !== null) {
        const nextAlarm: TurnAlarm = {
          roomId,
          turn: room.currentTurn,
          atMs: room.turnDeadlineMs,
        };
        await this.ctx.storage.put('turnAlarm', nextAlarm);
        await this.ctx.storage.setAlarm(new Date(nextAlarm.atMs));
      } else {
        await this.ctx.storage.delete('turnAlarm');
      }

      return { room, simulation, matchOver };
    })();

    if (!outcome) {
      this.reject(ws, 'ROOM_BUSY');
      return;
    }
    if ('error' in outcome) {
      const reason = String(outcome.error ?? 'ACTION_FAILED');
      if (inputBroadcast) {
        const rejectSeq = await this.nextSeq();
        this.broadcast(
          'INPUT_REJECTED',
          { turn, playerId: session.userId, reason },
          undefined,
          rejectSeq
        );
      }
      this.reject(ws, reason);
      return;
    }

    this.cachedRoom = outcome.room;
    this.roomLoadedAt = Date.now();
    await deps.store.del(roomDragKey(roomId)).catch(() => {});
    const clearSeq = await this.nextSeq();
    this.broadcast(
      'DRAG_PREVIEW',
      { playerId: session.userId, xFp: 0, yFp: 0, active: false, turn },
      undefined,
      clearSeq
    );
    const seq = await this.nextSeq();
    this.broadcast(
      'MATCH_UPDATE',
      {
        snapshot: outcome.room,
        simulation: outcome.simulation,
        matchOver: outcome.matchOver,
      },
      undefined,
      seq
    );
  }

  private async handleEmote(
    ws: WebSocket,
    session: SessionAttachment,
    msg: ClientMessage
  ): Promise<void> {
    if (!session.authenticated) {
      this.reject(ws, 'AUTH_REQUIRED');
      return;
    }

    const now = Date.now();
    if (now - session.lastEmoteAt < EMOTE_MIN_INTERVAL_MS) return;
    session.lastEmoteAt = now;

    const seq = await this.nextSeq();
    ws.serializeAttachment(session);

    const payload = {
      id: crypto.randomUUID(),
      playerId: session.userId,
      emoteId: typeof msg.payload?.emoteId === 'string' ? msg.payload.emoteId : '👍',
      ts: now,
    };

    this.broadcast(
      'EMOTE',
      {
        ...payload,
        seq,
        serverTs: now,
      },
      ws,
      seq
    );

    // Persist the same emote for REST pollers (clients without an open relay)
    // so both transports see one emote with one id.
    const roomId = this.roomId;
    if (roomId) {
      try {
        const deps = getRuntimeDeps(this.env, await this.getOrigin());
        this.ctx.waitUntil(
          deps.store.set(roomEmoteKey(roomId), JSON.stringify(payload), 30)
        );
      } catch {
        // Best-effort; the relay broadcast already delivered to live sockets.
      }
    }
  }

  private send(ws: WebSocket, type: string, payload: unknown, seq?: number): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(
        JSON.stringify({
          type,
          ts: Date.now(),
          ...(seq === undefined ? {} : { seq }),
          payload,
        })
      );
      if (seq !== undefined) {
        const session = this.getSession(ws);
        if (session?.sessionId) {
          const prior = this.resumeState.get(session.sessionId);
          if (prior) prior.lastSeq = Math.max(prior.lastSeq, seq);
        }
      }
    } catch {
      // Peer is closing.
    }
  }

  private async sendResume(
    ws: WebSocket,
    sessionId: string,
    fromSeq: number,
    snapshot: RoomSnapshotPayload | null
  ): Promise<void> {
    const firstLogSeq = this.frameLog[0]?.seq ?? this.seq;
    const canReplay = this.frameLog.length === 0 ? fromSeq >= this.seq : fromSeq >= firstLogSeq - 1;
    if (canReplay) {
      const frames = this.frameLog.filter((frame) => frame.seq > fromSeq);
      this.send(
        ws,
        'RESUME_DELTA',
        {
          sessionId,
          fromSeq,
          latestSeq: this.seq,
          frames,
          serverTs: Date.now(),
        },
        this.seq
      );
      return;
    }

    this.send(
      ws,
      'RESUME_SNAPSHOT',
      {
        sessionId,
        fromSeq,
        latestSeq: this.seq,
        snapshot,
        serverTs: Date.now(),
      },
      this.seq
    );
  }

  private reject(ws: WebSocket, reason: string): void {
    this.send(ws, 'ACTION_REJECTED', { reason });
  }

  private broadcast(type: string, payload: unknown, exclude?: WebSocket, seq?: number): void {
    if (seq !== undefined) {
      this.frameLog.push({ seq, type, payload });
      if (this.frameLog.length > MAX_RESUME_FRAMES) {
        this.frameLog.splice(0, this.frameLog.length - MAX_RESUME_FRAMES);
      }
    }

    const sockets = this.roomId
      ? this.ctx.getWebSockets(this.roomId)
      : this.ctx.getWebSockets();

    for (const peer of sockets) {
      if (peer === exclude || peer.readyState !== WebSocket.OPEN) continue;
      this.send(peer, type, payload, seq);
    }
  }
}
