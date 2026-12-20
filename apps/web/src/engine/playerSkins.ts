import { MAGNET_SKINS, type MagnetSkinId } from './magnetSkins';

/** Distinct, always-available skins used when a player has no saved choice. */
export const DEFAULT_MATCH_SKINS: MagnetSkinId[] = [
  'hematite',
  'gold',
  'neon',
  'lava',
  'ice',
  'rose',
];

export function isMagnetSkinId(value: unknown): value is MagnetSkinId {
  return typeof value === 'string' && MAGNET_SKINS.some((skin) => skin.id === value);
}

/**
 * One skin per player seat. A valid server-provided choice wins; otherwise the
 * seat index gets a deterministic skin so every player looks different and
 * both devices agree on who is who.
 */
export function resolvePlayerSkin(
  player: { skinId?: string | null },
  index: number
): MagnetSkinId {
  if (isMagnetSkinId(player.skinId)) return player.skinId;
  const count = DEFAULT_MATCH_SKINS.length;
  return DEFAULT_MATCH_SKINS[((index % count) + count) % count];
}
