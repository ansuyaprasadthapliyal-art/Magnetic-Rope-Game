export type QuickEmoteId =
  | 'wave'
  | 'thumbs_up'
  | 'fire'
  | 'oops'
  | 'close_call'
  | 'snap'
  | 'nervous'
  | 'shocked'
  | 'trap'
  | 'thinking'
  | 'watch_out'
  | 'facepalm'
  | 'lol'
  | 'gg_crown'
  | 'rematch'
  | 'love';

export const QUICK_EMOTES: Array<{ id: QuickEmoteId; label: string }> = [
  { id: 'wave', label: 'Wave' },
  { id: 'thumbs_up', label: 'Nice' },
  { id: 'fire', label: 'Fire' },
  { id: 'oops', label: 'Oops' },
  { id: 'close_call', label: 'Close Call' },
  { id: 'snap', label: 'Snap!' },
  { id: 'nervous', label: 'Nervous' },
  { id: 'shocked', label: 'Shocked' },
  { id: 'trap', label: 'Trap Set' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'watch_out', label: 'Watch Out' },
  { id: 'facepalm', label: 'Facepalm' },
  { id: 'lol', label: 'LOL' },
  { id: 'gg_crown', label: 'GG Crown' },
  { id: 'rematch', label: 'Rematch' },
  { id: 'love', label: 'Love' },
];

/** Backward compatibility with the first lobby-only emote, which stored raw emoji. */
export function normalizeQuickEmoteId(value: string): QuickEmoteId {
  if (value === '👋') return 'wave';
  if (value === '👍') return 'thumbs_up';
  if (value === '🔥') return 'fire';
  if (value === '😅') return 'oops';
  const found = QUICK_EMOTES.find((e) => e.id === value);
  return found ? found.id : 'wave';
}
