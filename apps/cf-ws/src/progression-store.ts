import type { NeonSqlClient } from '@mrg/database/worker';
import type { RuntimeDeps } from './env.js';
import {
  normalizeProgression,
  sanitizeProgressionState,
  toServerProgressionState,
  type ProgressionState,
} from '@mrg/shared';

const STATE_KEY = (userId: string) => `progression:state:${userId}`;
const LOCK_KEY = (userId: string) => `progression:lock:${userId}`;
const EVENT_KEY = (userId: string, eventId: string) => `progression:event:${userId}:${eventId}`;
const AWARD_KEY = (roomId: string, userId: string) => `progression:award:${roomId}:${userId}`;

const EVENT_TTL_SECONDS = 86400 * 30;
const AWARD_TTL_SECONDS = 86400 * 30;
const LOCK_TTL_MS = 5000;

let tableReady: Promise<void> | null = null;

async function ensureProgressionTable(sql: NeonSqlClient): Promise<void> {
  if (!tableReady) {
    tableReady = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS player_progression (
          user_id TEXT PRIMARY KEY,
          state TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
    })().catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
}

export interface ProgressionRecord {
  state: ProgressionState | null;
  savedAt: number | null;
  source: 'SQL' | 'KV' | 'NEW';
}

/**
 * Reads a player's current authoritative level (defaults to 1 on miss/cold DB).
 */
export async function readPlayerLevel(deps: RuntimeDeps, userId: string): Promise<number> {
  try {
    const rec = await readProgression(deps, userId);
    const lvl = rec.state?.level;
    return typeof lvl === 'number' && Number.isFinite(lvl) && lvl >= 1 ? Math.floor(lvl) : 1;
  } catch {
    return 1;
  }
}

function parseStoredState(raw: unknown): ProgressionState | null {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    // Rows written before envelopes were introduced stored the state directly.
    const candidate =
      'state' in (parsed as Record<string, unknown>)
        ? (parsed as { state: unknown }).state
        : parsed;
    return sanitizeProgressionState(candidate);
  } catch {
    return null;
  }
}

export async function readProgression(
  deps: RuntimeDeps,
  userId: string
): Promise<ProgressionRecord> {
  if (deps.sql) {
    try {
      await ensureProgressionTable(deps.sql);
      const rows = (await deps.sql`
        SELECT state, (EXTRACT(EPOCH FROM updated_at) * 1000)::bigint AS updated
        FROM player_progression WHERE user_id = ${userId}
      `) as Array<{ state: string; updated: string | number | null }>;
      if (rows.length > 0) {
        const state = parseStoredState(rows[0].state);
        if (state) {
          return { state, savedAt: Number(rows[0].updated ?? 0) || null, source: 'SQL' };
        }
      }
    } catch {
      // Fall through to Redis/KV when Postgres is cold or unavailable.
    }
  }

  try {
    const raw = await deps.store.get(STATE_KEY(userId));
    if (raw) {
      const state = parseStoredState(raw);
      if (state) {
        let savedAt: number | null = null;
        try {
          savedAt = Number((JSON.parse(raw) as { savedAt?: number }).savedAt ?? 0) || null;
        } catch {
          savedAt = null;
        }
        return { state, savedAt, source: 'KV' };
      }
    }
  } catch {
    // Treat storage failure as "no record"; the client keeps its local copy.
  }

  return { state: null, savedAt: null, source: 'NEW' };
}

export async function writeProgression(
  deps: RuntimeDeps,
  userId: string,
  state: ProgressionState
): Promise<number> {
  const savedAt = Date.now();
  const payload = toServerProgressionState(state);
  const envelope = JSON.stringify({ state: payload, savedAt });

  const sqlWrite = deps.sql
    ? (async () => {
        await ensureProgressionTable(deps.sql!);
        try {
          await deps.sql!`
            INSERT INTO player_progression (user_id, state, level, xp, games_played, games_won, updated_at)
            VALUES (
              ${userId},
              ${JSON.stringify(payload)},
              ${payload.level},
              ${payload.xp},
              ${payload.gamesPlayed},
              ${payload.gamesWon},
              NOW()
            )
            ON CONFLICT (user_id) DO UPDATE
              SET state = EXCLUDED.state,
                  level = EXCLUDED.level,
                  xp = EXCLUDED.xp,
                  games_played = EXCLUDED.games_played,
                  games_won = EXCLUDED.games_won,
                  updated_at = NOW()
          `;
        } catch {
          // Backwards-compatible fallback before indexed columns are added.
          await deps.sql!`
            INSERT INTO player_progression (user_id, state, updated_at)
            VALUES (${userId}, ${JSON.stringify(payload)}, NOW())
            ON CONFLICT (user_id) DO UPDATE
              SET state = EXCLUDED.state, updated_at = NOW()
          `;
        }
      })()
    : Promise.resolve();

  await Promise.allSettled([
    deps.store.set(STATE_KEY(userId), envelope),
    Promise.race([
      sqlWrite,
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]),
  ]);

  return savedAt;
}

/**
 * Serialize progression mutations per user so two phones cannot double-claim
 * in the same instant. Returns null when the lock could not be acquired.
 */
export async function withProgressionLock<T>(
  deps: RuntimeDeps,
  userId: string,
  fn: () => Promise<T>
): Promise<T | null> {
  const key = LOCK_KEY(userId);
  for (let attempt = 0; attempt < 8; attempt++) {
    const acquired = await deps.store.acquireLock(key, LOCK_TTL_MS).catch(() => false);
    if (acquired) {
      try {
        return await fn();
      } finally {
        await deps.store.releaseLock(key).catch(() => {});
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  return null;
}

/** True the first time this id is seen; false for retries. */
export async function consumeProgressionOnce(
  deps: RuntimeDeps,
  userId: string,
  eventId: string
): Promise<boolean> {
  const key = EVENT_KEY(userId, eventId);
  return deps.store.acquireLock(key, EVENT_TTL_SECONDS * 1000).catch(() => false);
}

/** True the first time this player is rewarded for this room. */
export async function consumeMatchAward(
  deps: RuntimeDeps,
  roomId: string,
  userId: string
): Promise<boolean> {
  const key = AWARD_KEY(roomId, userId);
  return deps.store.acquireLock(key, AWARD_TTL_SECONDS * 1000).catch(() => false);
}

export interface OnlineMatchVerification {
  /** The user is a human player in a finished room. */
  verified: boolean;
  /** Server-declared winner, when the room still has its result record. */
  winnerId?: string | null;
}

export async function verifyOnlineMatch(
  deps: RuntimeDeps,
  roomId: string,
  userId: string
): Promise<OnlineMatchVerification> {
  try {
    const [roomRaw, overRaw] = await Promise.all([
      deps.store.get(`room:state:${roomId}`),
      deps.store.get(`room:over:${roomId}`),
    ]);
    if (!roomRaw) return { verified: false };
    const room = JSON.parse(roomRaw) as {
      phase?: string;
      players?: Array<{ id?: string; isBot?: boolean }>;
    };
    const player = (room.players ?? []).find((p) => p.id === userId);
    if (!player || player.isBot) return { verified: false };
    if (room.phase !== 'FINISHED') return { verified: false };
    const over = overRaw
      ? (JSON.parse(overRaw) as { winnerId?: string })
      : null;
    return { verified: true, winnerId: over?.winnerId ?? null };
  } catch {
    return { verified: false };
  }
}

/** Normalize with the server clock so a wrong device clock cannot farm a day. */
export function normalizeOnServer(raw: unknown): ProgressionState {
  return normalizeProgression(raw, { now: Date.now() }).state;
}
