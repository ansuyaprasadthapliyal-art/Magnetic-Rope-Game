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
