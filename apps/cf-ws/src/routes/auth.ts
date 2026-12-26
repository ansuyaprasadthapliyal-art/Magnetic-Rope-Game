import type { Hono } from 'hono';
import { getRuntimeDeps, type Env } from '../env.js';
import { signJwt, verifyJwt, type AuthTokenClaims } from '../jwt.js';
import { ensureUserPlayerUid } from '../player-uid.js';

interface GoogleTokenInfo {
  sub: string;
  aud: string;
  email?: string;
  email_verified?: string;
  name?: string;
  picture?: string;
}

export function registerWorkerAuthRoutes(app: Hono<{ Bindings: Env }>): void {
  app.post('/v1/auth/guest', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const body = (await c.req.json().catch(() => ({}))) as { username?: string };
    const rawName = body?.username?.trim();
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

    const token = await signJwt<AuthTokenClaims>(
      {
        sub: userId,
        username,
        provider: 'GUEST',
        exp: Math.floor(Date.now() / 1000) + 86400 * 7,
      },
      deps.jwtSecret
    );

    return c.json({ token, user: profile });
  });

  app.post('/v1/auth/google', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const body = (await c.req.json().catch(() => ({}))) as { credential?: string };
    const credential = body?.credential?.trim();
    if (!credential) {
      return c.json({ error: 'MISSING_CREDENTIAL' }, 400);
    }

    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!res.ok) {
      return c.json({ error: 'INVALID_GOOGLE_TOKEN' }, 401);
    }

    const info = (await res.json()) as GoogleTokenInfo;
    if (deps.googleClientId && info.aud !== deps.googleClientId) {
      return c.json({ error: 'AUDIENCE_MISMATCH' }, 401);
    }
    if (!info.sub) {
      return c.json({ error: 'INVALID_GOOGLE_SUBJECT' }, 401);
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
    let playerUid: string | null = null;

    const avatarUrl = info.picture ?? null;

    if (deps.sql) {
      try {
        const existing = (await deps.sql`
          SELECT id, username FROM users WHERE auth_provider = 'GOOGLE' AND provider_sub = ${info.sub}
        `) as Array<{ id: string; username: string }>;

        if (existing.length > 0) {
          userId = existing[0].id;
          username = existing[0].username;
          isNewUser = false;
          await deps.sql`
            UPDATE users
            SET last_seen_at = NOW(),
                avatar_url = COALESCE(${avatarUrl}, avatar_url)
            WHERE id = ${userId}
          `;
        } else {
          const uniqueName = `${username.slice(0, 20)}_${info.sub.slice(-4)}`;
          const inserted = (await deps.sql`
            INSERT INTO users (username, auth_provider, provider_sub, avatar_url)
            VALUES (${uniqueName}, 'GOOGLE', ${info.sub}, ${avatarUrl})
            ON CONFLICT (auth_provider, provider_sub) DO UPDATE
              SET last_seen_at = NOW(),
                  avatar_url = COALESCE(${avatarUrl}, users.avatar_url)
            RETURNING id, username
          `) as Array<{ id: string; username: string }>;
          userId = inserted[0].id;
          username = inserted[0].username;
        }

        const ratingRows = (await deps.sql`
          SELECT mmr, wins, losses FROM player_ratings WHERE user_id = ${userId} AND pool_key = 'RANKED_1V1'
        `) as Array<{ mmr: number; wins: number; losses: number }>;
        if (ratingRows.length > 0) {
          mmr = ratingRows[0].mmr;
          wins = ratingRows[0].wins;
          losses = ratingRows[0].losses;
        }
        playerUid = await ensureUserPlayerUid(deps.sql, userId);
      } catch {
        // Fallback cleanly if Postgres is temporarily unreachable
      }
    }

    const profile = {
      id: userId,
      playerUid,
      username,
      avatarUrl: info.picture ?? null,
      mmr,
      wins,
      losses,
      provider: 'GOOGLE' as const,
      profileComplete: !isNewUser,
    };
    await deps.store.set(`user:profile:${userId}`, JSON.stringify(profile), 86400 * 30);

    const token = await signJwt<AuthTokenClaims>(
      {
        sub: userId,
        username,
        provider: 'GOOGLE',
        exp: Math.floor(Date.now() / 1000) + 86400 * 30,
      },
      deps.jwtSecret
    );

    return c.json({ token, user: profile });
  });

  app.get('/v1/me', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) {
      return c.json({ error: 'UNAUTHORIZED' }, 401);
    }

    const raw = await deps.store.get(`user:profile:${claims.sub}`);
    const profile = raw
      ? JSON.parse(raw)
      : { id: claims.sub, playerUid: null, username: claims.username, avatarUrl: null, mmr: 1000, wins: 0, losses: 0 };

    if (!profile.playerUid && claims.provider === 'GOOGLE' && deps.sql) {
      const uid = await ensureUserPlayerUid(deps.sql, claims.sub);
      if (uid) {
        profile.playerUid = uid;
        await deps.store.set(`user:profile:${claims.sub}`, JSON.stringify(profile), 86400 * 30);
      }
    }

    return c.json({ user: profile });
  });

  app.patch('/v1/me', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as { username?: string };
    const cleanName = body?.username?.trim().slice(0, 20);
    if (!cleanName || cleanName.length < 2) {
      return c.json({ error: 'INVALID_USERNAME' }, 400);
    }

    const raw = await deps.store.get(`user:profile:${claims.sub}`);
    const existing = raw
      ? JSON.parse(raw)
      : { id: claims.sub, avatarUrl: null, mmr: 1000, wins: 0, losses: 0, provider: 'GOOGLE' };
    const updated = { ...existing, username: cleanName, profileComplete: true };

    const sqlPromise = deps.sql
      ? deps.sql`UPDATE users SET username = ${cleanName}, last_seen_at = NOW() WHERE id = ${claims.sub}`.catch(
          () => {}
        )
      : Promise.resolve();

    await Promise.all([
      deps.store.set(`user:profile:${claims.sub}`, JSON.stringify(updated), 86400 * 30),
      Promise.race([sqlPromise, new Promise((r) => setTimeout(r, 1200))]),
    ]);

    const refreshedToken = await signJwt<AuthTokenClaims>(
      {
        sub: claims.sub,
        username: cleanName,
        provider: 'GOOGLE',
        exp: Math.floor(Date.now() / 1000) + 86400 * 30,
      },
      deps.jwtSecret
    );

    return c.json({ token: refreshedToken, user: updated });
  });
}
