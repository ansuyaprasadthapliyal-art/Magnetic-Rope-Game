import type { Hono } from 'hono';
import { getRuntimeDeps, type Env } from '../env.js';
import { verifyJwt, type AuthTokenClaims } from '../jwt.js';
import {
  canonicalPair,
  computeDisplayRating,
  ensureFriendsAndUidSchema,
  parseProgressionStats,
} from '../player-uid.js';

export const MAX_FRIENDS = 40;
export const MAX_OUTGOING_PENDING = 20;

export interface FriendEntry {
  id: string;
  playerUid: string | null;
  username: string;
  country: string | null;
  avatarUrl: string | null;
  level: number;
  xp: number;
  mmr: number;
  wins: number;
  losses: number;
  requestedBy?: string;
}

async function requireGoogleUser(
  c: { req: { header: (name: string) => string | undefined; url: string }; env: Env }
) {
  const deps = getRuntimeDeps(c.env, c.req.url);
  const authHeader = c.req.header('authorization');
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
  if (!claims) {
    return { deps, claims: null as AuthTokenClaims | null };
  }
  return { deps, claims };
}

async function countAcceptedFriends(sql: NonNullable<ReturnType<typeof getRuntimeDeps>['sql']>, userId: string): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS cnt
    FROM friendships
    WHERE status = 'ACCEPTED'
      AND (user_id = ${userId}::uuid OR friend_id = ${userId}::uuid)
  `) as Array<{ cnt: number | string }>;
  return Number(rows[0]?.cnt ?? 0);
}

export function registerWorkerFriendRoutes(app: Hono<{ Bindings: Env }>): void {
  // List accepted friends + incoming/outgoing pending requests
  app.get('/v1/friends', async (c) => {
    const { deps, claims } = await requireGoogleUser(c);
    if (!claims) return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    if (!deps.sql) return c.json({ friends: [], incoming: [], outgoing: [], count: 0, maxFriends: MAX_FRIENDS, offline: true });
    try { await ensureFriendsAndUidSchema(deps.sql); } catch {}

    try {
      const rows = (await deps.sql`
        SELECT
          u.id::text AS id,
          u.player_uid::text AS player_uid,
          u.username,
          u.country,
          u.avatar_url,
          f.status,
          f.requested_by::text AS requested_by,
          p.state AS prog_state,
          COALESCE(r.mmr, 1000) AS mmr,
          COALESCE(r.wins, 0) AS wins,
          COALESCE(r.losses, 0) AS losses
        FROM friendships f
        JOIN users u
          ON u.id = CASE WHEN f.user_id = ${claims.sub}::uuid THEN f.friend_id ELSE f.user_id END
        LEFT JOIN player_ratings r
          ON r.user_id = u.id AND r.pool_key = 'RANKED_1V1'
        LEFT JOIN player_progression p
          ON p.user_id = u.id::text
        WHERE (f.user_id = ${claims.sub}::uuid OR f.friend_id = ${claims.sub}::uuid)
          AND f.status IN ('ACCEPTED', 'PENDING')
        ORDER BY u.username ASC
      `) as Array<{
        id: string;
        player_uid: string | null;
        username: string;
        country: string | null;
        avatar_url: string | null;
        status: string;
        requested_by: string;
        prog_state: string | null;
        mmr: number | string;
        wins: number | string;
        losses: number | string;
      }>;

      const friends: FriendEntry[] = [];
      const incoming: FriendEntry[] = [];
      const outgoing: FriendEntry[] = [];

      for (const row of rows) {
        const prog = row.prog_state
          ? parseProgressionStats(row.prog_state)
          : { level: 1, xp: 0, gamesPlayed: 0, gamesWon: 0 };
        const sqlWins = Number(row.wins) || 0;
        const sqlLosses = Number(row.losses) || 0;
        const sqlMmr = Number(row.mmr) || 1000;
        const wins = Math.max(sqlWins, prog.gamesWon);
        const losses = Math.max(sqlLosses, Math.max(0, prog.gamesPlayed - prog.gamesWon));
        const entry: FriendEntry = {
          id: row.id,
          playerUid: row.player_uid ? String(row.player_uid) : null,
          username: row.username,
          country: typeof row.country === 'string' && row.country.length === 2 ? row.country.toUpperCase() : null,
          avatarUrl: row.avatar_url || null,
          level: prog.level,
          xp: prog.xp,
          mmr: computeDisplayRating(sqlMmr, sqlWins, sqlLosses, wins, losses),
          wins,
          losses,
          requestedBy: row.requested_by,
        };
        if (row.status === 'ACCEPTED') friends.push(entry);
        else if (row.requested_by === claims.sub) outgoing.push(entry);
        else incoming.push(entry);
      }

      return c.json({
        friends,
        incoming,
        outgoing,
        count: friends.length,
        maxFriends: MAX_FRIENDS,
      });
    } catch {
      return c.json({ error: 'FRIENDS_UNAVAILABLE', friends: [], incoming: [], outgoing: [], count: 0, maxFriends: MAX_FRIENDS }, 503);
    }
  });

  // Send a friend request by userId or 8-digit playerUid
  app.post('/v1/friends/request', async (c) => {
    const { deps, claims } = await requireGoogleUser(c);
    if (!claims) return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    if (!deps.sql) return c.json({ error: 'DATABASE_UNAVAILABLE' }, 503);

    const body = (await c.req.json().catch(() => ({}))) as {
      targetUserId?: string;
      targetUid?: string;
    };
    let targetId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
    const targetUid = typeof body.targetUid === 'string' ? body.targetUid.trim() : '';

    try {
      if (!targetId && /^\d{8}$/.test(targetUid)) {
        const found = (await deps.sql`
          SELECT id::text AS id FROM users WHERE player_uid = ${targetUid}::bigint
        `) as Array<{ id: string }>;
        if (found.length === 0) return c.json({ error: 'PLAYER_NOT_FOUND' }, 404);
        targetId = found[0].id;
      }

      if (!targetId) return c.json({ error: 'INVALID_TARGET' }, 400);
      if (targetId === claims.sub) return c.json({ error: 'CANNOT_ADD_SELF' }, 400);

      const [u1, u2] = canonicalPair(claims.sub, targetId);
      const existing = (await deps.sql`
        SELECT status, requested_by::text AS requested_by
        FROM friendships
        WHERE user_id = ${u1}::uuid AND friend_id = ${u2}::uuid
      `) as Array<{ status: string; requested_by: string }>;

      if (existing.length > 0) {
        const rel = existing[0];
        if (rel.status === 'ACCEPTED') return c.json({ ok: true, status: 'ACCEPTED' });
        if (rel.status === 'BLOCKED') return c.json({ error: 'BLOCKED' }, 403);
        if (rel.status === 'PENDING') {
          if (rel.requested_by === claims.sub) {
            return c.json({ ok: true, status: 'PENDING_OUT' });
          }
          // Opposite pending request exists — auto-accept if both < 40!
          const [myCount, theirCount] = await Promise.all([
            countAcceptedFriends(deps.sql, claims.sub),
            countAcceptedFriends(deps.sql, targetId),
          ]);
          if (myCount >= MAX_FRIENDS) return c.json({ error: 'FRIEND_LIMIT_REACHED', maxFriends: MAX_FRIENDS }, 409);
          if (theirCount >= MAX_FRIENDS) return c.json({ error: 'TARGET_FRIEND_LIMIT_REACHED', maxFriends: MAX_FRIENDS }, 409);

          await deps.sql`
            UPDATE friendships
            SET status = 'ACCEPTED', updated_at = NOW()
            WHERE user_id = ${u1}::uuid AND friend_id = ${u2}::uuid
          `;
          return c.json({ ok: true, status: 'ACCEPTED', autoAccepted: true });
        }
      }

      const [myCount, theirCount, outRaw] = await Promise.all([
        countAcceptedFriends(deps.sql, claims.sub),
        countAcceptedFriends(deps.sql, targetId),
        deps.sql`
          SELECT COUNT(*)::int AS cnt FROM friendships
          WHERE status = 'PENDING' AND requested_by = ${claims.sub}::uuid
        `,
      ]);
      const outRows = outRaw as Array<{ cnt: number | string }>;
      if (myCount >= MAX_FRIENDS) return c.json({ error: 'FRIEND_LIMIT_REACHED', maxFriends: MAX_FRIENDS }, 409);
      if (theirCount >= MAX_FRIENDS) return c.json({ error: 'TARGET_FRIEND_LIMIT_REACHED', maxFriends: MAX_FRIENDS }, 409);
      if (Number(outRows[0]?.cnt ?? 0) >= MAX_OUTGOING_PENDING) {
        return c.json({ error: 'TOO_MANY_PENDING_REQUESTS' }, 429);
      }

      await deps.sql`
        INSERT INTO friendships (user_id, friend_id, status, requested_by)
        VALUES (${u1}::uuid, ${u2}::uuid, 'PENDING', ${claims.sub}::uuid)
        ON CONFLICT (user_id, friend_id) DO NOTHING
      `;
      return c.json({ ok: true, status: 'PENDING_OUT' });
    } catch {
      return c.json({ error: 'FRIEND_REQUEST_FAILED' }, 503);
    }
  });

  // Accept or decline an incoming friend request (re-validates 40-friend cap on both sides)
  app.post('/v1/friends/:friendId/respond', async (c) => {
    const { deps, claims } = await requireGoogleUser(c);
    if (!claims) return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    if (!deps.sql) return c.json({ error: 'DATABASE_UNAVAILABLE' }, 503);

    const friendId = c.req.param('friendId');
    const body = (await c.req.json().catch(() => ({}))) as { action?: string };
    const action = body.action === 'ACCEPT' ? 'ACCEPT' : body.action === 'DECLINE' ? 'DECLINE' : null;
    if (!friendId || !action) return c.json({ error: 'INVALID_REQUEST' }, 400);

    const [u1, u2] = canonicalPair(claims.sub, friendId);
    try {
      if (action === 'DECLINE') {
        await deps.sql`
          DELETE FROM friendships
          WHERE user_id = ${u1}::uuid AND friend_id = ${u2}::uuid AND status = 'PENDING'
        `;
        return c.json({ ok: true, status: 'DECLINED' });
      }

      const rel = (await deps.sql`
        SELECT status, requested_by::text AS requested_by
        FROM friendships
        WHERE user_id = ${u1}::uuid AND friend_id = ${u2}::uuid
      `) as Array<{ status: string; requested_by: string }>;
      if (rel.length === 0 || rel[0].status !== 'PENDING' || rel[0].requested_by === claims.sub) {
        return c.json({ error: 'REQUEST_NOT_FOUND' }, 404);
      }

      const [myCount, theirCount] = await Promise.all([
        countAcceptedFriends(deps.sql, claims.sub),
        countAcceptedFriends(deps.sql, friendId),
      ]);
      if (myCount >= MAX_FRIENDS) return c.json({ error: 'FRIEND_LIMIT_REACHED', maxFriends: MAX_FRIENDS }, 409);
      if (theirCount >= MAX_FRIENDS) return c.json({ error: 'TARGET_FRIEND_LIMIT_REACHED', maxFriends: MAX_FRIENDS }, 409);

      await deps.sql`
        UPDATE friendships
        SET status = 'ACCEPTED', updated_at = NOW()
        WHERE user_id = ${u1}::uuid AND friend_id = ${u2}::uuid AND status = 'PENDING'
      `;
      return c.json({ ok: true, status: 'ACCEPTED' });
    } catch {
      return c.json({ error: 'FRIEND_RESPONSE_FAILED' }, 503);
    }
  });

  // Remove a friend or cancel an outgoing request
  app.delete('/v1/friends/:friendId', async (c) => {
    const { deps, claims } = await requireGoogleUser(c);
    if (!claims) return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    if (!deps.sql) return c.json({ error: 'DATABASE_UNAVAILABLE' }, 503);

    const friendId = c.req.param('friendId');
    if (!friendId) return c.json({ error: 'INVALID_REQUEST' }, 400);
    const [u1, u2] = canonicalPair(claims.sub, friendId);
    try {
      await deps.sql`
        DELETE FROM friendships
        WHERE user_id = ${u1}::uuid AND friend_id = ${u2}::uuid AND status <> 'BLOCKED'
      `;
      return c.json({ ok: true });
    } catch {
      return c.json({ error: 'REMOVE_FAILED' }, 503);
    }
  });

  // Block a player (prevents future friend requests)
  app.post('/v1/friends/:friendId/block', async (c) => {
    const { deps, claims } = await requireGoogleUser(c);
    if (!claims) return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    if (!deps.sql) return c.json({ error: 'DATABASE_UNAVAILABLE' }, 503);

    const friendId = c.req.param('friendId');
    if (!friendId || friendId === claims.sub) return c.json({ error: 'INVALID_REQUEST' }, 400);
    const [u1, u2] = canonicalPair(claims.sub, friendId);
    try {
      await deps.sql`
        INSERT INTO friendships (user_id, friend_id, status, requested_by)
        VALUES (${u1}::uuid, ${u2}::uuid, 'BLOCKED', ${claims.sub}::uuid)
        ON CONFLICT (user_id, friend_id) DO UPDATE
          SET status = 'BLOCKED', requested_by = ${claims.sub}::uuid, updated_at = NOW()
      `;
      return c.json({ ok: true, status: 'BLOCKED' });
    } catch {
      return c.json({ error: 'BLOCK_FAILED' }, 503);
    }
  });
}
