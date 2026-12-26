import type { Hono } from 'hono';
import { getRuntimeDeps, type Env } from '../env.js';
import { verifyJwt, type AuthTokenClaims } from '../jwt.js';
import {
  computeDisplayRating,
  ensureFriendsAndUidSchema,
  parseProgressionStats,
} from '../player-uid.js';

export type FriendshipStatus = 'NONE' | 'PENDING_IN' | 'PENDING_OUT' | 'ACCEPTED' | 'BLOCKED';

export interface PlayerSearchRow {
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
  friendshipStatus?: FriendshipStatus;
}

const SEARCH_CACHE_TTL_SEC = 15;
const SEARCH_MEM_TTL_MS = 15_000;
const searchMemCache = new Map<string, { data: PlayerSearchRow[]; expiresAt: number }>();

export function registerWorkerPlayerRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/v1/players/search', async (c) => {
    const rawQ = (c.req.query('q') ?? '').trim();
    const cleaned = rawQ.replace(/[^a-zA-Z0-9_ .-]/g, '').trim().slice(0, 24);
    if (cleaned.length < 2) {
      return c.json({ players: [], query: cleaned, cached: false });
    }

    const rawLimit = Number(c.req.query('limit') ?? 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(15, Math.floor(rawLimit)))
      : 10;

    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    const callerId = claims ? claims.sub : null;

    const norm = cleaned.toLowerCase();
    const isNumericUid = /^\d{4,8}$/.test(cleaned);
    const cacheKey = `search:players:v12:${norm}:${limit}`;

    let players: PlayerSearchRow[] | null = null;
    let fromCache = false;

    // 0. Fast in-Worker RAM cache (~0ms)
    const memHit = searchMemCache.get(cacheKey);
    if (memHit && memHit.expiresAt > Date.now()) {
      players = memHit.data;
      fromCache = true;
    }

    // 1. Short-TTL Upstash Redis cache protects Neon free tier from typing bursts.
    if (!players) try {
      const cachedRaw = await deps.store.get(cacheKey);
      if (cachedRaw) {
        players = JSON.parse(cachedRaw) as PlayerSearchRow[];
        searchMemCache.set(cacheKey, { data: players, expiresAt: Date.now() + SEARCH_MEM_TTL_MS });
        fromCache = true;
      }
    } catch {
      // Cache miss — fall through to DB.
    }

    if (!players) {
      if (!deps.sql) {
        return c.json({ players: [], query: cleaned, cached: false, offline: true });
      }

      try {
        await ensureFriendsAndUidSchema(deps.sql);
      } catch {
        // Non-fatal; fallback query below still serves results.
      }

      const likePattern = `%${norm}%`;
      const prefixPattern = `${norm}%`;

      try {
        type RawRow = {
          id: string;
          player_uid?: string | null;
          username: string;
          country?: string | null;
          avatar_url?: string | null;
          prog_state?: string | null;
          mmr: number | string;
          wins: number | string;
          losses: number | string;
        };

        let rows: RawRow[];
        try {
          if (isNumericUid) {
            rows = (await deps.sql`
              SELECT
                u.id,
                u.player_uid::text AS player_uid,
                u.username,
                u.country,
                u.avatar_url,
                p.state AS prog_state,
                COALESCE(r.mmr, 1000) AS mmr,
                COALESCE(r.wins, 0) AS wins,
                COALESCE(r.losses, 0) AS losses
              FROM users u
              LEFT JOIN player_ratings r
                ON r.user_id = u.id AND r.pool_key = 'RANKED_1V1'
              LEFT JOIN player_progression p
                ON p.user_id = u.id::text
              WHERE u.player_uid::text = ${cleaned}
                 OR u.player_uid::text LIKE ${prefixPattern}
              ORDER BY
                CASE WHEN u.player_uid::text = ${cleaned} THEN 0 ELSE 1 END,
                COALESCE(r.mmr, 1000) DESC
              LIMIT ${limit}
            `) as RawRow[];
          } else {
            rows = (await deps.sql`
              SELECT
                u.id,
                u.player_uid::text AS player_uid,
                u.username,
                u.country,
                u.avatar_url,
                p.state AS prog_state,
                COALESCE(r.mmr, 1000) AS mmr,
                COALESCE(r.wins, 0) AS wins,
                COALESCE(r.losses, 0) AS losses
              FROM users u
              LEFT JOIN player_ratings r
                ON r.user_id = u.id AND r.pool_key = 'RANKED_1V1'
              LEFT JOIN player_progression p
                ON p.user_id = u.id::text
              WHERE LOWER(u.username) LIKE ${likePattern}
              ORDER BY
                CASE
                  WHEN LOWER(u.username) = ${norm} THEN 0
                  WHEN LOWER(u.username) LIKE ${prefixPattern} THEN 1
                  ELSE 2
                END,
                COALESCE(r.mmr, 1000) DESC,
                u.username ASC
              LIMIT ${limit}
            `) as RawRow[];
          }
        } catch {
          // Backwards-compatible fallback before 004_friends_and_uid.sql / player_progression exists.
          rows = (await deps.sql`
            SELECT
              u.id,
              u.username,
              COALESCE(r.mmr, 1000) AS mmr,
              COALESCE(r.wins, 0) AS wins,
              COALESCE(r.losses, 0) AS losses
            FROM users u
            LEFT JOIN player_ratings r
              ON r.user_id = u.id AND r.pool_key = 'RANKED_1V1'
            WHERE LOWER(u.username) LIKE ${likePattern}
            ORDER BY
              CASE
                WHEN LOWER(u.username) = ${norm} THEN 0
                WHEN LOWER(u.username) LIKE ${prefixPattern} THEN 1
                ELSE 2
              END,
              COALESCE(r.mmr, 1000) DESC,
              u.username ASC
            LIMIT ${limit}
          `) as RawRow[];
        }

        players = await Promise.all(
          rows.map(async (row) => {
            const id = String(row.id);
            let avatarUrl = typeof row.avatar_url === 'string' && row.avatar_url ? row.avatar_url : null;
            let { level, xp, gamesPlayed, gamesWon } = row.prog_state
              ? parseProgressionStats(row.prog_state)
              : { level: 1, xp: 0, gamesPlayed: 0, gamesWon: 0 };

            // Only touch Redis if SQL lacked avatar or progression row.
            if (!avatarUrl) {
              try {
                const profileRaw = await deps.store.get(`user:profile:${id}`);
                if (profileRaw) {
                  const parsed = JSON.parse(profileRaw) as { avatarUrl?: string | null };
                  if (typeof parsed.avatarUrl === 'string' && parsed.avatarUrl) {
                    avatarUrl = parsed.avatarUrl;
                  }
                }
              } catch {
                // Non-fatal
              }
            }
            if (!row.prog_state) {
              try {
                const kvProg = await deps.store.get(`progression:state:${id}`);
                if (kvProg) {
                  const parsed = parseProgressionStats(kvProg);
                  level = parsed.level;
                  xp = parsed.xp;
                  gamesPlayed = parsed.gamesPlayed;
                  gamesWon = parsed.gamesWon;
                }
              } catch {
                // Non-fatal
              }
            }

            const sqlWins = Number(row.wins) || 0;
            const sqlLosses = Number(row.losses) || 0;
            const sqlMmr = Number(row.mmr) || 1000;
            const wins = Math.max(sqlWins, gamesWon);
            const losses = Math.max(sqlLosses, Math.max(0, gamesPlayed - gamesWon));

            return {
              id,
              playerUid: row.player_uid ? String(row.player_uid) : null,
              username: String(row.username),
              country: typeof row.country === 'string' && row.country.length === 2 ? row.country.toUpperCase() : null,
              avatarUrl,
              level,
              xp,
              mmr: computeDisplayRating(sqlMmr, sqlWins, sqlLosses, wins, losses),
              wins,
              losses,
            };
          })
        );

        searchMemCache.set(cacheKey, { data: players, expiresAt: Date.now() + SEARCH_MEM_TTL_MS });
        if (searchMemCache.size > 200) {
          const oldest = searchMemCache.keys().next().value;
          if (oldest) searchMemCache.delete(oldest);
        }
        try {
          await deps.store.set(cacheKey, JSON.stringify(players), SEARCH_CACHE_TTL_SEC);
        } catch {
          // Non-fatal
        }
      } catch {
        return c.json({ error: 'SEARCH_UNAVAILABLE', players: [] }, 503);
      }
    }

    // Overlay caller's live friendship status without poisoning shared cache.
    if (callerId && deps.sql && players.length > 0) {
      try {
        const ids = players.map((p) => p.id).filter((id) => id !== callerId);
        if (ids.length > 0) {
          const rels = (await deps.sql`
            SELECT user_id::text AS user_id, friend_id::text AS friend_id, status, requested_by::text AS requested_by
            FROM friendships
            WHERE (user_id = ${callerId}::uuid AND friend_id = ANY(${ids}::uuid[]))
               OR (friend_id = ${callerId}::uuid AND user_id = ANY(${ids}::uuid[]))
          `) as Array<{ user_id: string; friend_id: string; status: string; requested_by: string }>;

          const statusMap = new Map<string, FriendshipStatus>();
          for (const rel of rels) {
            const other = rel.user_id === callerId ? rel.friend_id : rel.user_id;
            if (rel.status === 'ACCEPTED') statusMap.set(other, 'ACCEPTED');
            else if (rel.status === 'BLOCKED') statusMap.set(other, 'BLOCKED');
            else if (rel.status === 'PENDING') {
              statusMap.set(other, rel.requested_by === callerId ? 'PENDING_OUT' : 'PENDING_IN');
            }
          }
          players = players.map((p) => ({
            ...p,
            friendshipStatus: p.id === callerId ? 'NONE' : statusMap.get(p.id) ?? 'NONE',
          }));
        }
      } catch {
        // friendships table may not exist yet before 004_friends_and_uid.sql.
      }
    }

    return c.json({ players, query: cleaned, cached: fromCache });
  });
}
