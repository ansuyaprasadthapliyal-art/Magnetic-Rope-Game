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

export interface DailyTask {
  id: string;
  title: string;
  metric: 'GAMES_PLAYED' | 'GAMES_WON' | 'ZERO_SNAP_WIN' | 'ONLINE_GAMES';
  target: number;
  progress: number;
  rewardGold: number;
  rewardDiamonds: number;
  rewardXp: number;
  claimed: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  timeLabel: string;
  read: boolean;
}

export interface PlayerProgressionState {
  level: number;
  xp: number;
  gold: number;
  diamonds: number;
  gamesPlayed: number;
  gamesWon: number;
  zeroSnapWins: number;
  onlineWins: number;
  roomsHosted: number;
  biggestSnapSurvived: number;
  loginStreak: number;
  lastLoginDate: string;
  loginClaimedToday: boolean;
  dailyDateKey: string;
  dailyChallengeProgress: number;
  dailyChallengeTarget: number;
  dailyChallengeTitle: string;
  dailyChallengeClaimed: boolean;
  dailyTasks: DailyTask[];
  notifications: NotificationItem[];
  soundEnabled: boolean;
  hapticsEnabled: boolean;
}

const STORAGE_KEY = 'mrg_progression_v2';

export function xpNeededForLevel(level: number): number {
  return 200 + Math.max(0, level - 1) * 180;
}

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

export function getUtcDateKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Deterministic 90-day (3-month) challenge & task generator keyed by UTC date.
 * Guarantees 90 days of rotating objectives without any manual daily updates.
 */
export function buildDailyScheduleForDate(dateKey: string): {
  challengeTitle: string;
  challengeTarget: number;
  tasks: DailyTask[];
} {
  const epochDays = Math.floor(new Date(`${dateKey}T00:00:00Z`).getTime() / 86400000);
  const dayIndex = ((epochDays % 90) + 90) % 90;

  const challenges = [
    { title: 'Complete 3 games today!', target: 3 },
    { title: 'Win 2 matches in any mode!', target: 2 },
    { title: 'Play 4 tabletop matches!', target: 4 },
    { title: 'Win 1 match with zero snaps!', target: 1 },
    { title: 'Complete 2 online or room games!', target: 2 },
    { title: 'Win 3 matches today!', target: 3 },
  ];
  const challenge = challenges[dayIndex % challenges.length];

  const taskPool: Array<Omit<DailyTask, 'id' | 'progress' | 'claimed'>> = [
    {
      title: 'Play 2 Matches',
      metric: 'GAMES_PLAYED',
      target: 2,
      rewardGold: 150,
      rewardDiamonds: 10,
      rewardXp: 90,
    },
    {
      title: 'Win 1 Match',
      metric: 'GAMES_WON',
      target: 1,
      rewardGold: 200,
      rewardDiamonds: 15,
      rewardXp: 120,
    },
    {
      title: 'Clean Placement (Zero-Snap Win)',
      metric: 'ZERO_SNAP_WIN',
      target: 1,
      rewardGold: 300,
      rewardDiamonds: 25,
      rewardXp: 160,
    },
    {
      title: 'Play 1 Online / Private Match',
      metric: 'ONLINE_GAMES',
      target: 1,
      rewardGold: 220,
      rewardDiamonds: 20,
      rewardXp: 130,
    },
    {
      title: 'Play 5 Matches',
      metric: 'GAMES_PLAYED',
      target: 5,
      rewardGold: 350,
      rewardDiamonds: 25,
      rewardXp: 200,
    },
    {
      title: 'Win 2 Matches',
      metric: 'GAMES_WON',
      target: 2,
      rewardGold: 320,
      rewardDiamonds: 25,
      rewardXp: 180,
    },
  ];

  const t1 = taskPool[dayIndex % taskPool.length];
  const t2 = taskPool[(dayIndex + 2) % taskPool.length];
  const t3 = taskPool[(dayIndex + 4) % taskPool.length];

  return {
    challengeTitle: challenge.title,
    challengeTarget: challenge.target,
    tasks: [t1, t2, t3].map((t, idx) => ({
      ...t,
      id: `${dateKey}-task-${idx}`,
      progress: 0,
      claimed: false,
    })),
  };
}

export const LOGIN_REWARDS_7DAY = [
  { day: 1, gold: 100, diamonds: 0 },
  { day: 2, gold: 150, diamonds: 5 },
  { day: 3, gold: 200, diamonds: 10 },
  { day: 4, gold: 250, diamonds: 15 },
  { day: 5, gold: 350, diamonds: 20 },
  { day: 6, gold: 500, diamonds: 30 },
  { day: 7, gold: 1000, diamonds: 75 },
];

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
  const today = getUtcDateKey();
  const daily = buildDailyScheduleForDate(today);

  const fresh: PlayerProgressionState = {
    level: 1,
    xp: 0,
    gold: 250,
    diamonds: 25,
    gamesPlayed: 0,
    gamesWon: 0,
    zeroSnapWins: 0,
    onlineWins: 0,
    roomsHosted: 0,
    biggestSnapSurvived: 0,
    loginStreak: 1,
    lastLoginDate: today,
    loginClaimedToday: false,
    dailyDateKey: today,
    dailyChallengeProgress: 0,
    dailyChallengeTarget: daily.challengeTarget,
    dailyChallengeTitle: daily.challengeTitle,
    dailyChallengeClaimed: false,
    dailyTasks: daily.tasks,
    notifications: [
      {
        id: `welcome-${today}`,
        title: 'Welcome to Season 1!',
        body: 'Start at Lv. 1 Novice Magnet. Complete daily challenges to earn Gold & Diamonds!',
        timeLabel: 'Today',
        read: false,
      },
      {
        id: `daily-${today}`,
        title: 'Daily Login Reward Ready',
        body: 'Claim your Day 1 Gold bonus in Daily Tasks.',
        timeLabel: 'Today',
        read: false,
      },
    ],
    soundEnabled: true,
    hapticsEnabled: true,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fresh;
    const saved = JSON.parse(raw) as PlayerProgressionState;

    // Daily UTC rollover check for 90-day automated challenges
    if (saved.dailyDateKey !== today) {
      const yesterday = getUtcDateKey(new Date(Date.now() - 86400000));
      const nextStreak =
        saved.lastLoginDate === yesterday ? saved.loginStreak + 1 : saved.lastLoginDate === today ? saved.loginStreak : 1;
      const rotated = buildDailyScheduleForDate(today);
      saved.dailyDateKey = today;
      saved.lastLoginDate = today;
      saved.loginStreak = nextStreak;
      saved.loginClaimedToday = false;
      saved.dailyChallengeProgress = 0;
      saved.dailyChallengeTarget = rotated.challengeTarget;
      saved.dailyChallengeTitle = rotated.challengeTitle;
      saved.dailyChallengeClaimed = false;
      saved.dailyTasks = rotated.tasks;
      saved.notifications = [
        {
          id: `daily-reset-${today}`,
          title: `Day ${nextStreak} Daily Challenge Ready!`,
          body: rotated.challengeTitle,
          timeLabel: 'Just now',
          read: false,
        },
        ...(saved.notifications ?? []).slice(0, 9),
      ];
    }
    return { ...fresh, ...saved };
  } catch {
    return fresh;
  }
}

export function saveProgression(state: PlayerProgressionState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function applyXpAndRewards(
  prev: PlayerProgressionState,
  opts: { xp: number; gold?: number; diamonds?: number }
): PlayerProgressionState {
  let level = prev.level;
  let xp = prev.xp + opts.xp;
  const oldRank = getRankForLevel(level).current.name;

  while (xp >= xpNeededForLevel(level)) {
    xp -= xpNeededForLevel(level);
    level += 1;
  }

  const newRank = getRankForLevel(level).current.name;
  const notifications = [...prev.notifications];
  if (newRank !== oldRank) {
    notifications.unshift({
      id: `rank-${level}-${Date.now()}`,
      title: `Rank Up: ${newRank}!`,
      body: `You reached Level ${level} and unlocked the ${newRank} badge!`,
      timeLabel: 'Just now',
      read: false,
    });
  }

  return {
    ...prev,
    level,
    xp,
    gold: prev.gold + (opts.gold ?? 0),
    diamonds: prev.diamonds + (opts.diamonds ?? 0),
    notifications: notifications.slice(0, 12),
  };
}
