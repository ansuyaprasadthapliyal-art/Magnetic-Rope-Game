import type { RopeSize } from '@mrg/physics';

export interface MatchSetupSuggestion {
  ropeSize: RopeSize;
  magnetsPerPlayer: number;
}

/** Approximate inner radius of each arena (rope radius + magnet radius removed). */
const ARENA_EFFECTIVE_RADIUS: Record<RopeSize, number> = {
  SMALL: 150,
  MEDIUM: 210,
  LARGE: 275,
  XLARGE: 330,
  FIGURE8: Math.sqrt(240 * 145),
};

const MAGNET_RADIUS = 14;
const ROPE_RADIUS = 6;
/** Hexagonal circle-packing density. */
const PACKING_DENSITY = 0.9069;

/**
 * How many magnets can physically fit inside an arena. This is a packing
 * estimate (not a promise), used only to warn about crowded setups.
 */
export function estimateMagnetCapacity(ropeSize: RopeSize): number {
  const inner = ARENA_EFFECTIVE_RADIUS[ropeSize] - ROPE_RADIUS - MAGNET_RADIUS;
  if (inner <= 0) return 0;
  const arenaArea = Math.PI * inner * inner;
  const magnetArea = Math.PI * MAGNET_RADIUS * MAGNET_RADIUS;
  return Math.floor((arenaArea * PACKING_DENSITY) / magnetArea);
}

/**
 * Comfortable target is well below the theoretical packing limit: a board
 * that is 45% packed already snaps constantly.
 */
export function capacityFor(playerCount: number, magnetsPerPlayer: number, ropeSize: RopeSize) {
  const theoretical = estimateMagnetCapacity(ropeSize);
  const comfortable = Math.floor(theoretical * 0.45);
  const total = Math.max(0, playerCount) * Math.max(0, magnetsPerPlayer);
  return { total, comfortable, theoretical, crowded: total > comfortable };
}

const SUGGESTIONS: MatchSetupSuggestion[] = [
  { ropeSize: 'MEDIUM', magnetsPerPlayer: 9 }, // 2 players
  { ropeSize: 'LARGE', magnetsPerPlayer: 8 }, // 3 players
  { ropeSize: 'XLARGE', magnetsPerPlayer: 8 }, // 4 players
  { ropeSize: 'XLARGE', magnetsPerPlayer: 7 }, // 5 players
  { ropeSize: 'XLARGE', magnetsPerPlayer: 6 }, // 6 players
];

/** Player-count aware defaults so a 4-player match is not 40 magnets in a small rope. */
export function suggestMatchSetup(playerCount: number): MatchSetupSuggestion {
  const index = Math.min(6, Math.max(2, Math.round(playerCount))) - 2;
  return SUGGESTIONS[index];
}
