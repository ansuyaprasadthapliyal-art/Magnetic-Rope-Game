import ranksManifest from '../data/ranks.json';

export interface RankEntry {
  level: number;
  name: string;
  badgeFile: string;
  videoFile: string;
  hasVideo: boolean;
}

export interface RankProgressInfo {
  current: RankEntry;
  next: RankEntry | null;
  playerLevel: number;
  levelsRemaining: number;
  progressPct: number;
  isMaxRank: boolean;
}

export const ALL_RANKS: readonly RankEntry[] = (ranksManifest.ranks as RankEntry[])
  .slice()
  .sort((a, b) => a.level - b.level);

export function getRankThumbUrl(rank: RankEntry): string {
  return `/assets/ranks/thumb/${rank.badgeFile}`;
}

export function getRankFullUrl(rank: RankEntry): string {
  return `/assets/ranks/full/${rank.badgeFile}`;
}

export function getRankVideoUrl(rank: RankEntry): string | null {
  return rank.hasVideo ? `/assets/ranks/videos/${rank.videoFile}` : null;
}

/**
 * Current rank = highest rank whose required level is <= playerLevel.
 */
export function getCurrentRank(playerLevel: number): RankEntry {
  const safeLevel = Math.max(1, Math.floor(playerLevel || 1));
  let current = ALL_RANKS[0];
  for (const r of ALL_RANKS) {
    if (r.level <= safeLevel) {
      current = r;
    } else {
      break;
    }
  }
  return current;
}

export function getNextRank(playerLevel: number): RankEntry | null {
  const safeLevel = Math.max(1, Math.floor(playerLevel || 1));
  for (const r of ALL_RANKS) {
    if (r.level > safeLevel) {
      return r;
    }
  }
  return null;
}

export function getRankProgress(playerLevel: number): RankProgressInfo {
  const safeLevel = Math.max(1, Math.floor(playerLevel || 1));
  const current = getCurrentRank(safeLevel);
  const next = getNextRank(safeLevel);

  if (!next) {
    return {
      current,
      next: null,
      playerLevel: safeLevel,
      levelsRemaining: 0,
      progressPct: 100,
      isMaxRank: true,
    };
  }

  const span = Math.max(1, next.level - current.level);
  const earned = Math.max(0, safeLevel - current.level);
  const levelsRemaining = Math.max(0, next.level - safeLevel);
  const progressPct = Math.min(100, Math.max(0, Math.round((earned / span) * 100)));

  return {
    current,
    next,
    playerLevel: safeLevel,
    levelsRemaining,
    progressPct,
    isMaxRank: false,
  };
}
