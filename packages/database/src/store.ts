import Redis from 'ioredis';
import type { Pool } from 'pg';

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  zadd(key: string, score: number, member: string): Promise<void>;
  zrem(key: string, member: string): Promise<void>;
  zrangeByScore(key: string, min: number, max: number): Promise<string[]>;
  acquireLock(key: string, ttlMs: number): Promise<boolean>;
  releaseLock(key: string): Promise<void>;
  publish(channel: string, message: string): Promise<void>;
  subscribe(channel: string, handler: (message: string) => void): Promise<() => Promise<void>>;
}

/**
 * Production Redis-backed store (works with Upstash Redis & local Docker Redis).
 */
export class RedisStore implements KeyValueStore {
  private client: Redis;
  private subClient: Redis | null = null;
  private redisUrl: string;

  constructor(redisUrl: string) {
    this.redisUrl = redisUrl;
    this.client = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      connectTimeout: 3000,
    });
  }

  private getSubClient(): Redis {
    if (!this.subClient) {
      this.subClient = new Redis(this.redisUrl, {
        maxRetriesPerRequest: 2,
        connectTimeout: 3000,
      });
    }
    return this.subClient;
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds && ttlSeconds > 0) {
      await this.client.set(key, value, 'EX', ttlSeconds);
    } else {
      await this.client.set(key, value);
    }
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    await this.client.zadd(key, score, member);
  }

  async zrem(key: string, member: string): Promise<void> {
    await this.client.zrem(key, member);
  }

  async zrangeByScore(key: string, min: number, max: number): Promise<string[]> {
    return this.client.zrangebyscore(key, min, max);
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    const res = await this.client.set(key, '1', 'PX', ttlMs, 'NX');
    return res === 'OK';
  }

  async releaseLock(key: string): Promise<void> {
    await this.client.del(key);
  }

  async publish(channel: string, message: string): Promise<void> {
    await this.client.publish(channel, message);
  }

  async subscribe(
    channel: string,
    handler: (message: string) => void
  ): Promise<() => Promise<void>> {
    const sub = this.getSubClient();
    const listener = (ch: string, msg: string) => {
      if (ch === channel) handler(msg);
    };
    sub.on('message', listener);
    await sub.subscribe(channel);
    return async () => {
      sub.off('message', listener);
      await sub.unsubscribe(channel);
    };
  }
}

/**
 * Zero-dependency in-memory store for unit tests & single-process dev without Docker.
 */
export class InMemoryStore implements KeyValueStore {
  private kv = new Map<string, { val: string; expiresAt: number | null }>();
  private zsets = new Map<string, Map<string, number>>();
  private listeners = new Map<string, Set<(msg: string) => void>>();

  async get(key: string): Promise<string | null> {
    const entry = this.kv.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.kv.delete(key);
      return null;
    }
    return entry.val;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    this.kv.set(key, {
      val: value,
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  async del(key: string): Promise<void> {
    this.kv.delete(key);
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    let set = this.zsets.get(key);
    if (!set) {
      set = new Map();
      this.zsets.set(key, set);
    }
    set.set(member, score);
  }

  async zrem(key: string, member: string): Promise<void> {
    this.zsets.get(key)?.delete(member);
  }

  async zrangeByScore(key: string, min: number, max: number): Promise<string[]> {
    const set = this.zsets.get(key);
    if (!set) return [];
    return Array.from(set.entries())
      .filter(([, score]) => score >= min && score <= max)
      .sort((a, b) => a[1] - b[1])
      .map(([member]) => member);
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    const existing = await this.get(key);
    if (existing !== null) return false;
    this.kv.set(key, { val: '1', expiresAt: Date.now() + ttlMs });
    return true;
  }

  async releaseLock(key: string): Promise<void> {
    this.kv.delete(key);
  }

  async publish(channel: string, message: string): Promise<void> {
    const set = this.listeners.get(channel);
    if (!set) return;
    for (const fn of set) {
      fn(message);
    }
  }

  async subscribe(
    channel: string,
    handler: (message: string) => void
  ): Promise<() => Promise<void>> {
    let set = this.listeners.get(channel);
    if (!set) {
      set = new Set();
      this.listeners.set(channel, set);
    }
    set.add(handler);
    return async () => {
      set?.delete(handler);
    };
  }
}

/**
 * Self-owned Neon Postgres-backed KeyValueStore (zero extra servers/cost).
 * Automatically initializes `mrg_kv_store` and `mrg_kv_zset` tables on first use.
 */
export class PostgresKvStore implements KeyValueStore {
  private pool: Pool;
  private schemaReady: Promise<void> | null = null;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  private async ensureSchema(): Promise<void> {
    if (!this.schemaReady) {
      this.schemaReady = (async () => {
        await this.pool.query(`
          CREATE TABLE IF NOT EXISTS mrg_kv_store (
            key TEXT PRIMARY KEY,
            val TEXT NOT NULL,
            expires_at BIGINT
          );
        `);
        await this.pool.query(`
          CREATE TABLE IF NOT EXISTS mrg_kv_zset (
            zkey TEXT NOT NULL,
            member TEXT NOT NULL,
            score DOUBLE PRECISION NOT NULL,
            PRIMARY KEY (zkey, member)
          );
        `);
      })().catch((err) => {
        this.schemaReady = null;
        throw err;
      });
    }
    return this.schemaReady;
  }

  async get(key: string): Promise<string | null> {
    await this.ensureSchema();
    const res = await this.pool.query<{ val: string; expires_at: string | null }>(
      `SELECT val, expires_at FROM mrg_kv_store WHERE key = $1`,
      [key]
    );
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    if (row.expires_at !== null && Number(row.expires_at) < Date.now()) {
      await this.pool.query(`DELETE FROM mrg_kv_store WHERE key = $1`, [key]).catch(() => {});
      return null;
    }
    return row.val;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    await this.ensureSchema();
    const expiresAt = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    await this.pool.query(
      `INSERT INTO mrg_kv_store (key, val, expires_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (key) DO UPDATE SET val = EXCLUDED.val, expires_at = EXCLUDED.expires_at`,
      [key, value, expiresAt]
    );
  }

  async del(key: string): Promise<void> {
    await this.ensureSchema();
    await this.pool.query(`DELETE FROM mrg_kv_store WHERE key = $1`, [key]);
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    await this.ensureSchema();
    await this.pool.query(
      `INSERT INTO mrg_kv_zset (zkey, member, score)
       VALUES ($1, $2, $3)
       ON CONFLICT (zkey, member) DO UPDATE SET score = EXCLUDED.score`,
      [key, member, score]
    );
  }

  async zrem(key: string, member: string): Promise<void> {
    await this.ensureSchema();
    await this.pool.query(`DELETE FROM mrg_kv_zset WHERE zkey = $1 AND member = $2`, [key, member]);
  }

  async zrangeByScore(key: string, min: number, max: number): Promise<string[]> {
    await this.ensureSchema();
    const res = await this.pool.query<{ member: string }>(
      `SELECT member FROM mrg_kv_zset
       WHERE zkey = $1 AND score >= $2 AND score <= $3
       ORDER BY score ASC`,
      [key, min, max]
    );
    return res.rows.map((r) => r.member);
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    await this.ensureSchema();
    const now = Date.now();
    const expiresAt = now + ttlMs;
    const res = await this.pool.query(
      `INSERT INTO mrg_kv_store (key, val, expires_at)
       VALUES ($1, '1', $2)
       ON CONFLICT (key) DO UPDATE
         SET val = '1', expires_at = EXCLUDED.expires_at
         WHERE mrg_kv_store.expires_at IS NOT NULL AND mrg_kv_store.expires_at < $3
       RETURNING key`,
      [key, expiresAt, now]
    );
    return res.rows.length > 0;
  }

  async releaseLock(key: string): Promise<void> {
    await this.ensureSchema();
    await this.pool.query(`DELETE FROM mrg_kv_store WHERE key = $1`, [key]);
  }

  async publish(): Promise<void> {}

  async subscribe(): Promise<() => Promise<void>> {
    return async () => {};
  }
}

/**
 * Circuit-breaker store: uses primary (Upstash Redis) at full speed, and
 * automatically fails over to fallback (Neon Postgres) for 30s if primary errors.
 */
export class ResilientStore implements KeyValueStore {
  private primary: KeyValueStore;
  private fallback: KeyValueStore;
  private fallbackUntilMs = 0;

  constructor(primary: KeyValueStore, fallback: KeyValueStore) {
    this.primary = primary;
    this.fallback = fallback;
  }

  private async run<T>(op: (store: KeyValueStore) => Promise<T>): Promise<T> {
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
  publish(channel: string, message: string) {
    return this.run((s) => s.publish(channel, message));
  }
  subscribe(channel: string, handler: (message: string) => void) {
    return this.run((s) => s.subscribe(channel, handler));
  }
}
