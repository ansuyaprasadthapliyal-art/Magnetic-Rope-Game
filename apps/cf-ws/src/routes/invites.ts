import type { Hono } from 'hono';
import { getRuntimeDeps, type Env } from '../env.js';
import { verifyJwt, type AuthTokenClaims } from '../jwt.js';
import { readPlayerLevel } from '../progression-store.js';

export interface RoomInvite {
  id: string;
  fromUserId: string;
  fromUsername: string;
  fromAvatarUrl: string | null;
  fromLevel: number;
  roomCode: string;
  createdAt: number;
  expiresAt: number;
}

const INVITE_TTL_SEC = 300; // 5 minutes
const MAX_PENDING_INVITES = 10;
const inboxKey = (userId: string) => `invite:inbox:${userId}`;

function pruneExpired(list: RoomInvite[], now: number): RoomInvite[] {
  return list.filter((item) => item && typeof item.expiresAt === 'number' && item.expiresAt > now);
}

async function loadInbox(
  store: ReturnType<typeof getRuntimeDeps>['store'],
  userId: string
): Promise<RoomInvite[]> {
  try {
    const raw = await store.get(inboxKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return pruneExpired(parsed as RoomInvite[], Date.now());
  } catch {
    return [];
  }
}

export function registerWorkerInviteRoutes(app: Hono<{ Bindings: Env }>): void {
  // Send a direct room invite to a searched player ($0 via Redis TTL inbox)
  app.post('/v1/invites', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      targetUserId?: string;
      roomCode?: string;
    };
    const targetUserId = typeof body?.targetUserId === 'string' ? body.targetUserId.trim() : '';
    const roomCode = typeof body?.roomCode === 'string' ? body.roomCode.trim().toUpperCase() : '';

    if (!targetUserId || targetUserId.length > 64) {
      return c.json({ error: 'INVALID_TARGET' }, 400);
    }
    if (targetUserId === claims.sub) {
      return c.json({ error: 'CANNOT_INVITE_SELF' }, 400);
    }
    if (!/^[A-Z0-9]{4,8}$/.test(roomCode)) {
      return c.json({ error: 'INVALID_ROOM_CODE' }, 400);
    }

    const [profileRaw, fromLevel, existing] = await Promise.all([
      deps.store.get(`user:profile:${claims.sub}`),
      readPlayerLevel(deps, claims.sub),
      loadInbox(deps.store, targetUserId),
    ]);

    const profile = profileRaw ? JSON.parse(profileRaw) : {};
    const now = Date.now();
    const invite: RoomInvite = {
      id: crypto.randomUUID(),
      fromUserId: claims.sub,
      fromUsername: claims.username,
      fromAvatarUrl: typeof profile?.avatarUrl === 'string' ? profile.avatarUrl : null,
      fromLevel,
      roomCode,
      createdAt: now,
      expiresAt: now + INVITE_TTL_SEC * 1000,
    };

    // Deduplicate same sender + same room code so double-taps don't spam the inbox.
    const next = [
      invite,
      ...existing.filter((i) => !(i.fromUserId === claims.sub && i.roomCode === roomCode)),
    ].slice(0, MAX_PENDING_INVITES);

    await deps.store.set(inboxKey(targetUserId), JSON.stringify(next), INVITE_TTL_SEC);
    return c.json({ ok: true, invite });
  });

  // List active incoming room invites for the signed-in user
  app.get('/v1/invites', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return c.json({ invites: [] });
    }

    const invites = await loadInbox(deps.store, claims.sub);
    return c.json({ invites });
  });

  // Accept or decline an incoming invite
  app.post('/v1/invites/:id/respond', async (c) => {
    const deps = getRuntimeDeps(c.env, c.req.url);
    const authHeader = c.req.header('authorization');
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const claims = token ? await verifyJwt<AuthTokenClaims>(token, deps.jwtSecret) : null;
    if (!claims || claims.provider !== 'GOOGLE') {
      return c.json({ error: 'GOOGLE_AUTH_REQUIRED' }, 401);
    }

    const inviteId = c.req.param('id');
    const body = (await c.req.json().catch(() => ({}))) as { action?: string };
    const action = body?.action === 'ACCEPT' ? 'ACCEPT' : body?.action === 'DECLINE' ? 'DECLINE' : null;
    if (!action) {
      return c.json({ error: 'INVALID_ACTION' }, 400);
    }

    const existing = await loadInbox(deps.store, claims.sub);
    const target = existing.find((i) => i.id === inviteId);
    const remaining = existing.filter((i) => i.id !== inviteId);

    if (remaining.length > 0) {
      await deps.store.set(inboxKey(claims.sub), JSON.stringify(remaining), INVITE_TTL_SEC);
    } else {
      await deps.store.del(inboxKey(claims.sub));
    }

    if (!target) {
      return c.json({ error: 'INVITE_EXPIRED' }, 404);
    }

    return c.json({
      ok: true,
      action,
      roomCode: action === 'ACCEPT' ? target.roomCode : null,
    });
  });
}
