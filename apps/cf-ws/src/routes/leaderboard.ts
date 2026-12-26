import type { Hono } from 'hono';
import { getRuntimeDeps, type Env } from '../env.js';
import { verifyJwt, type AuthTokenClaims } from '../jwt.js';
import { ensureFriendsAndUidSchema, parseProgressionStats } from '../player-uid.js';

export interface LeaderboardEntry {
  rank: number;
  id: string;
  playerUid: string | null;
  username: string;
  avatarUrl: string | null;
  level: number;
  xp: number;
  mmr: number;
  wins: number;
  losses: number;
}

const LEADERBOARD_CACHE_KEY = 'leaderboard:top100:v3';
const LEADERBOARD_CACHE_TTL_SEC = 30;

export function registerWorkerLeaderboardRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/v1/leaderboard', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const rawQ = (c.req.query('q') ?? '').trim().toLowerCase().slice(0, 24);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    const callerId = claims && claims.provider === 'GOOGLE' ? claims.sub : null;

    let rankedAll: LeaderboardEntry[] | null = null;
    let cached = false;

    try {
      const cachedRaw = await deps.store.get(LEADERBOARD_CACHE_KEY);
      if (cachedRaw) {
        rankedAll = JSON.parse(cachedRaw) as LeaderboardEntry[];
        cached = true;
      }
    } catch {
      // Cache miss
    }

    if (!rankedAll) {
      if (!deps.sql) {
        return c.json({ top100: [], myRank: null, totalPlayers: 0, cached: false, offline: true });
      }
      try {
        await ensureFriendsAndUidSchema(deps.sql);
        const rows = (await deps.sql`
          SELECT
            u.id::text AS id,
            u.player_uid::text AS player_uid,
            u.username,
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
          LIMIT 2000
        `) as Array<{
          id: string;
          player_uid: string | null;
          username: string;
          avatar_url: string | null;
          prog_state: string | null;
          mmr: number | string;
          wins: number | string;
          losses: number | string;
        }>;

        const parsed = await Promise.all(
          rows.map(async (row) => {
            const prog = row.prog_state
              ? parseProgressionStats(row.prog_state)
              : { level: 1, xp: 0, gamesPlayed: 0, gamesWon: 0 };
            const wins = Math.max(Number(row.wins) || 0, prog.gamesWon);
            const losses = Math.max(Number(row.losses) || 0, Math.max(0, prog.gamesPlayed - prog.gamesWon));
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
            return {
              id: row.id,
              playerUid: row.player_uid ? String(row.player_uid) : null,
              username: String(row.username),
              avatarUrl,
              level: prog.level,
              xp: prog.xp,
              mmr: Number(row.mmr) || 1000,
              wins,
              losses,
            };
          })
        );

        parsed.sort((a, b) => {
          if (b.level !== a.level) return b.level - a.level;
          if (b.xp !== a.xp) return b.xp - a.xp;
          if (b.mmr !== a.mmr) return b.mmr - a.mmr;
          return a.username.localeCompare(b.username);
        });

        rankedAll = parsed.map((p, idx) => ({ ...p, rank: idx + 1 }));

        try {
          await deps.store.set(LEADERBOARD_CACHE_KEY, JSON.stringify(rankedAll), LEADERBOARD_CACHE_TTL_SEC);
        } catch {
          // Non-fatal
        }
      } catch {
        return c.json({ error: 'LEADERBOARD_UNAVAILABLE', top100: [], myRank: null, totalPlayers: 0 }, 503);
      }
    }

    const totalPlayers = rankedAll.length;
    const myRank = callerId ? rankedAll.find((p) => p.id === callerId) ?? null : null;

    let top100 = rankedAll.slice(0, 100);
    if (rawQ.length >= 2) {
      top100 = rankedAll
        .filter(
          (p) =>
            p.username.toLowerCase().includes(rawQ) ||
            (p.playerUid && p.playerUid.includes(rawQ))
        )
        .slice(0, 100);
    }

    return c.json({ top100, myRank, totalPlayers, cached });
  });
}
