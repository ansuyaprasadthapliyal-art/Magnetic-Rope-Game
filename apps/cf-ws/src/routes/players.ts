import type { Hono } from 'hono';
import { getRuntimeDeps, type Env } from '../env.js';

export interface PlayerSearchRow {
  id: string;
  username: string;
  mmr: number;
  wins: number;
  losses: number;
}

const SEARCH_CACHE_TTL_SEC = 20;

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

    const norm = cleaned.toLowerCase();
    const cacheKey = `search:players:${norm}:${limit}`;
    const deps = getRuntimeDeps(c.env, c.req.url);

    // 1. Short-TTL Upstash Redis cache protects Neon free tier from typing bursts.
    try {
      const cachedRaw = await deps.store.get(cacheKey);
      if (cachedRaw) {
        const players = JSON.parse(cachedRaw) as PlayerSearchRow[];
        return c.json({ players, query: cleaned, cached: true });
      }
    } catch {
      // Cache miss / Redis hiccup — fall through to DB.
    }

    if (!deps.sql) {
      return c.json({ players: [], query: cleaned, cached: false, offline: true });
    }

    const likePattern = `%${norm}%`;
    const prefixPattern = `${norm}%`;

    try {
      const rows = (await deps.sql`
        SELECT
          u.id,
          u.username,
          COALESCE(r.mmr, 1000) AS mmr,
          COALESCE(r.wins, 0) AS wins,
          COALESCE(r.losses, 0) AS losses
        FROM users u
        LEFT JOIN player_ratings r
          ON r.user_id = u.id AND r.pool_key = 'global'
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
      `) as Array<{
        id: string;
        username: string;
        mmr: number | string;
        wins: number | string;
        losses: number | string;
      }>;

      const players: PlayerSearchRow[] = rows.map((row) => ({
        id: String(row.id),
        username: String(row.username),
        mmr: Number(row.mmr) || 1000,
        wins: Number(row.wins) || 0,
        losses: Number(row.losses) || 0,
      }));

      try {
        await deps.store.set(cacheKey, JSON.stringify(players), SEARCH_CACHE_TTL_SEC);
      } catch {
        // Non-fatal cache write error
      }

      return c.json({ players, query: cleaned, cached: false });
    } catch {
      return c.json({ error: 'SEARCH_UNAVAILABLE', players: [] }, 503);
    }
  });
}
