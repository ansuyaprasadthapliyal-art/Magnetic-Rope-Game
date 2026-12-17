import type { WorkerKeyValueStore } from '@mrg/database/worker';
import { getRuntimeDeps, type Env } from './env.js';
import { readRoomLocationHint } from './region.js';

/**
 * Schedules (or cancels) the authoritative auto-ready alarm on the same
 * Durable Object that owns the room relay. REST state remains the source of
 * truth; the alarm only guarantees STARTING -> PLAYING in background tabs.
 */
export async function setMatchStartAlarm(
  env: Env,
  store: WorkerKeyValueStore,
  roomId: string,
  request: Request,
  payload: { roundId: string; atMs: number | null }
): Promise<void> {
  const locationHint = await readRoomLocationHint(store, roomId, request);
  const stub = locationHint
    ? env.ROOM_RELAY.getByName(roomId, { locationHint })
    : env.ROOM_RELAY.getByName(roomId);
  const deps = getRuntimeDeps(env, request.url);

  try {
    await stub.fetch(
      new Request(`https://relay.internal/internal/rooms/${roomId}/start-alarm`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-secret': deps.jwtSecret,
        },
        body: JSON.stringify(payload),
      })
    );
  } catch {
    // Poll-side deadline enforcement is the fallback if the DO is unreachable.
  }
}

export async function getLiveDoState(
  env: Env,
  store: WorkerKeyValueStore,
  roomId: string,
  request: Request
): Promise<{ snapshot: unknown; lastSimulation: unknown } | null> {
  try {
    const locationHint = await readRoomLocationHint(store, roomId, request);
    const stub = locationHint
      ? env.ROOM_RELAY.getByName(roomId, { locationHint })
      : env.ROOM_RELAY.getByName(roomId);
    const res = await stub.fetch(
      new Request(`https://relay.internal/internal/rooms/${roomId}/state`, { method: 'GET' })
    );
    if (res.status !== 200) return null;
    return (await res.json()) as { snapshot: unknown; lastSimulation: unknown };
  } catch {
    return null;
  }
}

export async function invalidateDoRoom(
  env: Env,
  store: WorkerKeyValueStore,
  roomId: string,
  request: Request
): Promise<void> {
  try {
    const locationHint = await readRoomLocationHint(store, roomId, request);
    const stub = locationHint
      ? env.ROOM_RELAY.getByName(roomId, { locationHint })
      : env.ROOM_RELAY.getByName(roomId);
    await stub.fetch(
      new Request(`https://relay.internal/internal/rooms/${roomId}/invalidate`, { method: 'POST' })
    );
  } catch {
    // Ignore if DO is not active.
  }
}
