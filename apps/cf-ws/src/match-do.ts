import { DurableObject } from 'cloudflare:workers';
import { RedisKeys } from '@mrg/database/keys';
import type { RoomSnapshotPayload } from '@mrg/shared';
import { getRuntimeDeps, type Env } from './env.js';
import { verifyJwt, type RoomTokenClaims } from './jwt.js';

const FALLBACK_JWT_SECRET = 'dev-change-this-secret-in-production';
const FALLBACK_WS_ORIGIN = 'https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev';
const DRAG_MIN_INTERVAL_MS = 40;
const EMOTE_MIN_INTERVAL_MS = 800;
const ROOM_CACHE_MS = 5000;

type SocketRole = 'PLAYER' | 'SPECTATOR' | 'ANON';

interface SessionAttachment {
  roomId: string;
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
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }

      const url = new URL(request.url);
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
      default:
        this.reject(ws, 'UNKNOWN_MESSAGE_TYPE');
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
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

  private async getRoomSnapshot(): Promise<RoomSnapshotPayload | null> {
    if (!this.roomId) return null;
    if (this.cachedRoom && Date.now() - this.roomLoadedAt < ROOM_CACHE_MS) {
      return this.cachedRoom;
    }

    try {
      const deps = getRuntimeDeps(this.env, await this.getOrigin());
      const raw = await deps.store.get(RedisKeys.roomState(this.roomId));
      if (!raw) return this.cachedRoom;
      this.cachedRoom = JSON.parse(raw) as RoomSnapshotPayload;
      this.roomLoadedAt = Date.now();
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

    const updated: SessionAttachment = {
      ...session,
      userId: claims.sub,
      username: claims.username,
      role: claims.role,
      authenticated: true,
      legacy: false,
      lastSeq: Math.max(session.lastSeq, Number(msg.payload?.lastSeq) || 0),
    };

    ws.serializeAttachment(updated);
    this.sessions.set(ws, updated);

    const snapshot = await this.getRoomSnapshot();
    this.send(ws, 'WELCOME', {
      roomId: this.roomId,
      userId: claims.sub,
      role: claims.role,
      region: updated.region,
      serverNow: Date.now(),
      seq: this.seq,
      snapshot,
    });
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
        isValid: true,
        turn,
        seq,
        sentAt: payload.sentAt ?? msg.ts ?? now,
        serverTs: now,
      },
      ws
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
      ws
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

    const room = await this.getRoomSnapshot();
    if (!room) {
      this.reject(ws, 'ROOM_STATE_UNAVAILABLE');
      return;
    }
    if (room.phase !== 'PLAYING') {
      this.reject(ws, 'MATCH_NOT_ACTIVE');
      return;
    }
    if (room.activePlayerId !== session.userId) {
      this.reject(ws, 'NOT_YOUR_TURN');
      return;
    }
    if (msg.payload?.turn !== room.currentTurn) {
      this.reject(ws, 'STALE_TURN');
      return;
    }

    // Phase 1 keeps REST authoritative for placement. The checks above prove
    // the DO can gate input; Phase 2 will run simulation and broadcast result.
    this.reject(ws, 'USE_HTTP_PLACE_UNTIL_PHASE_2');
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

    this.broadcast(
      'EMOTE',
      {
        playerId: session.userId,
        emoteId: typeof msg.payload?.emoteId === 'string' ? msg.payload.emoteId : '👍',
        seq,
        serverTs: now,
      },
      ws
    );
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
    } catch {
      // Peer is closing.
    }
  }

  private reject(ws: WebSocket, reason: string): void {
    this.send(ws, 'ACTION_REJECTED', { reason });
  }

  private broadcast(type: string, payload: unknown, exclude?: WebSocket): void {
    const sockets = this.roomId
      ? this.ctx.getWebSockets(this.roomId)
      : this.ctx.getWebSockets();

    for (const peer of sockets) {
      if (peer === exclude || peer.readyState !== WebSocket.OPEN) continue;
      try {
        peer.send(JSON.stringify({ type, ts: Date.now(), payload }));
      } catch {
        // Ignore closing peers.
      }
    }
  }
}
