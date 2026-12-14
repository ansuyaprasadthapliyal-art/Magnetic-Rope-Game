import {
  createNeonSql,
  NeonPostgresKvStore,
  UpstashHttpRedisStore,
  WorkerMemoryStore,
  WorkerResilientStore,
  type NeonSqlClient,
  type WorkerKeyValueStore,
} from '@mrg/database/worker';

export interface Env {
  ROOM_RELAY: DurableObjectNamespace;
  KV_REST_API_URL?: string;
  KV_REST_API_TOKEN?: string;
  DATABASE_URL?: string;
  JWT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  PUBLIC_WS_URL?: string;
}

export interface RuntimeDeps {
  store: WorkerKeyValueStore;
  sql: NeonSqlClient | null;
  jwtSecret: string;
  googleClientId?: string;
  publicWsUrl: string;
}

let cachedFallbackMem: WorkerMemoryStore | null = null;

export function getRuntimeDeps(env: Env, requestUrl: string): RuntimeDeps {
  const sql = createNeonSql(env.DATABASE_URL);
  const hasRedis = Boolean(env.KV_REST_API_URL && env.KV_REST_API_TOKEN);

  let store: WorkerKeyValueStore;
  if (hasRedis && sql) {
    store = new WorkerResilientStore(
      new UpstashHttpRedisStore(env.KV_REST_API_URL!, env.KV_REST_API_TOKEN!),
      new NeonPostgresKvStore(sql)
    );
  } else if (hasRedis) {
    store = new UpstashHttpRedisStore(env.KV_REST_API_URL!, env.KV_REST_API_TOKEN!);
  } else if (sql) {
    store = new NeonPostgresKvStore(sql);
  } else {
    if (!cachedFallbackMem) cachedFallbackMem = new WorkerMemoryStore();
    store = cachedFallbackMem;
  }

  const originWs = requestUrl.startsWith('https://')
    ? requestUrl.replace(/^https:/, 'wss:').split('/').slice(0, 3).join('/') + '/ws'
    : 'wss://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev/ws';

  return {
    store,
    sql,
    jwtSecret: env.JWT_SECRET || 'dev-change-this-secret-in-production',
    googleClientId: env.GOOGLE_CLIENT_ID,
    publicWsUrl: env.PUBLIC_WS_URL || originWs,
  };
}
