export type QuickEmoteId = 'wave' | 'thumbs_up' | 'fire' | 'oops';

export const QUICK_EMOTES: Array<{ id: QuickEmoteId; label: string }> = [
  { id: 'wave', label: 'Wave' },
  { id: 'thumbs_up', label: 'Nice' },
  { id: 'fire', label: 'Fire' },
  { id: 'oops', label: 'Oops' },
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
