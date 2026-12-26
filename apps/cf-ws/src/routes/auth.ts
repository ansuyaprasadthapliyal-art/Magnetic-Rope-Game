import type { Hono } from 'hono';
import { getRuntimeDeps, type Env } from '../env.js';
import { signJwt, verifyJwt, type AuthTokenClaims } from '../jwt.js';
import {
  ensureFriendsAndUidSchema,
  ensureUserPlayerUid,
  generateRecoveryCode,
  parseProgressionStats,
} from '../player-uid.js';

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
    const body = (await c.req.json().catch(() => ({}))) as {
      username?: string;
      avatarUrl?: string | null;
      country?: string | null;
    };
    const rawName = (body?.username ?? '')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .slice(0, 20);
    let userId: string = crypto.randomUUID();
    const suffix = userId.slice(0, 4).toUpperCase();
    const username = rawName && rawName.length >= 2 && !/^\d{8}$/.test(rawName) ? rawName : `Player_${suffix}`;
    const rawAvatar = typeof body?.avatarUrl === 'string' ? body.avatarUrl.trim() : '';
    const isPresetAvatar = /^\/assets\/avatars\/avatar-(0[1-9]|1[0-9]|20)\.webp$/.test(rawAvatar);
    const isDataAvatar = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(rawAvatar) && rawAvatar.length <= 42_000;
    const avatarUrl = isPresetAvatar || isDataAvatar ? rawAvatar : '/assets/avatars/avatar-01.webp';
    const rawCountry = typeof body?.country === 'string' ? body.country.trim().toUpperCase() : 'IN';
    const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : 'IN';
    let playerUid: string | null = null;

    if (deps.sql) {
      try {
        await ensureFriendsAndUidSchema(deps.sql);
        const inserted = (await deps.sql`
          INSERT INTO users (username, auth_provider, provider_sub, avatar_url, country)
          VALUES (${username}, 'GUEST', ${userId}, ${avatarUrl}, ${country})
          RETURNING id::text AS id
        `) as Array<{ id: string }>;
        if (inserted.length > 0) userId = inserted[0].id;
        playerUid = await ensureUserPlayerUid(deps.sql, userId);
      } catch {
        // Fallback cleanly if Postgres is temporarily unreachable.
      }
    }

    const profile = {
      id: userId,
      playerUid,
      username,
      avatarUrl,
      country,
      mmr: 1000,
      wins: 0,
      losses: 0,
      provider: 'GUEST' as const,
      profileComplete: true,
    };
    await deps.store.set(`user:profile:${userId}`, JSON.stringify(profile), 86400 * 365);

    const token = await signJwt<AuthTokenClaims>(
      {
        sub: userId,
        username,
        provider: 'GUEST',
        exp: Math.floor(Date.now() / 1000) + 86400 * 365,
      },
      deps.jwtSecret
    );

    return c.json({ token, user: profile });
  });

  app.post('/v1/auth/google', async (c) => {
    return c.json(
      { error: 'GOOGLE_AUTH_DISABLED', message: 'Use Play Online profile setup instead.' },
      410
    );
  });

  app.post('/v1/auth/google_legacy_removed', async (c) => {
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
      : {
          id: claims.sub,
          playerUid: null,
          username: claims.username,
          avatarUrl: null,
          country: 'IN',
          mmr: 1000,
          wins: 0,
          losses: 0,
          provider: 'GUEST',
        };

    let changed = false;
    if (deps.sql) {
      try {
        await ensureFriendsAndUidSchema(deps.sql);
        const rows = (await deps.sql`
          SELECT player_uid::text AS uid, username, avatar_url, country
          FROM users
          WHERE id = ${claims.sub}::uuid
          LIMIT 1
        `) as Array<{
          uid: string | null;
          username: string | null;
          avatar_url: string | null;
          country: string | null;
        }>;
        if (rows.length > 0) {
          const row = rows[0];
          const uid = row.uid || (await ensureUserPlayerUid(deps.sql, claims.sub));
          if (uid && profile.playerUid !== uid) {
            profile.playerUid = uid;
            changed = true;
          }
          if (row.username && profile.username !== row.username) {
            profile.username = row.username;
            changed = true;
          }
          if (row.avatar_url && !profile.avatarUrl) {
            profile.avatarUrl = row.avatar_url;
            changed = true;
          }
          if (row.country && profile.country !== row.country) {
            profile.country = row.country;
            changed = true;
          }
        } else {
          const uid = await ensureUserPlayerUid(deps.sql, claims.sub);
          if (uid && profile.playerUid !== uid) {
            profile.playerUid = uid;
            changed = true;
          }
        }
        if (changed) {
          await deps.store.set(`user:profile:${claims.sub}`, JSON.stringify(profile), 86400 * 365);
        }
      } catch {
        // Return cached profile cleanly on transient DB error.
      }
    }

    return c.json({ user: profile });
  });

  app.patch('/v1/me', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) {
      return c.json({ error: 'AUTH_REQUIRED' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as { username?: string; country?: string };
    const raw = await deps.store.get(`user:profile:${claims.sub}`);
    const existing = raw
      ? JSON.parse(raw)
      : { id: claims.sub, username: claims.username, avatarUrl: null, country: 'IN', mmr: 1000, wins: 0, losses: 0, provider: claims.provider };

    const cleanName = typeof body?.username === 'string'
      ? body.username.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 20)
      : existing.username;
    if (!cleanName || cleanName.length < 2) {
      return c.json({ error: 'INVALID_USERNAME' }, 400);
    }
    if (/^\d{8}$/.test(cleanName)) {
      return c.json({ error: 'USERNAME_CANNOT_BE_UID' }, 400);
    }
    const rawCountry = typeof body?.country === 'string' ? body.country.trim().toUpperCase() : existing.country;
    const country = /^[A-Z]{2}$/.test(rawCountry || '') ? rawCountry : (existing.country || 'IN');

    const updated = { ...existing, username: cleanName, country, profileComplete: true };

    const sqlPromise = deps.sql
      ? deps.sql`UPDATE users SET username = ${cleanName}, country = ${country}, last_seen_at = NOW() WHERE id = ${claims.sub}::uuid`.catch(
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
        provider: claims.provider,
        exp: Math.floor(Date.now() / 1000) + 86400 * 30,
      },
      deps.jwtSecret
    );

    return c.json({ token: refreshedToken, user: updated });
  });

  // Update profile avatar ($0 safe: preset avatars + strict MIME/size cap, blocks SVG/XSS)
  app.patch('/v1/me/avatar', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) {
      return c.json({ error: 'AUTH_REQUIRED' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as { avatarUrl?: string | null };
    const avatarUrl = typeof body.avatarUrl === 'string' ? body.avatarUrl.trim() : '';

    const isPresetAvatar = /^\/assets\/avatars\/avatar-(0[1-9]|1[0-9]|20)\.webp$/.test(avatarUrl);
    const isAllowedGoogle = /^https:\/\/lh\d+\.googleusercontent\.com\/[A-Za-z0-9_=\-\/]+$/.test(avatarUrl);
    const isAllowedDataImg = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(avatarUrl);
    if (!avatarUrl || (!isPresetAvatar && !isAllowedGoogle && !isAllowedDataImg) || avatarUrl.length > 42_000) {
      return c.json({ error: 'INVALID_AVATAR' }, 400);
    }

    const raw = await deps.store.get(`user:profile:${claims.sub}`);
    const existing = raw
      ? JSON.parse(raw)
      : { id: claims.sub, username: claims.username, mmr: 1000, wins: 0, losses: 0, provider: 'GOOGLE' };
    const updated = { ...existing, avatarUrl };

    await Promise.all([
      deps.store.set(`user:profile:${claims.sub}`, JSON.stringify(updated), 86400 * 30),
      deps.sql
        ? deps.sql`UPDATE users SET avatar_url = ${avatarUrl}, last_seen_at = NOW() WHERE id = ${claims.sub}::uuid`.catch(() => {})
        : Promise.resolve(),
    ]);

    return c.json({ ok: true, user: updated });
  });

  // DPDP Act data export: returns only the signed-in user's own stored data
  app.get('/v1/me/export', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) {
      return c.json({ error: 'AUTH_REQUIRED' }, 401);
    }

    const profileRaw = await deps.store.get(`user:profile:${claims.sub}`);
    const progRaw = await deps.store.get(`progression:state:${claims.sub}`);
    let sqlUser: unknown = null;
    let sqlFriends: unknown[] = [];
    if (deps.sql) {
      try {
        const u = (await deps.sql`
          SELECT id::text, player_uid::text, username, auth_provider, created_at, last_seen_at
          FROM users WHERE id = ${claims.sub}::uuid
        `) as unknown[];
        sqlUser = u[0] ?? null;
      } catch {}
      try {
        sqlFriends = (await deps.sql`
          SELECT status, requested_by::text, created_at
          FROM friendships
          WHERE user_id = ${claims.sub}::uuid OR friend_id = ${claims.sub}::uuid
        `) as unknown[];
      } catch {}
    }

    return c.json({
      exportedAt: new Date().toISOString(),
      account: sqlUser ?? (profileRaw ? JSON.parse(profileRaw) : null),
      progression: progRaw ? JSON.parse(progRaw) : null,
      friendships: sqlFriends,
    });
  });

  // DPDP Act §12 right to erasure: permanently deletes the authenticated user's remote data
  app.delete('/v1/me', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) {
      return c.json({ error: 'AUTH_REQUIRED' }, 401);
    }

    if (deps.sql) {
      try {
        await deps.sql`DELETE FROM player_progression WHERE user_id = ${claims.sub}`;
        await deps.sql`DELETE FROM users WHERE id = ${claims.sub}::uuid`;
      } catch {
        return c.json({ error: 'DELETE_FAILED' }, 503);
      }
    }

    await Promise.allSettled([
      deps.store.del(`user:profile:${claims.sub}`),
      deps.store.del(`progression:state:${claims.sub}`),
      deps.store.del(`invite:inbox:${claims.sub}`),
      deps.store.del('leaderboard:top100:v5'),
    ]);

    return c.json({ ok: true, deleted: true });
  });

  // Get (or lazily generate) a device-transfer Recovery Code (no email/Google needed!)
  app.get('/v1/me/recovery-code', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) return c.json({ error: 'AUTH_REQUIRED' }, 401);
    if (!deps.sql) return c.json({ error: 'DATABASE_UNAVAILABLE' }, 503);

    try {
      await ensureFriendsAndUidSchema(deps.sql);
      const existing = (await deps.sql`
        SELECT recovery_code FROM users WHERE id = ${claims.sub}::uuid
      `) as Array<{ recovery_code: string | null }>;
      if (existing.length === 0) return c.json({ error: 'ACCOUNT_NOT_FOUND' }, 404);
      if (existing[0].recovery_code) {
        return c.json({ recoveryCode: existing[0].recovery_code });
      }
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = generateRecoveryCode();
        try {
          const updated = (await deps.sql`
            UPDATE users
            SET recovery_code = ${code}
            WHERE id = ${claims.sub}::uuid AND recovery_code IS NULL
            RETURNING recovery_code
          `) as Array<{ recovery_code: string | null }>;
          if (updated[0]?.recovery_code) {
            return c.json({ recoveryCode: updated[0].recovery_code });
          }
        } catch {
          // Collision — retry
        }
      }
      return c.json({ error: 'CODE_GEN_FAILED' }, 503);
    } catch {
      return c.json({ error: 'RECOVERY_UNAVAILABLE' }, 503);
    }
  });

  // Rotate / regenerate Recovery Code — immediately invalidates the old code if ever leaked.
  app.post('/v1/me/recovery-code/rotate', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims) return c.json({ error: 'AUTH_REQUIRED' }, 401);
    if (!deps.sql) return c.json({ error: 'DATABASE_UNAVAILABLE' }, 503);

    try {
      await ensureFriendsAndUidSchema(deps.sql);
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = generateRecoveryCode();
        try {
          const updated = (await deps.sql`
            UPDATE users
            SET recovery_code = ${code}
            WHERE id = ${claims.sub}::uuid
            RETURNING recovery_code
          `) as Array<{ recovery_code: string | null }>;
          if (updated[0]?.recovery_code) {
            return c.json({ recoveryCode: updated[0].recovery_code, rotated: true });
          }
          return c.json({ error: 'ACCOUNT_NOT_FOUND' }, 404);
        } catch {
          // Collision — retry
        }
      }
      return c.json({ error: 'CODE_GEN_FAILED' }, 503);
    } catch {
      return c.json({ error: 'RECOVERY_UNAVAILABLE' }, 503);
    }
  });

  // Restore an existing account on any device using its MRG-XXXX-XXXX Recovery Code
  app.post('/v1/auth/recover', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    if (!deps.sql) return c.json({ error: 'DATABASE_UNAVAILABLE' }, 503);

    const body = (await c.req.json().catch(() => ({}))) as { code?: string };
    const normalized = (body?.code ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').trim();
    if (!/^MRG-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(normalized)) {
      return c.json({ error: 'INVALID_RECOVERY_CODE' }, 400);
    }

    try {
      await ensureFriendsAndUidSchema(deps.sql);
      const rows = (await deps.sql`
        SELECT
          u.id::text AS id,
          u.player_uid::text AS player_uid,
          u.username,
          u.avatar_url,
          u.country,
          COALESCE(r.mmr, 1000) AS mmr,
          COALESCE(r.wins, 0) AS wins,
          COALESCE(r.losses, 0) AS losses,
          p.state AS prog_state
        FROM users u
        LEFT JOIN player_ratings r ON r.user_id = u.id AND r.pool_key = 'RANKED_1V1'
        LEFT JOIN player_progression p ON p.user_id = u.id::text
        WHERE u.recovery_code = ${normalized}
        LIMIT 1
      `) as Array<{
        id: string;
        player_uid: string | null;
        username: string;
        avatar_url: string | null;
        country: string | null;
        mmr: number | string;
        wins: number | string;
        losses: number | string;
        prog_state: string | null;
      }>;

      if (rows.length === 0) {
        return c.json({ error: 'RECOVERY_CODE_NOT_FOUND' }, 404);
      }
      const row = rows[0];
      const prog = row.prog_state ? parseProgressionStats(row.prog_state) : null;
      const profile = {
        id: row.id,
        playerUid: row.player_uid ? String(row.player_uid) : null,
        username: row.username,
        avatarUrl: row.avatar_url || '/assets/avatars/avatar-01.webp',
        country: row.country || 'IN',
        mmr: Number(row.mmr) || 1000,
        wins: Math.max(Number(row.wins) || 0, prog?.gamesWon ?? 0),
        losses: Math.max(Number(row.losses) || 0, Math.max(0, (prog?.gamesPlayed ?? 0) - (prog?.gamesWon ?? 0))),
        provider: 'GUEST' as const,
        profileComplete: true,
      };
      await deps.store.set(`user:profile:${row.id}`, JSON.stringify(profile), 86400 * 365);

      const token = await signJwt<AuthTokenClaims>(
        {
          sub: row.id,
          username: row.username,
          provider: 'GUEST',
          exp: Math.floor(Date.now() / 1000) + 86400 * 365,
        },
        deps.jwtSecret
      );
      return c.json({ token, user: profile });
    } catch {
      return c.json({ error: 'RECOVERY_FAILED' }, 503);
    }
  });
}
