import {
  DAILY_CHALLENGE_REWARDS,
  DAILY_LOGIN_XP,
  LOGIN_REWARDS_7DAY,
  applyProgressionClaim,
  applyProgressionEvent,
  applyProgressionRewards,
  buildDailyScheduleForDate,
  createFreshProgression,
  getUtcDateKey,
  normalizeProgression,
  sanitizeProgressionState,
  xpNeededForLevel,
  type AppliedProgressionClaim,
  type AppliedProgressionEvent,
  type DailyTask,
  type NotificationItem,
  type ProgressionClaim,
  type ProgressionEvent,
  type ProgressionGrant,
  type ProgressionState,
} from '@mrg/shared';

export {
  DAILY_CHALLENGE_REWARDS,
  DAILY_LOGIN_XP,
  LOGIN_REWARDS_7DAY,
  buildDailyScheduleForDate,
  createFreshProgression,
  getUtcDateKey,
  xpNeededForLevel,
  type DailyTask,
  type NotificationItem,
  type ProgressionClaim,
  type ProgressionEvent,
  type ProgressionGrant,
};

export type PlayerProgressionState = ProgressionState;

export interface RankTier {
  name: string;
  minLevel: number;
  icon: string;
  color: string;
}

export const RANK_TIERS: RankTier[] = [
  { name: 'Novice Magnet', minLevel: 1, icon: '🧲', color: '#6b7280' },
  { name: 'Apprentice', minLevel: 5, icon: '🛡️', color: '#2f7a24' },
  { name: 'Field Tactician', minLevel: 10, icon: '🧭', color: '#0ea5e9' },
  { name: 'Cluster Striker', minLevel: 15, icon: '⚡', color: '#8b5cf6' },
  { name: 'Dipole Specialist', minLevel: 25, icon: '💎', color: '#06b6d4' },
  { name: 'Master Achiever', minLevel: 35, icon: '👑', color: '#d97706' },
  { name: 'Grand Master', minLevel: 50, icon: '🏆', color: '#ea580c' },
  { name: 'Apex Magnetist', minLevel: 65, icon: '🌟', color: '#e11d48' },
  { name: 'Mythic Sovereign', minLevel: 80, icon: '🔥', color: '#7c3aed' },
  { name: 'Eternal Legend', minLevel: 95, icon: '⚜️', color: '#ca8a04' },
];

export interface BadgeDef {
  id: string;
  title: string;
  description: string;
  icon: string;
  isUnlocked: (state: PlayerProgressionState) => boolean;
}

export const STORAGE_KEY = 'mrg_progression_v2';
export const PROGRESSION_OWNER_KEY = 'mrg_progression_owner';

export function getRankForLevel(level: number): {
  current: RankTier;
  next: RankTier | null;
  prestige: number;
} {
  let current = RANK_TIERS[0];
  let next: RankTier | null = RANK_TIERS[1];
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (level >= RANK_TIERS[i].minLevel) {
      current = RANK_TIERS[i];
      next = RANK_TIERS[i + 1] ?? null;
    }
  }
  const prestige = level > 100 ? Math.floor((level - 101) / 25) + 1 : 0;
  return { current, next, prestige };
}

export const STANDARD_BADGES: BadgeDef[] = [
  {
    id: 'badge-lv5',
    title: 'Apprentice',
    description: 'Reach Level 5',
    icon: '🛡️',
    isUnlocked: (s) => s.level >= 5,
  },
  {
    id: 'badge-lv10',
    title: 'Field Tactician',
    description: 'Reach Level 10',
    icon: '🧭',
    isUnlocked: (s) => s.level >= 10,
  },
  {
    id: 'badge-lv25',
    title: 'Dipole Specialist',
    description: 'Reach Level 25',
    icon: '💎',
    isUnlocked: (s) => s.level >= 25,
  },
  {
    id: 'badge-lv50',
    title: 'Grand Master',
    description: 'Reach Level 50',
    icon: '🏆',
    isUnlocked: (s) => s.level >= 50,
  },
  {
    id: 'badge-lv95',
    title: 'Eternal Legend',
    description: 'Reach Level 95+',
    icon: '⚜️',
    isUnlocked: (s) => s.level >= 95,
  },
  {
    id: 'badge-clean',
    title: 'Clean Sweep',
    description: 'Win a match with 0 snaps',
    icon: '✨',
    isUnlocked: (s) => s.zeroSnapWins >= 1,
  },
  {
    id: 'badge-survivor',
    title: 'Chain Survivor',
    description: 'Survive a 4+ magnet snap & play on',
    icon: '💥',
    isUnlocked: (s) => s.biggestSnapSurvived >= 4,
  },
  {
    id: 'badge-online10',
    title: 'Online Challenger',
    description: 'Win 10 Online / Private matches',
    icon: '🌍',
    isUnlocked: (s) => s.onlineWins >= 10,
  },
  {
    id: 'badge-streak7',
    title: 'Daily Devotee',
    description: 'Reach a 7-day login streak',
    icon: '📅',
    isUnlocked: (s) => s.loginStreak >= 7,
  },
  {
    id: 'badge-streak30',
    title: 'Season Veteran',
    description: 'Reach a 30-day login streak',
    icon: '🌟',
    isUnlocked: (s) => s.loginStreak >= 30,
  },
];

export function loadProgression(): PlayerProgressionState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createFreshProgression();
    return normalizeProgression(JSON.parse(raw)).state;
  } catch {
    return createFreshProgression();
  }
}

export function saveProgression(state: PlayerProgressionState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function getProgressionOwner(): string | null {
  try {
    return localStorage.getItem(PROGRESSION_OWNER_KEY);
  } catch {
    return null;
  }
}

export function setProgressionOwner(userId: string | null): void {
  try {
    if (userId) localStorage.setItem(PROGRESSION_OWNER_KEY, userId);
    else localStorage.removeItem(PROGRESSION_OWNER_KEY);
  } catch {
    // Ignore storage errors
  }
}

/** Add a "rank up" notification whenever a state change crosses a tier. */
export function withRankNotice(
  prev: PlayerProgressionState,
  next: ProgressionState
): PlayerProgressionState {
  if (next.level <= prev.level) return next;
  const oldRank = getRankForLevel(prev.level).current.name;
  const newRank = getRankForLevel(next.level).current.name;
  if (newRank === oldRank) return next;
  return {
    ...next,
    notifications: [
      {
        id: `rank-${next.level}-${Date.now()}`,
        title: `Rank Up: ${newRank}!`,
        body: `You reached Level ${next.level} and unlocked the ${newRank} badge!`,
        timeLabel: 'Just now',
        read: false,
      },
      ...prev.notifications,
    ].slice(0, 12),
  };
}

/** Optimistic local application of a match result (cloud sync follows). */
export function applyMatchProgress(
  prev: PlayerProgressionState,
  event: ProgressionEvent
): AppliedProgressionEvent {
  const applied = applyProgressionEvent(prev, event);
  return { ...applied, state: withRankNotice(prev, applied.state) };
}

/** Optimistic local application of a reward claim. */
export function applyClaim(
  prev: PlayerProgressionState,
  claim: ProgressionClaim
): AppliedProgressionClaim | null {
  const applied = applyProgressionClaim(prev, claim);
  if (!applied) return null;
  return { ...applied, state: withRankNotice(prev, applied.state) };
}

/** Adopt a server-owned state while keeping this device's notifications/settings. */
export function adoptProgressionState(
  prev: PlayerProgressionState,
  server: ProgressionState
): PlayerProgressionState {
  const safe = sanitizeProgressionState(server);
  const merged = {
    ...safe,
    notifications: prev.notifications,
    soundEnabled: prev.soundEnabled,
    hapticsEnabled: prev.hapticsEnabled,
  };
  if (safe.level > prev.level) {
    const newRank = getRankForLevel(safe.level).current.name;
    const oldRank = getRankForLevel(prev.level).current.name;
    if (newRank !== oldRank) {
      return {
        ...merged,
        notifications: [
          {
            id: `rank-${safe.level}-${Date.now()}`,
            title: `Rank Up: ${newRank}!`,
            body: `You reached Level ${safe.level} and unlocked the ${newRank} badge!`,
            timeLabel: 'Just now',
            read: false,
          },
          ...prev.notifications,
        ].slice(0, 12),
      };
    }
  }
  return merged;
}

export function applyXpAndRewards(
  prev: PlayerProgressionState,
  opts: { xp: number; gold?: number; diamonds?: number }
): PlayerProgressionState {
  const next = applyProgressionRewards(prev, opts);
  return withRankNotice(prev, next);
}
