import type { Context, Hono } from 'hono';
import type { Env } from '../env.js';
import { getRuntimeDeps } from '../env.js';

const HONEYPOT_TTL_SEC = 86400;
const RATE_WINDOW_SEC = 60;
const RATE_MAX_REQ = 60;

const DUMMY_GLB_STUB = new Uint8Array([
  0x67, 0x6c, 0x54, 0x46,
  0x02, 0x00, 0x00, 0x00,
  0x14, 0x00, 0x00, 0x00,
  0x02, 0x00, 0x00, 0x00,
  0x4a, 0x53, 0x4f, 0x4e,
  0x7b, 0x7d,
]);

function getClientIp(c: Context<{ Bindings: Env }>): string {
  const cfIp = c.req.header('cf-connecting-ip');
  if (cfIp) return cfIp;
  const xff = c.req.header('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return 'unknown';
}

const honeypotFlagKey = (ip: string) => `honeypot:flag:${ip}`;
const rateLimitKey = (ip: string, bucket: number) => `ratelimit:${ip}:${bucket}`;

export function registerWorkerHoneypotAndGuard(app: Hono<{ Bindings: Env }>): void {
  const flagAndServeDecoyJson = async (c: Context<{ Bindings: Env }>) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const ip = getClientIp(c);
    await deps.store.set(honeypotFlagKey(ip), '1', HONEYPOT_TTL_SEC).catch(() => {});
    return c.json({
      version: '1.0.0',
      assets: [],
      routes: [],
      physics: { placeholder: true },
    });
  };

  app.get('/v1/internal/all-assets.json', flagAndServeDecoyJson);
  app.get('/assets/manifest-index.json', flagAndServeDecoyJson);
  app.get('/assets/models/:file', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const ip = getClientIp(c);
    await deps.store.set(honeypotFlagKey(ip), '1', HONEYPOT_TTL_SEC).catch(() => {});
    return new Response(DUMMY_GLB_STUB, {
      status: 200,
      headers: { 'Content-Type': 'model/gltf-binary' },
    });
  });

  app.use('/v1/*', async (c, next) => {
    const path = new URL(c.req.url).pathname;
    if (path === '/v1/internal/all-assets.json') {
      await next();
      return;
    }

    const isProtectedApi =
      path.startsWith('/v1/puzzles') ||
      path.startsWith('/v1/rooms') ||
      path.startsWith('/v1/matchmaking') ||
      path.startsWith('/v1/players') ||
      path.startsWith('/v1/invites') ||
      path.startsWith('/v1/friends') ||
      path.startsWith('/v1/leaderboard') ||
      path.startsWith('/v1/progression') ||
      path.startsWith('/v1/auth/recover');
    if (!isProtectedApi) {
      await next();
      return;
    }

    const deps = getRuntimeDeps(c.env, c.req.url);
    const ip = getClientIp(c);

    const isFlagged = await deps.store.get(honeypotFlagKey(ip)).catch(() => null);
    if (isFlagged) {
      c.header('X-Shadow-Decoy', '1');
      if (path.startsWith('/v1/puzzles')) {
        return c.json({
          puzzleId: 'decoy-000',
          title: 'Placeholder Arena',
          magnetsRemaining: 0,
          worldState: { magnets: [], rope: { nodes: [] } },
        });
      }
      if (path.startsWith('/v1/matchmaking')) {
        return c.json({ status: 'QUEUED', queuePosition: 999 });
      }
      if (path.startsWith('/v1/players')) {
        return c.json({ players: [], query: '', cached: false });
      }
      if (path.startsWith('/v1/invites')) {
        return c.json({ invites: [], ok: true });
      }
      if (path.startsWith('/v1/friends')) {
        return c.json({ friends: [], incoming: [], outgoing: [], count: 0, maxFriends: 40 });
      }
      if (path.startsWith('/v1/leaderboard')) {
        return c.json({ top100: [], myRank: null, totalPlayers: 0, cached: false });
      }
      if (path.startsWith('/v1/progression')) {
        return c.json({ ok: true, state: null });
      }
      return c.json({
        roomId: '00000000-0000-0000-0000-000000000000',
        roomCode: '000000',
        phase: 'LOBBY',
        players: [],
      });
    }

    // Extra-strict limit on recovery code guessing: 5 attempts per 15 minutes per IP.
    if (path === '/v1/auth/recover') {
      const recBucket = Math.floor(Date.now() / (15 * 60 * 1000));
      const recKey = `ratelimit:recover:${ip}:${recBucket}`;
      const rawRecCount = await deps.store.get(recKey).catch(() => null);
      const recCount = rawRecCount ? Number(rawRecCount) + 1 : 1;
      await deps.store.set(recKey, String(recCount), 15 * 60 + 5).catch(() => {});
      if (recCount > 5) {
        c.header('Retry-After', String(15 * 60));
        return c.json(
          { error: 'TOO_MANY_ATTEMPTS', message: 'Too many recovery attempts. Try again in 15 minutes.' },
          429
        );
      }
    }

    if (!path.endsWith('/state') && !path.endsWith('/status')) {
      const bucket = Math.floor(Date.now() / (RATE_WINDOW_SEC * 1000));
      const rlKey = rateLimitKey(ip, bucket);
      const rawCount = await deps.store.get(rlKey).catch(() => null);
      const count = rawCount ? Number(rawCount) + 1 : 1;
      await deps.store.set(rlKey, String(count), RATE_WINDOW_SEC + 5).catch(() => {});
      if (count > RATE_MAX_REQ) {
        c.header('Retry-After', String(RATE_WINDOW_SEC));
        return c.json({ error: 'RATE_LIMIT_EXCEEDED' }, 429);
      }
    }

    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });
}
