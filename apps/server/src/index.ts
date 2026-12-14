import { InMemoryStore, RedisStore, type KeyValueStore } from '@mrg/database';
import { buildApp } from './app.js';

const PORT = Number(process.env.PORT ?? 3001);
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-change-this-secret-in-production';
const PUBLIC_WS_URL = process.env.PUBLIC_WS_URL ?? `ws://localhost:${PORT}/ws`;

const store: KeyValueStore = process.env.REDIS_URL
  ? new RedisStore(process.env.REDIS_URL)
  : new InMemoryStore();

const app = await buildApp({
  store,
  jwtSecret: JWT_SECRET,
  publicWsUrl: PUBLIC_WS_URL,
});

await app.listen({ port: PORT, host: '0.0.0.0' });
console.log(`[mrg-server] listening on http://0.0.0.0:${PORT}`);
