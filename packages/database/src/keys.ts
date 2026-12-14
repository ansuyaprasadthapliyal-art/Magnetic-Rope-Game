export const RedisKeys = {
  mmQueue: (region: string, mode: string, ropeSize: string) =>
    `mm:queue:${region}:${mode}:${ropeSize}`,
  mmTicket: (userId: string) => `mm:ticket:${userId}`,
  roomCode: (code6: string) => `room:code:${code6.toUpperCase()}`,
  roomMeta: (roomId: string) => `room:meta:${roomId}`,
  roomState: (roomId: string) => `room:state:${roomId}`,
  roomLock: (roomId: string) => `room:lock:${roomId}`,
  roomPubChannel: (roomId: string) => `pub:room:${roomId}`,
  userActiveRoom: (userId: string) => `user:active_room:${userId}`,
} as const;
