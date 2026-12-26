import type { Hono } from 'hono';
import { getRuntimeDeps, type Env } from '../env.js';
import { verifyJwt, type AuthTokenClaims } from '../jwt.js';
import { readProgression, writeProgression } from '../progression-store.js';
import { invalidateLeaderboardMemCache } from './leaderboard.js';
import { sanitizeProgressionState, type ProgressionState } from '@mrg/shared';

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function registerWorkerProgressionRoutes(app: Hono<{ Bindings: Env }>): void {
  // Fetch the signed-in Google user's authoritative progression state.
  app.get('/v1/progression', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    }

    const rec = await readProgression(deps, claims.sub);
    return c.json({ ok: true, state: rec.state, source: rec.source, savedAt: rec.savedAt });
  });

  // Sync client progression (level, xp, wins, gamesPlayed, currencies) to Postgres + Redis
  // so Leaderboard, Search, and Friends display real player stats instead of Lv.1 / 0 XP.
  app.post('/v1/progression/sync', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as { state?: Record<string, unknown> };
    const incoming = body?.state;
    if (!incoming || typeof incoming !== 'object') {
      return c.json({ error: 'INVALID_STATE' }, 400);
    }

    const sanitized = sanitizeProgressionState(incoming);
    if (!sanitized) {
      return c.json({ error: 'INVALID_STATE' }, 400);
    }

    const existing = await readProgression(deps, claims.sub);
    const prev = existing.state;

    // Never allow a stale device to overwrite a higher level/xp.
    const incomingRankScore = sanitized.level * 1_000_000 + sanitized.xp;
    const prevRankScore = prev ? prev.level * 1_000_000 + prev.xp : 0;

    const merged: ProgressionState = {
      ...sanitized,
      level: incomingRankScore >= prevRankScore ? sanitized.level : prev!.level,
      xp: incomingRankScore >= prevRankScore ? sanitized.xp : prev!.xp,
      gamesPlayed: Math.max(
        clampInt(sanitized.gamesPlayed, 0, 100_000, 0),
        prev ? prev.gamesPlayed : 0
      ),
      gamesWon: Math.max(
        clampInt(sanitized.gamesWon, 0, 100_000, 0),
        prev ? prev.gamesWon : 0
      ),
    };
    if (merged.gamesWon > merged.gamesPlayed) merged.gamesPlayed = merged.gamesWon;

    await writeProgression(deps, claims.sub, merged);

    // Clear leaderboard cache so updated level/XP appears immediately.
    invalidateLeaderboardMemCache();
    await Promise.allSettled([
      deps.store.del('leaderboard:top100:v4'),
      deps.store.del('leaderboard:top100:v3'),
      deps.store.del('leaderboard:top100:v2'),
      deps.store.del('leaderboard:top100:v1'),
    ]);

    return c.json({ ok: true, state: merged });
  });
}
