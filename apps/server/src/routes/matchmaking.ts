import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { RedisKeys, type KeyValueStore } from '@mrg/database';
import { createInitialWorldState, type RopeSize } from '@mrg/physics';
import { PLAYER_COLORS, beginMatchStart, sanitizeSkinId, type RoomConfig, type RoomSnapshotPayload } from '@mrg/shared';
import { signJwt, verifyJwt, type AuthTokenClaims, type RoomTokenClaims } from '../auth/jwt.js';
import { scheduleStartDeadline } from '../start-timer.js';

export interface MatchmakingDeps {
  store: KeyValueStore;
  jwtSecret: string;
  publicWsUrl: string;
}

export function registerMatchmakingRoutes(app: FastifyInstance, deps: MatchmakingDeps): void {
  app.post<{
    Body: { region?: string; mode?: 'QUICK_MATCH' | 'RANKED'; ropeSize?: RopeSize; skinId?: unknown };
  }>('/v1/matchmaking/enqueue', async (req, reply) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return reply.status(401).send({ error: 'GOOGLE_AUTH_REQUIRED' });
    }

    const mode = req.body?.mode ?? 'QUICK_MATCH';
    const ropeSize: RopeSize = req.body?.ropeSize ?? 'MEDIUM';
    const mySkinId = sanitizeSkinId(req.body?.skinId);
    // Single global queue so players in any country & any rope preference match instantly
    const queueKey = RedisKeys.mmQueue('global', mode, 'ANY');

    const profileRaw = await deps.store.get(`user:profile:${claims.sub}`);
    const myProfile = profileRaw ? JSON.parse(profileRaw) : {};
    const mmr: number = myProfile.mmr ?? 1000;
    const myAvatarUrl: string | null = myProfile.avatarUrl ?? null;

    // Match any active player globally regardless of MMR distance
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

      const oppRaw = await deps.store.get(`user:profile:${opponentId}`);
      const oppProfile = oppRaw ? JSON.parse(oppRaw) : {};
      const oppName: string = oppProfile.username ?? 'Opponent';
      const oppMmr: number = oppProfile.mmr ?? 1000;
      const oppAvatarUrl: string | null = oppProfile.avatarUrl ?? null;

      const roomId = crypto.randomUUID();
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
          },
        ],
        spectatorCount: 0,
        currentTurn: 1,
        activePlayerId: null,
        turnDeadlineMs: null,
        worldState: createInitialWorldState(config.ropeSize, config.surface),
      };

      beginMatchStart(initialSnapshot, opponentId, crypto.randomUUID(), Date.now());
      await deps.store.set(RedisKeys.roomState(roomId), JSON.stringify(initialSnapshot), 7200);
      scheduleStartDeadline(
        deps.store,
        roomId,
        initialSnapshot.autoReadyAtMs ?? Date.now() + 9000
      );

      const oppToken = signJwt<RoomTokenClaims>(
        {
          sub: opponentId,
          username: oppName,
          roomId,
          role: 'PLAYER',
          exp: Math.floor(Date.now() / 1000) + 7200,
        },
        deps.jwtSecret
      );

      const myToken = signJwt<RoomTokenClaims>(
        {
          sub: claims.sub,
          username: claims.username,
          roomId,
          role: 'PLAYER',
          exp: Math.floor(Date.now() / 1000) + 7200,
        },
        deps.jwtSecret
      );

      await deps.store.set(
        RedisKeys.mmTicket(opponentId),
        JSON.stringify({
          status: 'MATCHED',
          roomId,
          wsUrl: deps.publicWsUrl,
          roomToken: oppToken,
          snapshot: initialSnapshot,
        }),
        120
      );
      await deps.store.set(
        RedisKeys.mmTicket(claims.sub),
        JSON.stringify({
          status: 'MATCHED',
          roomId,
          wsUrl: deps.publicWsUrl,
          roomToken: myToken,
          snapshot: initialSnapshot,
        }),
        120
      );

      return reply.send({
        status: 'MATCHED',
        roomId,
        wsUrl: deps.publicWsUrl,
        roomToken: myToken,
        snapshot: initialSnapshot,
      });
    }

    // No opponent yet — enqueue player with 45s ticket TTL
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
        enqueuedAt: Date.now(),
      }),
      45
    );

    return reply.send({ status: 'QUEUED' });
  });

  app.get('/v1/matchmaking/status', async (req, reply) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return reply.status(401).send({ error: 'GOOGLE_AUTH_REQUIRED' });
    }

    const raw = await deps.store.get(RedisKeys.mmTicket(claims.sub));
    if (!raw) {
      return reply.send({ status: 'IDLE' });
    }
    const parsed = JSON.parse(raw);
    if (parsed.status === 'QUEUED') {
      // Refresh ticket TTL while client is actively polling for a real human opponent
      await deps.store.set(RedisKeys.mmTicket(claims.sub), raw, 45);
    }
    return reply.send(parsed);
  });

  app.delete('/v1/matchmaking/enqueue', async (req, reply) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return reply.status(401).send({ error: 'GOOGLE_AUTH_REQUIRED' });
    }

    const raw = await deps.store.get(RedisKeys.mmTicket(claims.sub));
    if (raw) {
      const ticket = JSON.parse(raw);
      if (ticket.queueKey) {
        await deps.store.zrem(ticket.queueKey, claims.sub);
      }
      await deps.store.del(RedisKeys.mmTicket(claims.sub));
    }

    return reply.send({ status: 'CANCELLED' });
  });
}
