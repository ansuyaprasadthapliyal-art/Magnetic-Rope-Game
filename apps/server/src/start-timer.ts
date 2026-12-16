import { RedisKeys, type KeyValueStore } from '@mrg/database';
import { enforceStartDeadline, type RoomSnapshotPayload } from '@mrg/shared';

/**
 * Local-dev counterpart of the Worker's Durable Object start alarm. The Node
 * server is a long-lived process, so one timer per room is enough to finish the
 * READY countdown even if every client tab is in the background.
 */
const timers = new Map<string, NodeJS.Timeout>();

const roomSimKey = (roomId: string) => `room:sim:${roomId}`;
const roomDragKey = (roomId: string) => `room:drag:${roomId}`;
const roomEmoteKey = (roomId: string) => `room:emote:${roomId}`;
const roomOverKey = (roomId: string) => `room:over:${roomId}`;

async function withRoomLock<T>(
  store: KeyValueStore,
  roomId: string,
  fn: () => Promise<T>
): Promise<T | null> {
  const lockKey = RedisKeys.roomLock(roomId);
  for (let attempt = 0; attempt < 15; attempt++) {
    if (await store.acquireLock(lockKey, 3000)) {
      try {
        return await fn();
      } finally {
        await store.releaseLock(lockKey);
      }
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  return null;
}

export function clearStartDeadline(roomId: string): void {
  const timer = timers.get(roomId);
  if (timer) {
    clearTimeout(timer);
    timers.delete(roomId);
  }
}

export function scheduleStartDeadline(
  store: KeyValueStore,
  roomId: string,
  atMs: number
): void {
  clearStartDeadline(roomId);
  const delay = Math.max(0, atMs - Date.now()) + 50;
  const timer = setTimeout(() => {
    timers.delete(roomId);
    void (async () => {
      try {
        const snapshot = await withRoomLock(store, roomId, async () => {
          const raw = await store.get(RedisKeys.roomState(roomId));
          if (!raw) return null;
          const room = JSON.parse(raw) as RoomSnapshotPayload;
          if (!enforceStartDeadline(room)) return null;
          await Promise.all([
            store.set(RedisKeys.roomState(roomId), JSON.stringify(room), 7200),
            store.del(roomSimKey(roomId)),
            store.del(roomDragKey(roomId)),
            store.del(roomEmoteKey(roomId)),
            store.del(roomOverKey(roomId)),
          ]);
          return room;
        });
        if (snapshot) {
          await store.publish(
            RedisKeys.roomPubChannel(roomId),
            JSON.stringify({ type: 'ROOM_SNAPSHOT', ts: Date.now(), payload: snapshot })
          );
        }
      } catch {
        // The next REST poll or READY tap re-checks the deadline.
      }
    })();
  }, delay);
  timer.unref?.();
  timers.set(roomId, timer);
}
