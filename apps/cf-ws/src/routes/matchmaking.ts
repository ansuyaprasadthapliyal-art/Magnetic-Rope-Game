import type { Hono } from 'hono';
import { RedisKeys } from '@mrg/database/keys';
import { createInitialWorldState, type RopeSize } from '@mrg/physics';
import {
  PLAYER_COLORS,
  beginMatchStart,
  sanitizeSkinId,
  type RoomConfig,
  type RoomSnapshotPayload,
} from '@mrg/shared';
import { getRuntimeDeps, type Env } from '../env.js';
import { readPlayerLevel } from '../progression-store.js';
import { setMatchStartAlarm } from '../start-alarm.js';
import { signJwt, verifyJwt, type AuthTokenClaims, type RoomTokenClaims } from '../jwt.js';
import {
  prepareMatchmakingRoomLocationHint,
  rememberMatchmakingRegion,
} from '../region.js';

export function registerWorkerMatchmakingRoutes(app: Hono<{ Bindings: Env }>): void {
  app.post('/v1/matchmaking/enqueue', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      region?: string;
      mode?: 'QUICK_MATCH' | 'RANKED';
      ropeSize?: RopeSize;
      skinId?: unknown;
    };
    const mode = body?.mode ?? 'QUICK_MATCH';
    const ropeSize: RopeSize = body?.ropeSize ?? 'MEDIUM';
    const mySkinId = sanitizeSkinId(body?.skinId);
    const queueKey = RedisKeys.mmQueue('global', mode, 'ANY');

    const profileRaw = await deps.store.get(`user:profile:${claims.sub}`);
    const myProfile = profileRaw ? JSON.parse(profileRaw) : {};
    const mmr: number = myProfile.mmr ?? 1000;
    const myAvatarUrl: string | null = myProfile.avatarUrl ?? null;
    const myRegionHint = await rememberMatchmakingRegion(deps.store, claims.sub, c.req.raw);

    const candidates = await deps.store.zrangeByScore(queueKey, -100000, 100000);
    let opponentId: string | undefined;
    let opponentSkinId: string | null = null;
    for (const candidateId of candidates) {
      if (candidateId === claims.sub) continue;
      const ticketRaw = await deps.store.get(RedisKeys.mmTicket(candidateId));
      if (!ticketRaw) {
        await deps.store.zrem(queueKey, candidateId);
        continue;
      }
      const ticket = JSON.parse(ticketRaw);
      if (ticket.status === 'QUEUED') {
        opponentId = candidateId;
        opponentSkinId = sanitizeSkinId(ticket.skinId);
        break;
      }
      await deps.store.zrem(queueKey, candidateId);
    }

    if (opponentId) {
      await deps.store.zrem(queueKey, opponentId);

      const [oppRaw, oppLevel, myLevel] = await Promise.all([
        deps.store.get(`user:profile:${opponentId}`),
        readPlayerLevel(deps, opponentId),
        readPlayerLevel(deps, claims.sub),
      ]);
      const oppProfile = oppRaw ? JSON.parse(oppRaw) : {};
      const oppName: string = oppProfile.username ?? 'Opponent';
      const oppMmr: number = oppProfile.mmr ?? 1000;
      const oppAvatarUrl: string | null = oppProfile.avatarUrl ?? null;

      const roomId = crypto.randomUUID();
      await prepareMatchmakingRoomLocationHint(
        deps.store,
        roomId,
        [opponentId, claims.sub],
        c.req.raw
      );
      const config: RoomConfig = {
        ropeSize,
        surface: 'FELT',
        magnetsPerPlayer: 10,
        turnTimerSec: 25,
        playerCap: 2,
        allowSpectators: false,
      };

      const initialSnapshot: RoomSnapshotPayload = {
        roomId,
        quickMatch: true,
        phase: 'LOBBY',
        config,
        players: [
          {
            id: opponentId,
            name: oppName,
            avatarUrl: oppAvatarUrl,
            skinId: opponentSkinId,
            color: PLAYER_COLORS[0],
            remainingMagnets: config.magnetsPerPlayer,
            isHost: true,
            ready: true,
            connected: true,
            isBot: false,
            mmr: oppMmr,
            level: oppLevel,
          },
          {
            id: claims.sub,
            name: claims.username,
            avatarUrl: myAvatarUrl,
            skinId: mySkinId,
            color: PLAYER_COLORS[1],
            remainingMagnets: config.magnetsPerPlayer,
            isHost: false,
            ready: true,
            connected: true,
            isBot: false,
            mmr,
            level: myLevel,
          },
        ],
        spectatorCount: 0,
        currentTurn: 1,
        activePlayerId: null,
        turnDeadlineMs: null,
        worldState: createInitialWorldState(config.ropeSize, config.surface),
      };
      // Quick Match uses the same READY intro as private rooms.
      const startRoundId = crypto.randomUUID();
      const startedAt = Date.now();
      beginMatchStart(initialSnapshot, opponentId, startRoundId, startedAt);

      await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(initialSnapshot), 7200);
      await setMatchStartAlarm(c.env, deps.store, roomId, c.req.raw, {
        roundId: startRoundId,
        atMs: initialSnapshot.autoReadyAtMs ?? startedAt + 9000,
      });

      const oppToken = await signJwt<RoomTokenClaims>(
        {
          sub: opponentId,
          username: oppName,
          roomId,
          role: 'PLAYER',
          exp: Math.floor(Date.now() / 1000) + 7200,
        },
        deps.jwtSecret
      );

      const myToken = await signJwt<RoomTokenClaims>(
        {
          sub: claims.sub,
          username: claims.username,
          roomId,
          role: 'PLAYER',
          exp: Math.floor(Date.now() / 1000) + 7200,
        },
        deps.jwtSecret
      );

      await Promise.all([
        deps.store.set(
          RedisKeys.mmTicket(opponentId),
          JSON.stringify({
            status: 'MATCHED',
            roomId,
            wsUrl: deps.publicWsUrl,
            roomToken: oppToken,
            snapshot: initialSnapshot,
          }),
          120
        ),
        deps.store.set(
          RedisKeys.mmTicket(claims.sub),
          JSON.stringify({
            status: 'MATCHED',
            roomId,
            wsUrl: deps.publicWsUrl,
            roomToken: myToken,
            snapshot: initialSnapshot,
          }),
          120
        ),
      ]);

      return c.json({
        status: 'MATCHED',
        roomId,
        wsUrl: deps.publicWsUrl,
        roomToken: myToken,
        snapshot: initialSnapshot,
      });
    }

    await deps.store.zadd(queueKey, mmr, claims.sub);
    await deps.store.set(
      RedisKeys.mmTicket(claims.sub),
      JSON.stringify({
        status: 'QUEUED',
        queueKey,
        ropeSize,
        username: claims.username,
        skinId: mySkinId,
        mmr,
        regionHint: myRegionHint,
        enqueuedAt: Date.now(),
      }),
      45
    );

    return c.json({ status: 'QUEUED' });
  });

  app.get('/v1/matchmaking/status', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    }

    const raw = await deps.store.get(RedisKeys.mmTicket(claims.sub));
    if (!raw) {
      return c.json({ status: 'IDLE' });
    }
    const parsed = JSON.parse(raw);
    if (parsed.status === 'QUEUED') {
      await deps.store.set(RedisKeys.mmTicket(claims.sub), raw, 45);
    }
    return c.json(parsed);
  });

  app.delete('/v1/matchmaking/enqueue', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    }

    const raw = await deps.store.get(RedisKeys.mmTicket(claims.sub));
    if (raw) {
      const ticket = JSON.parse(raw);
      if (ticket.queueKey) {
        await deps.store.zrem(ticket.queueKey, claims.sub);
      }
      await deps.store.del(RedisKeys.mmTicket(claims.sub));
    }

    return c.json({ status: 'CANCELLED' });
  });
}
