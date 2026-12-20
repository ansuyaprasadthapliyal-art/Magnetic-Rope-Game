export interface EmoteFrame {
  /** Stable dedupe key. The id when present, otherwise a content key. */
  key: string;
  id?: string;
  playerId: string;
  emoteId: string;
  ts?: number;
}

const MAX_ID_LENGTH = 64;
const MAX_EMOTE_LENGTH = 32;

/**
 * Normalizes the several emote payload shapes used by the relay, the REST
 * poll and older servers into one frame.
 */
export function parseEmoteFrame(raw: unknown): EmoteFrame | null {
  const emote = raw as {
    id?: unknown;
    playerId?: unknown;
    emoteId?: unknown;
    ts?: unknown;
    serverTs?: unknown;
  } | null;
  const playerId = typeof emote?.playerId === 'string' ? emote.playerId : null;
  const emoteId = typeof emote?.emoteId === 'string' ? emote.emoteId.slice(0, MAX_EMOTE_LENGTH) : null;
  if (!playerId || !emoteId) return null;
  const id =
    typeof emote?.id === 'string' && emote.id ? emote.id.slice(0, MAX_ID_LENGTH) : undefined;
  const ts =
    typeof emote?.ts === 'number'
      ? emote.ts
      : typeof emote?.serverTs === 'number'
        ? emote.serverTs
        : undefined;
  return {
    key: id ?? `${playerId}:${emoteId}:${ts ?? ''}`,
    id,
    playerId,
    emoteId,
    ts,
  };
}

/**
 * Clock-skew guard, not a freshness policy: emotes already expire server-side.
 * When the server clock offset is unknown we must never drop a valid emote.
 */
export function isEmoteStale(
  frame: EmoteFrame,
  serverNowMs: number,
  clockOffsetKnown: boolean,
  toleranceMs = 15_000
): boolean {
  if (!clockOffsetKnown || typeof frame.ts !== 'number') return false;
  return Math.abs(serverNowMs - frame.ts) > toleranceMs;
}
