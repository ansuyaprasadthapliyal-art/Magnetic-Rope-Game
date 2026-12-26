import type { NeonSqlClient } from '@mrg/database/worker';

/** Cryptographically random 8-digit non-sequential player UID (10000000..99999999). */
export function generateRandomPlayerUid(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const val = 10000000 + (buf[0] % 90000000);
  return String(val);
}

/** Deterministic canonical ordering so (A,B) and (B,A) always share one row. */
export function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/** Parses both wrapped `{ state: { level, xp } }` and direct `{ level, xp }` JSON rows. */
export function parseProgressionLevelXp(raw: unknown): { level: number; xp: number } {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return { level: 1, xp: 0 };
    const candidate =
      'state' in (parsed as Record<string, unknown>) &&
      (parsed as { state?: unknown }).state &&
      typeof (parsed as { state?: unknown }).state === 'object'
        ? ((parsed as { state: Record<string, unknown> }).state)
        : (parsed as Record<string, unknown>);
    const lvlRaw = Number(candidate.level);
    const xpRaw = Number(candidate.xp);
    return {
      level: Number.isFinite(lvlRaw) && lvlRaw >= 1 ? Math.floor(lvlRaw) : 1,
      xp: Number.isFinite(xpRaw) && xpRaw >= 0 ? Math.floor(xpRaw) : 0,
    };
  } catch {
    return { level: 1, xp: 0 };
  }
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
