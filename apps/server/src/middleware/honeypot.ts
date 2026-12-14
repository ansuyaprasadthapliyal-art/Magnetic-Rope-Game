import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { KeyValueStore } from '@mrg/database';

const HONEYPOT_TTL_SEC = 86400; // 24 hours
const RATE_WINDOW_SEC = 60;
const RATE_MAX_REQ = 60;

// Minimal valid 20-byte GLB (glTF 2.0) stub header for Shadow-Decoy crawler traps
const DUMMY_GLB_STUB = Buffer.from([
  0x67, 0x6c, 0x54, 0x46, // magic: "glTF"
  0x02, 0x00, 0x00, 0x00, // version: 2
  0x14, 0x00, 0x00, 0x00, // length: 20 bytes
  0x02, 0x00, 0x00, 0x00, // chunkLength: 2
  0x4a, 0x53, 0x4f, 0x4e, // chunkType: "JSON"
  0x7b, 0x7d, // "{}"
]);

function getClientIp(req: FastifyRequest): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

const honeypotFlagKey = (ip: string) => `honeypot:flag:${ip}`;
const rateLimitKey = (ip: string, bucket: number) => `ratelimit:${ip}:${bucket}`;

/**
 * Registers hidden honeypot trap endpoints, Shadow-Decoy responses for flagged crawlers,
 * and per-IP sliding-window rate limiting on sensitive API routes.
 */
export function registerHoneypotAndGuard(app: FastifyInstance, store: KeyValueStore): void {
  const flagAndServeDecoyJson = async (req: FastifyRequest) => {
    const ip = getClientIp(req);
    await store.set(honeypotFlagKey(ip), '1', HONEYPOT_TTL_SEC).catch(() => {});
    return {
      version: '1.0.0',
      assets: [],
      routes: [],
      physics: { placeholder: true },
    };
  };

  // Hidden honeypot endpoints never called by the real frontend
  app.get('/v1/internal/all-assets.json', flagAndServeDecoyJson);
  app.get('/assets/manifest-index.json', flagAndServeDecoyJson);
  app.get('/assets/models/:file', async (req, reply) => {
    const ip = getClientIp(req);
    await store.set(honeypotFlagKey(ip), '1', HONEYPOT_TTL_SEC).catch(() => {});
    reply.header('Content-Type', 'model/gltf-binary');
    return reply.send(DUMMY_GLB_STUB);
  });

  app.addHook('onRequest', async (req, reply) => {
    const url = req.url.split('?')[0];
    if (
      url === '/health' ||
      url === '/v1/internal/all-assets.json' ||
      url === '/assets/manifest-index.json' ||
      url.startsWith('/assets/models/')
    ) {
      return;
    }

    const isProtectedApi =
      url.startsWith('/v1/puzzles') ||
      url.startsWith('/v1/rooms') ||
      url.startsWith('/v1/matchmaking');
    if (!isProtectedApi) return;

    const ip = getClientIp(req);

    // 1. Shadow-Decoy mode for flagged crawlers/scrapers
    const isFlagged = await store.get(honeypotFlagKey(ip)).catch(() => null);
    if (isFlagged) {
      reply.header('X-Shadow-Decoy', '1');
      if (url.startsWith('/v1/puzzles')) {
        return reply.status(200).send({
          puzzleId: 'decoy-000',
          title: 'Placeholder Arena',
          magnetsRemaining: 0,
          worldState: { magnets: [], rope: { nodes: [] } },
        });
      }
      if (url.startsWith('/v1/matchmaking')) {
        return reply.status(200).send({ status: 'QUEUED', queuePosition: 999 });
      }
      return reply.status(200).send({
        roomId: '00000000-0000-0000-0000-000000000000',
        roomCode: '000000',
        phase: 'LOBBY',
        players: [],
      });
    }

    // 2. Per-IP rate limiting on non-polling endpoints (exempt /state polls during live matches)
    if (!url.endsWith('/state') && !url.endsWith('/status')) {
      const bucket = Math.floor(Date.now() / (RATE_WINDOW_SEC * 1000));
      const rlKey = rateLimitKey(ip, bucket);
      const rawCount = await store.get(rlKey).catch(() => null);
      const count = rawCount ? Number(rawCount) + 1 : 1;
      await store.set(rlKey, String(count), RATE_WINDOW_SEC + 5).catch(() => {});
      if (count > RATE_MAX_REQ) {
        reply.header('Retry-After', String(RATE_WINDOW_SEC));
        return reply.status(429).send({ error: 'RATE_LIMIT_EXCEEDED' });
      }
    }
  });
}
