import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  InMemoryStore,
  PostgresKvStore,
  RedisStore,
  ResilientStore,
  createPgPool,
  type KeyValueStore,
} from '@mrg/database';
import { buildApp } from '../src/app.js';

const JWT_SECRET = process.env.JWT_SECRET ?? 'change-me-in-vercel-env';
const REDIS_URL = process.env.REDIS_URL ?? process.env.KV_URL;
const PUBLIC_WS_URL =
  process.env.PUBLIC_WS_URL ??
  (process.env.VERCEL_URL ? `wss://${process.env.VERCEL_URL}/ws` : 'ws://localhost:3001/ws');

const pgPool = createPgPool(process.env.DATABASE_URL);
const fallbackStore: KeyValueStore = pgPool ? new PostgresKvStore(pgPool) : new InMemoryStore();
const store: KeyValueStore = REDIS_URL
  ? new ResilientStore(new RedisStore(REDIS_URL), fallbackStore)
  : fallbackStore;

const appPromise = buildApp({
  store,
  pgPool,
  jwtSecret: JWT_SECRET,
  publicWsUrl: PUBLIC_WS_URL,
  googleClientId: process.env.GOOGLE_CLIENT_ID,
});

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await appPromise;
  await app.ready();
  app.server.emit('request', req, res);
}
