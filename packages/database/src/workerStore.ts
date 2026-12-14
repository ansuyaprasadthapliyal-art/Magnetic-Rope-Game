import { Redis } from '@upstash/redis/cloudflare';
import { neon } from '@neondatabase/serverless';

export interface WorkerKeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  zadd(key: string, score: number, member: string): Promise<void>;
  zrem(key: string, member: string): Promise<void>;
  zrangeByScore(key: string, min: number, max: number): Promise<string[]>;
  acquireLock(key: string, ttlMs: number): Promise<boolean>;
  releaseLock(key: string): Promise<void>;
}

export type NeonSqlClient = ReturnType<typeof neon>;

export function createNeonSql(connectionString?: string): NeonSqlClient | null {
  if (!connectionString) return null;
  return neon(connectionString);
}

/**
 * Upstash HTTP REST Redis store for Cloudflare Workers (zero raw TCP).
 */
export class UpstashHttpRedisStore implements WorkerKeyValueStore {
  private redis: Redis;

  constructor(url: string, token: string) {
    this.redis = new Redis({ url, token });
  }

  async get(key: string): Promise<string | null> {
    const val = await this.redis.get<unknown>(key);
    if (val === null || val === undefined) return null;
    return typeof val === 'string' ? val : JSON.stringify(val);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds && ttlSeconds > 0) {
      await this.redis.set(key, value, { ex: ttlSeconds });
    } else {
      await this.redis.set(key, value);
    }
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    await this.redis.zadd(key, { score, member });
  }

  async zrem(key: string, member: string): Promise<void> {
    await this.redis.zrem(key, member);
  }

  async zrangeByScore(key: string, min: number, max: number): Promise<string[]> {
    const res = await this.redis.zrange<string[]>(key, min, max, { byScore: true });
    return Array.isArray(res) ? res.map(String) : [];
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    const ok = await this.redis.set(key, '1', { nx: true, px: ttlMs });
    return ok === 'OK';
  }

  async releaseLock(key: string): Promise<void> {
    await this.redis.del(key);
  }
}

/**
 * Neon Serverless HTTP Postgres KV fallback store for Cloudflare Workers.
 * Automatically backs up Upstash Redis when Redis fails or hits quota.
 */
export class NeonPostgresKvStore implements WorkerKeyValueStore {
  private sql: NeonSqlClient;
  private schemaReady = false;

  constructor(sql: NeonSqlClient) {
    this.sql = sql;
  }

  private async ensureSchema(): Promise<void> {
    if (this.schemaReady) return;
    await this.sql`
      CREATE TABLE IF NOT EXISTS mrg_kv_store (
        key TEXT PRIMARY KEY,
        val TEXT NOT NULL,
        expires_at BIGINT NULL
      )
    `;
    await this.sql`
      CREATE TABLE IF NOT EXISTS mrg_kv_zset (
        zkey TEXT NOT NULL,
        member TEXT NOT NULL,
        score DOUBLE PRECISION NOT NULL,
        PRIMARY KEY (zkey, member)
      )
    `;
    this.schemaReady = true;
  }

  async get(key: string): Promise<string | null> {
    await this.ensureSchema();
    const rows = (await this.sql`
      SELECT val, expires_at FROM mrg_kv_store WHERE key = ${key}
    `) as Array<{ val: string; expires_at: string | number | null }>;
    if (rows.length === 0) return null;
    const row = rows[0];
    if (row.expires_at !== null && Number(row.expires_at) < Date.now()) {
      await this.sql`DELETE FROM mrg_kv_store WHERE key = ${key}`.catch(() => {});
      return null;
    }
    return row.val;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    await this.ensureSchema();
    const expiresAt = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    await this.sql`
      INSERT INTO mrg_kv_store (key, val, expires_at)
      VALUES (${key}, ${value}, ${expiresAt})
      ON CONFLICT (key) DO UPDATE SET val = EXCLUDED.val, expires_at = EXCLUDED.expires_at
    `;
  }

  async del(key: string): Promise<void> {
    await this.ensureSchema();
    await this.sql`DELETE FROM mrg_kv_store WHERE key = ${key}`;
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    await this.ensureSchema();
    await this.sql`
      INSERT INTO mrg_kv_zset (zkey, member, score)
      VALUES (${key}, ${member}, ${score})
      ON CONFLICT (zkey, member) DO UPDATE SET score = EXCLUDED.score
    `;
  }

  async zrem(key: string, member: string): Promise<void> {
    await this.ensureSchema();
    await this.sql`DELETE FROM mrg_kv_zset WHERE zkey = ${key} AND member = ${member}`;
  }

  async zrangeByScore(key: string, min: number, max: number): Promise<string[]> {
    await this.ensureSchema();
    const rows = (await this.sql`
      SELECT member FROM mrg_kv_zset
      WHERE zkey = ${key} AND score >= ${min} AND score <= ${max}
      ORDER BY score ASC
    `) as Array<{ member: string }>;
    return rows.map((r) => r.member);
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    await this.ensureSchema();
    const now = Date.now();
    const expiresAt = now + ttlMs;
    const rows = (await this.sql`
      INSERT INTO mrg_kv_store (key, val, expires_at)
      VALUES (${key}, '1', ${expiresAt})
      ON CONFLICT (key) DO UPDATE
        SET val = '1', expires_at = EXCLUDED.expires_at
        WHERE mrg_kv_store.expires_at IS NOT NULL AND mrg_kv_store.expires_at < ${now}
      RETURNING key
    `) as Array<{ key: string }>;
    return rows.length > 0;
  }

  async releaseLock(key: string): Promise<void> {
    await this.ensureSchema();
    await this.sql`DELETE FROM mrg_kv_store WHERE key = ${key}`;
  }
}

/**
 * In-memory fallback when neither Redis nor Postgres env vars are configured.
 */
export class WorkerMemoryStore implements WorkerKeyValueStore {
  private kv = new Map<string, { val: string; exp: number | null }>();
  private zsets = new Map<string, Map<string, number>>();

  async get(key: string): Promise<string | null> {
    const entry = this.kv.get(key);
    if (!entry) return null;
    if (entry.exp !== null && entry.exp < Date.now()) {
      this.kv.delete(key);
      return null;
    }
    return entry.val;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const exp = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    this.kv.set(key, { val: value, exp });
  }

  async del(key: string): Promise<void> {
    this.kv.delete(key);
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    let z = this.zsets.get(key);
    if (!z) {
      z = new Map();
      this.zsets.set(key, z);
    }
    z.set(member, score);
  }

  async zrem(key: string, member: string): Promise<void> {
    this.zsets.get(key)?.delete(member);
  }

  async zrangeByScore(key: string, min: number, max: number): Promise<string[]> {
    const z = this.zsets.get(key);
    if (!z) return [];
    return [...z.entries()]
      .filter(([, s]) => s >= min && s <= max)
      .sort((a, b) => a[1] - b[1])
      .map(([m]) => m);
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    const cur = this.kv.get(key);
    const now = Date.now();
    if (cur && (cur.exp === null || cur.exp >= now)) return false;
    this.kv.set(key, { val: '1', exp: now + ttlMs });
    return true;
  }

  async releaseLock(key: string): Promise<void> {
    this.kv.delete(key);
  }
}

/**
 * Circuit-breaker store: uses primary (Upstash HTTP Redis) at full speed, and
 * automatically fails over to fallback (Neon Serverless SQL) for 30s if primary errors.
 */
export class WorkerResilientStore implements WorkerKeyValueStore {
  private primary: WorkerKeyValueStore;
  private fallback: WorkerKeyValueStore;
  private fallbackUntilMs = 0;

  constructor(primary: WorkerKeyValueStore, fallback: WorkerKeyValueStore) {
    this.primary = primary;
    this.fallback = fallback;
  }

  private async run<T>(op: (store: WorkerKeyValueStore) => Promise<T>): Promise<T> {
    if (Date.now() < this.fallbackUntilMs) {
      return op(this.fallback);
    }
    try {
      return await Promise.race([
        op(this.primary),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('REDIS_OP_TIMEOUT')), 2500)
        ),
      ]);
    } catch {
      this.fallbackUntilMs = Date.now() + 30_000;
      return op(this.fallback);
    }
  }

  get(key: string) {
    return this.run((s) => s.get(key));
  }
  set(key: string, value: string, ttlSeconds?: number) {
    return this.run((s) => s.set(key, value, ttlSeconds));
  }
  del(key: string) {
    return this.run((s) => s.del(key));
  }
  zadd(key: string, score: number, member: string) {
    return this.run((s) => s.zadd(key, score, member));
  }
  zrem(key: string, member: string) {
    return this.run((s) => s.zrem(key, member));
  }
  zrangeByScore(key: string, min: number, max: number) {
    return this.run((s) => s.zrangeByScore(key, min, max));
  }
  acquireLock(key: string, ttlMs: number) {
    return this.run((s) => s.acquireLock(key, ttlMs));
  }
  releaseLock(key: string) {
    return this.run((s) => s.releaseLock(key));
  }
}
