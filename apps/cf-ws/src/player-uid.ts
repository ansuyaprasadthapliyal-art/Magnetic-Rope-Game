import type { NeonSqlClient } from '@mrg/database/worker';

export const OWNER_USER_ID = '9707b4ba-eb55-4dd4-8644-c39a586e1708';
export const OWNER_PLAYER_UID = '13551421';
export const RESERVED_UIDS = new Set<string>([OWNER_PLAYER_UID]);

/** Cryptographically random 8-digit non-sequential player UID (10000000..99999999), skipping reserved UIDs. */
export function generateRandomPlayerUid(): string {
  const buf = new Uint32Array(1);
  for (let i = 0; i < 16; i++) {
    crypto.getRandomValues(buf);
    const val = String(10000000 + (buf[0] % 90000000));
    if (!RESERVED_UIDS.has(val)) return val;
  }
  return String(20000000 + (buf[0] % 70000000));
}

/** Cryptographically random recovery code like "MRG-4829-X7K2" (no ambiguous chars 0/O/1/I). */
export function generateRecoveryCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  const seg = (start: number) =>
    Array.from(buf.slice(start, start + 4))
      .map((b) => chars[b % chars.length])
      .join('');
  return `MRG-${seg(0)}-${seg(4)}`;
}

/**
 * Computes a kid-friendly skill Rating for display.
 * Uses persisted Elo rating from player_ratings when present; otherwise derives
 * an accurate baseline from total wins/losses (1000 + 16*W - 8*L, floor 100).
 */
export function computeDisplayRating(
  sqlMmr: number,
  sqlWins: number,
  sqlLosses: number,
  mergedWins: number,
  mergedLosses: number
): number {
  const hasRealRow = sqlMmr !== 1000 || sqlWins > 0 || sqlLosses > 0;
  if (hasRealRow) return Math.max(100, Math.round(sqlMmr));
  if (mergedWins > 0 || mergedLosses > 0) {
    return Math.max(100, 1000 + mergedWins * 16 - mergedLosses * 8);
  }
  return 1000;
}

/** Updates both players' Elo rating (K=32, floor=100) after an online 1v1 match finish. */
export async function updateRatingsAfterMatch(
  sql: NeonSqlClient,
  winnerId: string,
  loserId: string
): Promise<void> {
  if (!winnerId || !loserId || winnerId === loserId) return;
  try {
    const rows = (await sql`
      SELECT user_id::text AS id, mmr, wins, losses
      FROM player_ratings
      WHERE pool_key = 'RANKED_1V1'
        AND user_id IN (${winnerId}::uuid, ${loserId}::uuid)
    `) as Array<{ id: string; mmr: number; wins: number; losses: number }>;
    const wRow = rows.find((r) => r.id === winnerId);
    const lRow = rows.find((r) => r.id === loserId);
    const wMmr = Number(wRow?.mmr) || 1000;
    const lMmr = Number(lRow?.mmr) || 1000;
    const expectedW = 1 / (1 + Math.pow(10, (lMmr - wMmr) / 400));
    const delta = Math.max(8, Math.round(32 * (1 - expectedW)));
    const nextWMmr = Math.max(100, wMmr + delta);
    const nextLMmr = Math.max(100, lMmr - Math.round(delta * 0.75));
    await Promise.all([
      sql`
        INSERT INTO player_ratings (user_id, pool_key, mmr, wins, losses)
        VALUES (${winnerId}::uuid, 'RANKED_1V1', ${nextWMmr}, ${(Number(wRow?.wins) || 0) + 1}, ${Number(wRow?.losses) || 0})
        ON CONFLICT (user_id, pool_key) DO UPDATE
          SET mmr = ${nextWMmr}, wins = player_ratings.wins + 1
      `,
      sql`
        INSERT INTO player_ratings (user_id, pool_key, mmr, wins, losses)
        VALUES (${loserId}::uuid, 'RANKED_1V1', ${nextLMmr}, ${Number(lRow?.wins) || 0}, ${(Number(lRow?.losses) || 0) + 1})
        ON CONFLICT (user_id, pool_key) DO UPDATE
          SET mmr = ${nextLMmr}, losses = player_ratings.losses + 1
      `,
    ]);
  } catch {
    // Non-fatal; never block match completion.
  }
}

/** Deterministic canonical ordering so (A,B) and (B,A) always share one row. */
export function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/** Parses level, xp, gamesPlayed, gamesWon from both wrapped and direct JSON rows. */
export function parseProgressionStats(raw: unknown): {
  level: number;
  xp: number;
  gamesPlayed: number;
  gamesWon: number;
} {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return { level: 1, xp: 0, gamesPlayed: 0, gamesWon: 0 };
    const candidate =
      'state' in (parsed as Record<string, unknown>) &&
      (parsed as { state?: unknown }).state &&
      typeof (parsed as { state?: unknown }).state === 'object'
        ? ((parsed as { state: Record<string, unknown> }).state)
        : (parsed as Record<string, unknown>);
    const lvlRaw = Number(candidate.level);
    const xpRaw = Number(candidate.xp);
    const playedRaw = Number(candidate.gamesPlayed);
    const wonRaw = Number(candidate.gamesWon);
    const gamesWon = Number.isFinite(wonRaw) && wonRaw >= 0 ? Math.floor(wonRaw) : 0;
    const gamesPlayed = Math.max(gamesWon, Number.isFinite(playedRaw) && playedRaw >= 0 ? Math.floor(playedRaw) : 0);
    return {
      level: Number.isFinite(lvlRaw) && lvlRaw >= 1 ? Math.floor(lvlRaw) : 1,
      xp: Number.isFinite(xpRaw) && xpRaw >= 0 ? Math.floor(xpRaw) : 0,
      gamesPlayed,
      gamesWon,
    };
  } catch {
    return { level: 1, xp: 0, gamesPlayed: 0, gamesWon: 0 };
  }
}

/** Parses both wrapped `{ state: { level, xp } }` and direct `{ level, xp }` JSON rows. */
export function parseProgressionLevelXp(raw: unknown): { level: number; xp: number } {
  const s = parseProgressionStats(raw);
  return { level: s.level, xp: s.xp };
}

let friendsUidSchemaReady: Promise<void> | null = null;

/**
 * Idempotent runtime migration matching 004_friends_and_uid.sql.
 * Ensures users.player_uid, its unique index, the friendships table, and
 * random 8-digit UIDs for all existing users exist on first use.
 */
export async function ensureFriendsAndUidSchema(sql: NeonSqlClient): Promise<void> {
  if (!friendsUidSchemaReady) {
    friendsUidSchemaReady = (async () => {
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS player_uid BIGINT`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS country VARCHAR(2)`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_code VARCHAR(16)`;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_recovery_code
          ON users (recovery_code)
          WHERE recovery_code IS NOT NULL
      `;
      // Allow two players to share the same display name; identity is strictly UUID + unique 8-digit player_uid.
      try {
        await sql`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_username_key`;
      } catch {
        // Ignore if already dropped or differently named.
      }
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_player_uid
          ON users (player_uid)
          WHERE player_uid IS NOT NULL
      `;

      // Permanently pin the verified owner account UUID to reserved UID 13551421.
      try {
        const conflict = (await sql`
          SELECT id::text AS id FROM users WHERE player_uid = ${OWNER_PLAYER_UID}::bigint
        `) as Array<{ id: string }>;
        if (conflict.length === 0 || conflict[0].id === OWNER_USER_ID) {
          await sql`
            UPDATE users
            SET player_uid = ${OWNER_PLAYER_UID}::bigint
            WHERE id::text = ${OWNER_USER_ID}
          `;
        }
      } catch (e) {
        console.error('owner uid pin skipped:', e);
      }

      // One-time cleanup requested by owner: remove Mamata Moitro_4439 (#29982502)
      try {
        const target = (await sql`
          SELECT id::text AS id FROM users
          WHERE player_uid = 29982502::bigint AND username = 'Mamata Moitro_4439'
        `) as Array<{ id: string }>;
        if (target.length > 0) {
          await sql`DELETE FROM player_progression WHERE user_id = ${target[0].id}`;
          await sql`DELETE FROM users WHERE id = ${target[0].id}::uuid`;
        }
      } catch (e) {
        console.error('cleanup skipped:', e);
      }

      // Backfill any existing users missing an 8-digit random numeric UID
      const missing = (await sql`
        SELECT id::text AS id FROM users WHERE player_uid IS NULL LIMIT 50
      `) as Array<{ id: string }>;
      for (const row of missing) {
        for (let attempt = 0; attempt < 10; attempt++) {
          const candidate = generateRandomPlayerUid();
          try {
            await sql`
              UPDATE users
              SET player_uid = ${candidate}::bigint
              WHERE id::text = ${row.id} AND player_uid IS NULL
            `;
            break;
          } catch {
            // Collision — retry with a fresh random 8-digit UID.
          }
        }
      }

      try {
        await sql`
          CREATE TABLE IF NOT EXISTS player_progression (
            user_id TEXT PRIMARY KEY,
            state TEXT NOT NULL,
            level INT NOT NULL DEFAULT 1,
            xp INT NOT NULL DEFAULT 0,
            games_played INT NOT NULL DEFAULT 0,
            games_won INT NOT NULL DEFAULT 0,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `;
        await sql`ALTER TABLE player_progression ADD COLUMN IF NOT EXISTS level INT NOT NULL DEFAULT 1`;
        await sql`ALTER TABLE player_progression ADD COLUMN IF NOT EXISTS xp INT NOT NULL DEFAULT 0`;
        await sql`ALTER TABLE player_progression ADD COLUMN IF NOT EXISTS games_played INT NOT NULL DEFAULT 0`;
        await sql`ALTER TABLE player_progression ADD COLUMN IF NOT EXISTS games_won INT NOT NULL DEFAULT 0`;
        await sql`
          CREATE INDEX IF NOT EXISTS idx_prog_leaderboard
            ON player_progression (level DESC, xp DESC, user_id ASC)
        `;
        // Backfill indexed columns for any existing progression rows still at default level/xp.
        const unindexed = (await sql`
          SELECT user_id, state FROM player_progression
          WHERE level = 1 AND xp = 0 AND games_played = 0
          LIMIT 200
        `) as Array<{ user_id: string; state: string }>;
        for (const r of unindexed) {
          const st = parseProgressionStats(r.state);
          if (st.level > 1 || st.xp > 0 || st.gamesPlayed > 0 || st.gamesWon > 0) {
            await sql`
              UPDATE player_progression
              SET level = ${st.level}, xp = ${st.xp}, games_played = ${st.gamesPlayed}, games_won = ${st.gamesWon}
              WHERE user_id = ${r.user_id}
            `;
          }
        }
      } catch (e) {
        console.error('player_progression create skipped:', e);
      }

      try {
        await sql`
          CREATE TABLE IF NOT EXISTS friendships (
            user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            friend_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            status        VARCHAR(16) NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'BLOCKED')),
            requested_by  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (user_id, friend_id),
            CHECK (user_id < friend_id)
          )
        `;
        await sql`CREATE INDEX IF NOT EXISTS idx_friendships_user_status ON friendships (user_id, status)`;
        await sql`CREATE INDEX IF NOT EXISTS idx_friendships_friend_status ON friendships (friend_id, status)`;
      } catch (e) {
        console.error('friendships create skipped:', e);
      }
    })().catch((err) => {
      friendsUidSchemaReady = null;
      throw err;
    });
  }
  return friendsUidSchemaReady;
}

/**
 * Ensures the given user has an 8-digit random numeric player_uid in Postgres.
 * Safe to call on login/lookup; returns null if migration hasn't run yet.
 */
export async function ensureUserPlayerUid(
  sql: NeonSqlClient,
  userId: string
): Promise<string | null> {
  try {
    await ensureFriendsAndUidSchema(sql);
    const existing = (await sql`
      SELECT player_uid::text AS uid FROM users WHERE id = ${userId}
    `) as Array<{ uid: string | null }>;
    if (existing.length > 0 && existing[0].uid) {
      return String(existing[0].uid);
    }
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateRandomPlayerUid();
      try {
        const updated = (await sql`
          UPDATE users
          SET player_uid = ${candidate}::bigint
          WHERE id = ${userId} AND player_uid IS NULL
          RETURNING player_uid::text AS uid
        `) as Array<{ uid: string | null }>;
        if (updated.length > 0 && updated[0].uid) return String(updated[0].uid);
        // Another concurrent request may have set it first.
        const check = (await sql`
          SELECT player_uid::text AS uid FROM users WHERE id = ${userId}
        `) as Array<{ uid: string | null }>;
        if (check.length > 0 && check[0].uid) return String(check[0].uid);
      } catch {
        // Unique constraint collision — retry with a fresh random 8-digit UID.
      }
    }
    return null;
  } catch {
    // Column player_uid may not exist yet before 004_friends_and_uid.sql is executed.
    return null;
  }
}
