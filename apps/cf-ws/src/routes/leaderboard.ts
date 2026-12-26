import type { Hono } from 'hono';
import { getRuntimeDeps, type Env } from '../env.js';
import { verifyJwt, type AuthTokenClaims } from '../jwt.js';
import {
  computeDisplayRating,
  ensureFriendsAndUidSchema,
  parseProgressionStats,
} from '../player-uid.js';

export interface LeaderboardEntry {
  rank: number;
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
}

const LEADERBOARD_CACHE_KEY = 'leaderboard:top100:v6';
const LEADERBOARD_REDIS_TTL_SEC = 300; // 5 minutes
const LEADERBOARD_MEM_TTL_MS = 30_000; // 30 seconds in-isolate RAM cache

let memCache: { top100: LeaderboardEntry[]; totalPlayers: number; expiresAt: number } | null = null;

export function invalidateLeaderboardMemCache(): void {
  memCache = null;
}

type RawLbRow = {
  id: string;
  player_uid: string | null;
  username: string;
  country: string | null;
  avatar_url: string | null;
  level: number | string | null;
  xp: number | string | null;
  games_played: number | string | null;
  games_won: number | string | null;
  prog_state?: string | null;
  mmr: number | string;
  wins: number | string;
  losses: number | string;
};

async function hydrateRow(
  deps: ReturnType<typeof getRuntimeDeps>,
  row: RawLbRow,
  rank: number
): Promise<LeaderboardEntry> {
  let level = Number(row.level) || 1;
  let xp = Number(row.xp) || 0;
  let gamesPlayed = Number(row.games_played) || 0;
  let gamesWon = Number(row.games_won) || 0;

  if (row.prog_state && level === 1 && xp === 0 && gamesPlayed === 0) {
    const parsed = parseProgressionStats(row.prog_state);
    level = parsed.level;
    xp = parsed.xp;
    gamesPlayed = parsed.gamesPlayed;
    gamesWon = parsed.gamesWon;
  }

  let avatarUrl = typeof row.avatar_url === 'string' && row.avatar_url ? row.avatar_url : null;
  if (!avatarUrl) {
    try {
      const profileRaw = await deps.store.get(`user:profile:${row.id}`);
      if (profileRaw) {
        const cachedProf = JSON.parse(profileRaw) as { avatarUrl?: string | null };
        if (typeof cachedProf.avatarUrl === 'string' && cachedProf.avatarUrl) {
          avatarUrl = cachedProf.avatarUrl;
        }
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
    rank,
    id: row.id,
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
}

export function registerWorkerLeaderboardRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/v1/leaderboard', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const rawQ = (c.req.query('q') ?? '').trim().toLowerCase().slice(0, 24);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    const callerId = claims ? claims.sub : null;

    // Search path: direct indexed SQL lookup across ALL players (no 2,000-row ceiling)
    if (rawQ.length >= 2) {
      if (!deps.sql) return c.json({ top100: [], myRank: null, totalPlayers: 0, cached: false, offline: true });
      try {
        const likeQ = `%${rawQ}%`;
        const rows = (await deps.sql`
          SELECT
            u.id::text AS id,
            u.player_uid::text AS player_uid,
            u.username,
            u.country,
            u.avatar_url,
            COALESCE(p.level, 1) AS level,
            COALESCE(p.xp, 0) AS xp,
            COALESCE(p.games_played, 0) AS games_played,
            COALESCE(p.games_won, 0) AS games_won,
            p.state AS prog_state,
            COALESCE(r.mmr, 1000) AS mmr,
            COALESCE(r.wins, 0) AS wins,
            COALESCE(r.losses, 0) AS losses
          FROM users u
          LEFT JOIN player_ratings r ON r.user_id = u.id AND r.pool_key = 'RANKED_1V1'
          LEFT JOIN player_progression p ON p.user_id = u.id::text
          WHERE LOWER(u.username) LIKE ${likeQ}
             OR u.player_uid::text LIKE ${likeQ}
          ORDER BY COALESCE(p.level, 1) DESC, COALESCE(p.xp, 0) DESC, COALESCE(r.mmr, 1000) DESC, u.id ASC
          LIMIT 50
        `) as RawLbRow[];

        const results = await Promise.all(
          rows.map(async (row) => {
            const entry = await hydrateRow(deps, row, 0);
            // Compute exact global rank for each matched player so even #7,84,219 shows correctly.
            try {
              const rankRes = (await deps.sql!`
                SELECT 1 + COUNT(*)::int AS my_rank
                FROM player_progression
                WHERE level > ${entry.level}
                   OR (level = ${entry.level} AND xp > ${entry.xp})
                   OR (level = ${entry.level} AND xp = ${entry.xp} AND user_id < ${entry.id})
              `) as Array<{ my_rank: number | string }>;
              entry.rank = Number(rankRes[0]?.my_rank ?? 1);
            } catch {
              entry.rank = 1;
            }
            return entry;
          })
        );
        return c.json({ top100: results, myRank: null, totalPlayers: memCache?.totalPlayers ?? results.length, cached: false });
      } catch {
        return c.json({ error: 'LEADERBOARD_UNAVAILABLE', top100: [], myRank: null, totalPlayers: 0 }, 503);
      }
    }

    let top100: LeaderboardEntry[] | null = null;
    let totalPlayers = 0;
    let cacheSource: 'mem' | 'redis' | 'sql' = 'sql';

    // 1. In-Worker RAM cache (~0ms)
    if (memCache && memCache.expiresAt > Date.now()) {
      top100 = memCache.top100;
      totalPlayers = memCache.totalPlayers;
      cacheSource = 'mem';
    }

    // 2. Shared Upstash Redis cache (5-min TTL)
    if (!top100) {
      try {
        const cachedRaw = await deps.store.get(LEADERBOARD_CACHE_KEY);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as { top100: LeaderboardEntry[]; totalPlayers: number };
          top100 = parsed.top100;
          totalPlayers = parsed.totalPlayers;
          memCache = { top100, totalPlayers, expiresAt: Date.now() + LEADERBOARD_MEM_TTL_MS };
          cacheSource = 'redis';
        }
      } catch {
        // Cache miss
      }
    }

    // 3. True SQL LIMIT 100 using composite index idx_prog_leaderboard (O(1) RAM at 8L+ players!)
    if (!top100) {
      if (!deps.sql) {
        return c.json({ top100: [], myRank: null, totalPlayers: 0, cached: false, offline: true });
      }
      try {
        const runTop = async () =>
          Promise.all([
            deps.sql!`
              SELECT
                u.id::text AS id,
                u.player_uid::text AS player_uid,
                u.username,
                u.country,
                u.avatar_url,
                COALESCE(p.level, 1) AS level,
                COALESCE(p.xp, 0) AS xp,
                COALESCE(p.games_played, 0) AS games_played,
                COALESCE(p.games_won, 0) AS games_won,
                p.state AS prog_state,
                COALESCE(r.mmr, 1000) AS mmr,
                COALESCE(r.wins, 0) AS wins,
                COALESCE(r.losses, 0) AS losses
              FROM users u
              LEFT JOIN player_ratings r ON r.user_id = u.id AND r.pool_key = 'RANKED_1V1'
              LEFT JOIN player_progression p ON p.user_id = u.id::text
              ORDER BY COALESCE(p.level, 1) DESC, COALESCE(p.xp, 0) DESC, COALESCE(r.mmr, 1000) DESC, u.id ASC
              LIMIT 100
            `,
            deps.sql!`SELECT COUNT(*)::int AS cnt FROM users`,
          ]);

        let topRes: unknown;
        let countRes: unknown;
        try {
          [topRes, countRes] = await runTop();
        } catch {
          await ensureFriendsAndUidSchema(deps.sql);
          [topRes, countRes] = await runTop();
        }

        const rows = topRes as RawLbRow[];
        totalPlayers = Number((countRes as Array<{ cnt: number | string }>)[0]?.cnt ?? rows.length);
        top100 = await Promise.all(rows.map((row, idx) => hydrateRow(deps, row, idx + 1)));

        memCache = { top100, totalPlayers, expiresAt: Date.now() + LEADERBOARD_MEM_TTL_MS };
        try {
          await deps.store.set(
            LEADERBOARD_CACHE_KEY,
            JSON.stringify({ top100, totalPlayers }),
            LEADERBOARD_REDIS_TTL_SEC
          );
        } catch {
          // Non-fatal
        }
      } catch {
        return c.json({ error: 'LEADERBOARD_UNAVAILABLE', top100: [], myRank: null, totalPlayers: 0 }, 503);
      }
    }

    // Exact global rank for signed-in caller — works even if ranked #7,84,219!
    let myRank: LeaderboardEntry | null = callerId ? top100.find((p) => p.id === callerId) ?? null : null;
    if (callerId && !myRank && deps.sql) {
      try {
        const myRows = (await deps.sql`
          SELECT
            u.id::text AS id,
            u.player_uid::text AS player_uid,
            u.username,
            u.country,
            u.avatar_url,
            COALESCE(p.level, 1) AS level,
            COALESCE(p.xp, 0) AS xp,
            COALESCE(p.games_played, 0) AS games_played,
            COALESCE(p.games_won, 0) AS games_won,
            p.state AS prog_state,
            COALESCE(r.mmr, 1000) AS mmr,
            COALESCE(r.wins, 0) AS wins,
            COALESCE(r.losses, 0) AS losses
          FROM users u
          LEFT JOIN player_ratings r ON r.user_id = u.id AND r.pool_key = 'RANKED_1V1'
          LEFT JOIN player_progression p ON p.user_id = u.id::text
          WHERE u.id = ${callerId}::uuid
        `) as RawLbRow[];
        if (myRows.length > 0) {
          const entry = await hydrateRow(deps, myRows[0], 0);
          const rankRes = (await deps.sql`
            SELECT 1 + COUNT(*)::int AS my_rank
            FROM player_progression
            WHERE level > ${entry.level}
               OR (level = ${entry.level} AND xp > ${entry.xp})
               OR (level = ${entry.level} AND xp = ${entry.xp} AND user_id < ${entry.id})
          `) as Array<{ my_rank: number | string }>;
          entry.rank = Number(rankRes[0]?.my_rank ?? totalPlayers);
          myRank = entry;
        }
      } catch {
        // Non-fatal
      }
    }

    c.header('Cache-Control', 'public, max-age=20, stale-while-revalidate=120');
    return c.json({
      top100,
      myRank,
      totalPlayers,
      cached: cacheSource !== 'sql',
      cacheSource,
    });
  });
}
