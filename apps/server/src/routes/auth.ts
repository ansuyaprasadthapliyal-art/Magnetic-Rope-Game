import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { KeyValueStore } from '@mrg/database';
import { signJwt, verifyJwt, type AuthTokenClaims } from '../auth/jwt.js';

export interface AuthDeps {
  store: KeyValueStore;
  pgPool?: Pool | null;
  jwtSecret: string;
  googleClientId?: string;
}

interface GoogleTokenInfo {
  sub: string;
  aud: string;
  email?: string;
  email_verified?: string;
  name?: string;
  picture?: string;
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthDeps): void {
  app.post<{ Body: { username?: string } }>('/v1/auth/guest', async (req, reply) => {
    const rawName = req.body?.username?.trim();
    const userId = crypto.randomUUID();
    const suffix = userId.slice(0, 4).toUpperCase();
    const username = rawName && rawName.length >= 2 ? rawName.slice(0, 24) : `Magnet_${suffix}`;

    const profile = {
      id: userId,
      username,
      avatarUrl: null as string | null,
      mmr: 1000,
      wins: 0,
      losses: 0,
      provider: 'GUEST' as const,
    };
    await deps.store.set(`user:profile:${userId}`, JSON.stringify(profile), 86400 * 30);

    const token = signJwt<AuthTokenClaims>(
      {
        sub: userId,
        username,
        provider: 'GUEST',
        exp: Math.floor(Date.now() / 1000) + 86400 * 7,
      },
      deps.jwtSecret
    );

    return reply.send({ token, user: profile });
  });

  app.post<{ Body: { credential?: string } }>('/v1/auth/google', async (req, reply) => {
    const credential = req.body?.credential?.trim();
    if (!credential) {
      return reply.status(400).send({ error: 'MISSING_CREDENTIAL' });
    }

    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!res.ok) {
      return reply.status(401).send({ error: 'INVALID_GOOGLE_TOKEN' });
    }

    const info = (await res.json()) as GoogleTokenInfo;
    if (deps.googleClientId && info.aud !== deps.googleClientId) {
      return reply.status(401).send({ error: 'AUDIENCE_MISMATCH' });
    }
    if (!info.sub) {
      return reply.status(401).send({ error: 'INVALID_GOOGLE_SUBJECT' });
    }

    const baseName = (info.name || info.email?.split('@')[0] || 'Player')
      .replace(/[^a-zA-Z0-9_ .-]/g, '')
      .trim()
      .slice(0, 24);
    let userId: string = crypto.randomUUID();
    let username = baseName || `Player_${info.sub.slice(0, 4)}`;
    let isNewUser = true;
    let mmr = 1000;
    let wins = 0;
    let losses = 0;

    // Persist or fetch existing Google user in Neon Postgres when connected
    if (deps.pgPool) {
      try {
        const existing = await deps.pgPool.query<{ id: string; username: string }>(
          `SELECT id, username FROM users WHERE auth_provider = 'GOOGLE' AND provider_sub = $1`,
          [info.sub]
        );
        if (existing.rows.length > 0) {
          userId = existing.rows[0].id;
          username = existing.rows[0].username;
          isNewUser = false;
          await deps.pgPool.query(`UPDATE users SET last_seen_at = NOW() WHERE id = $1`, [userId]);
        } else {
          const uniqueName = `${username.slice(0, 20)}_${info.sub.slice(-4)}`;
          const inserted = await deps.pgPool.query<{ id: string; username: string }>(
            `INSERT INTO users (username, auth_provider, provider_sub)
             VALUES ($1, 'GOOGLE', $2)
             ON CONFLICT (auth_provider, provider_sub) DO UPDATE SET last_seen_at = NOW()
             RETURNING id, username`,
            [uniqueName, info.sub]
          );
          userId = inserted.rows[0].id;
          username = inserted.rows[0].username;
        }

        const ratingRes = await deps.pgPool.query<{ mmr: number; wins: number; losses: number }>(
          `SELECT mmr, wins, losses FROM player_ratings WHERE user_id = $1 AND pool_key = 'RANKED_1V1'`,
          [userId]
        );
        if (ratingRes.rows.length > 0) {
          mmr = ratingRes.rows[0].mmr;
          wins = ratingRes.rows[0].wins;
          losses = ratingRes.rows[0].losses;
        }
      } catch {
        // Fallback cleanly to deterministic UUID if Postgres is temporarily unreachable
      }
    }

    const profile = {
      id: userId,
      username,
      avatarUrl: info.picture ?? null,
      mmr,
      wins,
      losses,
      provider: 'GOOGLE' as const,
      profileComplete: !isNewUser,
    };
    await deps.store.set(`user:profile:${userId}`, JSON.stringify(profile), 86400 * 30);

    const token = signJwt<AuthTokenClaims>(
      {
        sub: userId,
        username,
        provider: 'GOOGLE',
        exp: Math.floor(Date.now() / 1000) + 86400 * 30,
      },
      deps.jwtSecret
    );

    return reply.send({ token, user: profile });
  });

  app.get('/v1/me', async (req, reply) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) {
      return reply.status(401).send({ error: 'UNAUTHORIZED' });
    }

    const raw = await deps.store.get(`user:profile:${claims.sub}`);
    const profile = raw
      ? JSON.parse(raw)
      : { id: claims.sub, username: claims.username, avatarUrl: null, mmr: 1000, wins: 0, losses: 0 };

    return reply.send({ user: profile });
  });

  app.patch<{ Body: { username?: string } }>('/v1/me', async (req, reply) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return reply.status(401).send({ error: 'GOOGLE_AUTH_REQUIRED' });
    }

    const cleanName = req.body?.username?.trim().slice(0, 20);
    if (!cleanName || cleanName.length < 2) {
      return reply.status(400).send({ error: 'INVALID_USERNAME' });
    }

    const raw = await deps.store.get(`user:profile:${claims.sub}`);
    const existing = raw
      ? JSON.parse(raw)
      : { id: claims.sub, avatarUrl: null, mmr: 1000, wins: 0, losses: 0, provider: 'GOOGLE' };
    const updated = { ...existing, username: cleanName, profileComplete: true };

    const pgPromise = deps.pgPool
      ? deps.pgPool
          .query(`UPDATE users SET username = $1, last_seen_at = NOW() WHERE id = $2`, [
            cleanName,
            claims.sub,
          ])
          .catch(() => {})
      : Promise.resolve();

    await Promise.all([
      deps.store.set(`user:profile:${claims.sub}`, JSON.stringify(updated), 86400 * 30),
      Promise.race([pgPromise, new Promise((r) => setTimeout(r, 1200))]),
    ]);

    const refreshedToken = signJwt<AuthTokenClaims>(
      {
        sub: claims.sub,
        username: cleanName,
        provider: 'GOOGLE',
        exp: Math.floor(Date.now() / 1000) + 86400 * 30,
      },
      deps.jwtSecret
    );

    return reply.send({ token: refreshedToken, user: updated });
  });
}
