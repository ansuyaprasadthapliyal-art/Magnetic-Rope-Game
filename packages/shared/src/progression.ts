/**
 * Account progression domain (daily missions, login streak, XP, currencies).
 *
 * This module is intentionally pure: the web client, the Cloudflare Worker and
 * the legacy Node server all share the exact same rules so a reward can never
 * be computed differently on two devices. Storage/transport lives in the
 * backends and in `apps/web/src/engine/cloudProgression.ts`.
 */

export type DailyTaskMetric = 'GAMES_PLAYED' | 'GAMES_WON' | 'ZERO_SNAP_WIN' | 'ONLINE_GAMES';

export interface DailyTask {
  id: string;
  title: string;
  metric: DailyTaskMetric;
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

export interface ProgressionState {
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
  /** Local UI only: never persisted to the server. */
  notifications: NotificationItem[];
  /** Local UI only: never persisted to the server. */
  soundEnabled: boolean;
  /** Local UI only: never persisted to the server. */
  hapticsEnabled: boolean;
}

export interface ProgressionGrant {
  xp: number;
  gold: number;
  diamonds: number;
}

export const PROGRESSION_STARTING_GOLD = 50_000;
export const PROGRESSION_STARTING_DIAMONDS = 500;
export const PROGRESSION_MAX_LEVEL = 999;
export const PROGRESSION_MAX_CURRENCY = 2_000_000_000;
export const PROGRESSION_MAX_COUNTER = 10_000_000;

export const MATCH_WIN_REWARDS: ProgressionGrant = { xp: 120, gold: 25_000, diamonds: 250 };
export const MATCH_LOSS_REWARDS: ProgressionGrant = { xp: 35, gold: 5_000, diamonds: 0 };
export const DAILY_LOGIN_XP = 60;
export const DAILY_CHALLENGE_REWARDS: ProgressionGrant = { xp: 300, gold: 100_000, diamonds: 2_500 };

export const LOGIN_REWARDS_7DAY = [
  { day: 1, gold: 25_000, diamonds: 0 },
  { day: 2, gold: 50_000, diamonds: 250 },
  { day: 3, gold: 75_000, diamonds: 500 },
  { day: 4, gold: 100_000, diamonds: 750 },
  { day: 5, gold: 150_000, diamonds: 1_200 },
  { day: 6, gold: 250_000, diamonds: 2_000 },
  { day: 7, gold: 500_000, diamonds: 5_000 },
];

const DAILY_TASK_METRICS: DailyTaskMetric[] = [
  'GAMES_PLAYED',
  'GAMES_WON',
  'ZERO_SNAP_WIN',
  'ONLINE_GAMES',
];

export function xpNeededForLevel(level: number): number {
  return 200 + Math.max(0, level - 1) * 180;
}

export function getUtcDateKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export interface TaskTierInfo {
  name: 'Rookie' | 'Challenger' | 'Master' | 'Legend';
  minLevel: number;
  color: string;
  bg: string;
}

export function getTaskTierForLevel(level: number): TaskTierInfo {
  if (level >= 35) return { name: 'Legend', minLevel: 35, color: '#92400E', bg: '#FEF3C7' };
  if (level >= 15) return { name: 'Master', minLevel: 15, color: '#6D28D9', bg: '#EDE9FE' };
  if (level >= 5) return { name: 'Challenger', minLevel: 5, color: '#0369A1', bg: '#E0F2FE' };
  return { name: 'Rookie', minLevel: 1, color: '#047857', bg: '#D1FAE5' };
}

/**
 * Deterministic 90-day (3-month) challenge & task generator keyed by UTC date
 * AND scaled to the player's current level tier (Rookie / Challenger / Master / Legend).
 * Guarantees 3 DISTINCT task metrics every day (never duplicate "Win 1" + "Win 2").
 */
export function buildDailyScheduleForDate(dateKey: string, playerLevel = 1): {
  challengeTitle: string;
  challengeTarget: number;
  tasks: DailyTask[];
} {
  const epochDays = Math.floor(new Date(`${dateKey}T00:00:00Z`).getTime() / 86400000);
  const dayIndex = ((epochDays % 90) + 90) % 90;
  const tier = getTaskTierForLevel(playerLevel);

  const challengePoolByTier: Record<TaskTierInfo['name'], Array<{ title: string; target: number }>> = {
    Rookie: [
      { title: 'Complete 2 games today!', target: 2 },
      { title: 'Win 1 match in any mode!', target: 1 },
      { title: 'Play 3 tabletop matches!', target: 3 },
    ],
    Challenger: [
      { title: 'Win 2 matches in any mode!', target: 2 },
      { title: 'Complete 4 tabletop matches!', target: 4 },
      { title: 'Play 2 online or room games!', target: 2 },
    ],
    Master: [
      { title: 'Win 4 matches in any mode!', target: 4 },
      { title: 'Complete 6 tabletop matches!', target: 6 },
      { title: 'Win 2 matches with zero snaps!', target: 2 },
    ],
    Legend: [
      { title: 'Win 6 matches in any mode!', target: 6 },
      { title: 'Complete 10 tabletop matches!', target: 10 },
      { title: 'Win 3 matches with zero snaps!', target: 3 },
    ],
  };
  const challenges = challengePoolByTier[tier.name];
  const challenge = challenges[dayIndex % challenges.length];

  const poolsByTier: Record<TaskTierInfo['name'], Array<Omit<DailyTask, 'id' | 'progress' | 'claimed'>>> = {
    Rookie: [
      { title: 'Play 2 Matches', metric: 'GAMES_PLAYED', target: 2, rewardGold: 25_000, rewardDiamonds: 300, rewardXp: 90 },
      { title: 'Win 1 Match', metric: 'GAMES_WON', target: 1, rewardGold: 45_000, rewardDiamonds: 500, rewardXp: 120 },
      { title: 'Play 1 Online / Private Match', metric: 'ONLINE_GAMES', target: 1, rewardGold: 60_000, rewardDiamonds: 750, rewardXp: 140 },
      { title: 'Zero-Snap Win (Clean Play)', metric: 'ZERO_SNAP_WIN', target: 1, rewardGold: 75_000, rewardDiamonds: 900, rewardXp: 160 },
    ],
    Challenger: [
      { title: 'Play 4 Matches', metric: 'GAMES_PLAYED', target: 4, rewardGold: 75_000, rewardDiamonds: 1_000, rewardXp: 150 },
      { title: 'Win 2 Matches', metric: 'GAMES_WON', target: 2, rewardGold: 120_000, rewardDiamonds: 1_500, rewardXp: 190 },
      { title: 'Play 2 Online / Private Matches', metric: 'ONLINE_GAMES', target: 2, rewardGold: 110_000, rewardDiamonds: 1_400, rewardXp: 180 },
      { title: '1 Zero-Snap Win', metric: 'ZERO_SNAP_WIN', target: 1, rewardGold: 150_000, rewardDiamonds: 2_500, rewardXp: 240 },
    ],
    Master: [
      { title: 'Play 7 Matches', metric: 'GAMES_PLAYED', target: 7, rewardGold: 180_000, rewardDiamonds: 2_500, rewardXp: 250 },
      { title: 'Win 4 Matches', metric: 'GAMES_WON', target: 4, rewardGold: 280_000, rewardDiamonds: 4_000, rewardXp: 320 },
      { title: 'Play 4 Online / Private Matches', metric: 'ONLINE_GAMES', target: 4, rewardGold: 250_000, rewardDiamonds: 3_500, rewardXp: 300 },
      { title: '2 Zero-Snap Wins', metric: 'ZERO_SNAP_WIN', target: 2, rewardGold: 400_000, rewardDiamonds: 6_000, rewardXp: 380 },
    ],
    Legend: [
      { title: 'Play 10 Matches', metric: 'GAMES_PLAYED', target: 10, rewardGold: 500_000, rewardDiamonds: 7_500, rewardXp: 420 },
      { title: 'Win 6 Matches', metric: 'GAMES_WON', target: 6, rewardGold: 750_000, rewardDiamonds: 10_000, rewardXp: 520 },
      { title: 'Play 6 Online / Private Matches', metric: 'ONLINE_GAMES', target: 6, rewardGold: 650_000, rewardDiamonds: 9_000, rewardXp: 480 },
      { title: '3 Zero-Snap Wins', metric: 'ZERO_SNAP_WIN', target: 3, rewardGold: 1_000_000, rewardDiamonds: 15_000, rewardXp: 600 },
    ],
  };

  // Pick 3 distinct metrics deterministically for the date.
  const taskPool = poolsByTier[tier.name];
  const selected: Array<Omit<DailyTask, 'id' | 'progress' | 'claimed'>> = [];
  const usedMetrics = new Set<DailyTaskMetric>();
  for (let i = 0; i < taskPool.length && selected.length < 3; i++) {
    const candidate = taskPool[(dayIndex + i) % taskPool.length];
    if (!usedMetrics.has(candidate.metric)) {
      usedMetrics.add(candidate.metric);
      selected.push(candidate);
    }
  }

  return {
    challengeTitle: challenge.title,
    challengeTarget: challenge.target,
    tasks: selected.map((t, idx) => ({
      ...t,
      id: `${dateKey}-L${tier.minLevel}-task-${idx}`,
      progress: 0,
      claimed: false,
    })),
  };
}

export function createFreshProgression(dateKey: string = getUtcDateKey()): ProgressionState {
  const daily = buildDailyScheduleForDate(dateKey);
  return {
    level: 1,
    xp: 0,
    gold: PROGRESSION_STARTING_GOLD,
    diamonds: PROGRESSION_STARTING_DIAMONDS,
    gamesPlayed: 0,
    gamesWon: 0,
    zeroSnapWins: 0,
    onlineWins: 0,
    roomsHosted: 0,
    biggestSnapSurvived: 0,
    loginStreak: 1,
    lastLoginDate: dateKey,
    loginClaimedToday: false,
    dailyDateKey: dateKey,
    dailyChallengeProgress: 0,
    dailyChallengeTarget: daily.challengeTarget,
    dailyChallengeTitle: daily.challengeTitle,
    dailyChallengeClaimed: false,
    dailyTasks: daily.tasks,
    notifications: [
      {
        id: `welcome-${dateKey}`,
        title: 'Welcome to Season 1!',
        body: 'Start at Lv. 1 Novice Magnet. Complete daily challenges to earn Gold & Diamonds!',
        timeLabel: 'Today',
        read: false,
      },
      {
        id: `daily-${dateKey}`,
        title: 'Daily Login Reward Ready',
        body: 'Claim your Day 1 Gold bonus in Daily Tasks.',
        timeLabel: 'Today',
        read: false,
      },
    ],
    soundEnabled: true,
    hapticsEnabled: true,
  };
}

function toSafeInt(value: unknown, fallback: number, min = 0, max = PROGRESSION_MAX_COUNTER): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function toSafeText(value: unknown, fallback: string, maxLength = 120): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : fallback;
}

function sanitizeTask(raw: unknown, index: number, dateKey: string): DailyTask | null {
  if (!raw || typeof raw !== 'object') return null;
  const task = raw as Partial<DailyTask>;
  const metric = DAILY_TASK_METRICS.includes(task.metric as DailyTaskMetric)
    ? (task.metric as DailyTaskMetric)
    : null;
  if (!metric) return null;
  const target = toSafeInt(task.target, 1, 1, 20);
  return {
    id: toSafeText(task.id, `${dateKey}-task-${index}`, 64),
    title: toSafeText(task.title, 'Daily Mission', 80),
    metric,
    target,
    progress: toSafeInt(task.progress, 0, 0, target),
    rewardGold: toSafeInt(task.rewardGold, 0, 0, 2_000_000),
    rewardDiamonds: toSafeInt(task.rewardDiamonds, 0, 0, 100_000),
    rewardXp: toSafeInt(task.rewardXp, 0, 0, 100_000),
    claimed: task.claimed === true,
  };
}

function sanitizeNotification(raw: unknown, index: number): NotificationItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<NotificationItem>;
  return {
    id: toSafeText(item.id, `notice-${index}`, 80),
    title: toSafeText(item.title, 'Update', 120),
    body: toSafeText(item.body, '', 400),
    timeLabel: toSafeText(item.timeLabel, 'Recently', 40),
    read: item.read === true,
  };
}

/**
 * Coerce untrusted input (localStorage, request body) into a valid state.
 * Unknown fields are dropped and every number is clamped.
 */
export function sanitizeProgressionState(raw: unknown, dateKey: string = getUtcDateKey()): ProgressionState {
  const fresh = createFreshProgression(dateKey);
  if (!raw || typeof raw !== 'object') return fresh;
  const source = raw as Partial<ProgressionState>;
  const daily = buildDailyScheduleForDate(dateKey);

  const tasksSource = Array.isArray(source.dailyTasks) ? source.dailyTasks : [];
  const tasks = tasksSource
    .map((task, index) => sanitizeTask(task, index, dateKey))
    .filter((task): task is DailyTask => Boolean(task));

  const notifications = (Array.isArray(source.notifications) ? source.notifications : [])
    .map((item, index) => sanitizeNotification(item, index))
    .filter((item): item is NotificationItem => Boolean(item))
    .slice(0, 12);

  const level = toSafeInt(source.level, fresh.level, 1, PROGRESSION_MAX_LEVEL);

  return {
    level,
    xp: toSafeInt(source.xp, 0, 0, Math.max(0, xpNeededForLevel(level) - 1)),
    gold: toSafeInt(source.gold, fresh.gold, 0, PROGRESSION_MAX_CURRENCY),
    diamonds: toSafeInt(source.diamonds, fresh.diamonds, 0, PROGRESSION_MAX_CURRENCY),
    gamesPlayed: toSafeInt(source.gamesPlayed, 0),
    gamesWon: toSafeInt(source.gamesWon, 0),
    zeroSnapWins: toSafeInt(source.zeroSnapWins, 0),
    onlineWins: toSafeInt(source.onlineWins, 0),
    roomsHosted: toSafeInt(source.roomsHosted, 0),
    biggestSnapSurvived: toSafeInt(source.biggestSnapSurvived, 0, 0, 64),
    loginStreak: toSafeInt(source.loginStreak, 1, 1, 100_000),
    lastLoginDate: toSafeText(source.lastLoginDate, dateKey, 10),
    loginClaimedToday: source.loginClaimedToday === true,
    dailyDateKey: toSafeText(source.dailyDateKey, dateKey, 10),
    dailyChallengeProgress: toSafeInt(
      source.dailyChallengeProgress,
      0,
      0,
      toSafeInt(source.dailyChallengeTarget, daily.challengeTarget, 1, 20)
    ),
    dailyChallengeTarget: toSafeInt(source.dailyChallengeTarget, daily.challengeTarget, 1, 20),
    dailyChallengeTitle: toSafeText(source.dailyChallengeTitle, daily.challengeTitle, 120),
    dailyChallengeClaimed: source.dailyChallengeClaimed === true,
    dailyTasks: tasks.length > 0 ? tasks : daily.tasks,
    notifications: notifications.length > 0 ? notifications : fresh.notifications,
    soundEnabled: source.soundEnabled !== false,
    hapticsEnabled: source.hapticsEnabled !== false,
  };
}

/** Add XP / currencies and level up deterministically. */
export function applyProgressionRewards(
  state: ProgressionState,
  rewards: Partial<ProgressionGrant>
): ProgressionState {
  let level = state.level;
  let xp = state.xp + Math.max(0, Math.floor(rewards.xp ?? 0));
  let guard = 0;
  while (xp >= xpNeededForLevel(level) && level < PROGRESSION_MAX_LEVEL && guard < 10_000) {
    xp -= xpNeededForLevel(level);
    level += 1;
    guard += 1;
  }
  if (level >= PROGRESSION_MAX_LEVEL) xp = Math.min(xp, xpNeededForLevel(level) - 1);

  return {
    ...state,
    level,
    xp: Math.max(0, Math.floor(xp)),
    gold: Math.min(
      PROGRESSION_MAX_CURRENCY,
      state.gold + Math.max(0, Math.floor(rewards.gold ?? 0))
    ),
    diamonds: Math.min(
      PROGRESSION_MAX_CURRENCY,
      state.diamonds + Math.max(0, Math.floor(rewards.diamonds ?? 0))
    ),
  };
}

export interface NormalizedProgression {
  state: ProgressionState;
  /** True when the stored state needed a repair (rollover or invalid values). */
  changed: boolean;
  /** True when a new UTC day was rolled over during normalization. */
  rolledOver: boolean;
}

/**
 * Repair + roll the daily cycle over using the *server* UTC date. Both the
 * backend and the client call this so a device with a wrong clock can never
 * farm an old day's missions.
 */
export function normalizeProgression(
  raw: unknown,
  opts: { now?: Date | number; notify?: boolean } = {}
): NormalizedProgression {
  const now = opts.now instanceof Date ? opts.now : new Date(opts.now ?? Date.now());
  const today = getUtcDateKey(now);
  const sanitized = sanitizeProgressionState(raw, today);
  let state = sanitized;
  let rolledOver = false;

  if (sanitized.dailyDateKey !== today) {
    const yesterday = getUtcDateKey(new Date(now.getTime() - 86400000));
    const nextStreak =
      sanitized.lastLoginDate === yesterday
        ? sanitized.loginStreak + 1
        : sanitized.lastLoginDate === today
          ? sanitized.loginStreak
          : 1;
    const rotated = buildDailyScheduleForDate(today, sanitized.level);
    state = {
      ...sanitized,
      dailyDateKey: today,
      lastLoginDate: today,
      loginStreak: nextStreak,
      loginClaimedToday: false,
      dailyChallengeProgress: 0,
      dailyChallengeTarget: rotated.challengeTarget,
      dailyChallengeTitle: rotated.challengeTitle,
      dailyChallengeClaimed: false,
      dailyTasks: rotated.tasks,
      notifications:
        opts.notify === false
          ? sanitized.notifications
          : [
              {
                id: `daily-reset-${today}`,
                title: `Day ${nextStreak} Daily Challenge Ready!`,
                body: rotated.challengeTitle,
                timeLabel: 'Just now',
                read: false,
              },
              ...sanitized.notifications,
            ].slice(0, 12),
    };
    rolledOver = true;
  }

  // Repairs to malformed stored values are persisted on the next mutation, so
  // only a real day rollover is reported as a write-worthy change.
  return { state, changed: rolledOver, rolledOver };
}

export type ProgressionEvent = {
  type: 'MATCH_COMPLETED';
  /** Client-generated idempotency key. Replayed events are ignored. */
  eventId?: string;
  /** Present for online matches so the server can verify the result. */
  roomId?: string;
  won: boolean;
  online: boolean;
  zeroSnap: boolean;
};

export interface AppliedProgressionEvent {
  state: ProgressionState;
  rewards: ProgressionGrant;
}

export function applyProgressionEvent(
  state: ProgressionState,
  event: ProgressionEvent
): AppliedProgressionEvent {
  if (event.type !== 'MATCH_COMPLETED') {
    return { state, rewards: { xp: 0, gold: 0, diamonds: 0 } };
  }

  const rewards = event.won ? MATCH_WIN_REWARDS : MATCH_LOSS_REWARDS;
  const withProgress: ProgressionState = {
    ...state,
    gamesPlayed: state.gamesPlayed + 1,
    gamesWon: state.gamesWon + (event.won ? 1 : 0),
    zeroSnapWins: state.zeroSnapWins + (event.won && event.zeroSnap ? 1 : 0),
    onlineWins: state.onlineWins + (event.won && event.online ? 1 : 0),
    dailyChallengeProgress: Math.min(
      state.dailyChallengeTarget,
      state.dailyChallengeProgress + 1
    ),
    dailyTasks: state.dailyTasks.map((task) => {
      let increment = 0;
      if (task.metric === 'GAMES_PLAYED') increment = 1;
      else if (task.metric === 'GAMES_WON' && event.won) increment = 1;
      else if (task.metric === 'ZERO_SNAP_WIN' && event.won && event.zeroSnap) increment = 1;
      else if (task.metric === 'ONLINE_GAMES' && event.online) increment = 1;
      if (increment === 0) return task;
      return { ...task, progress: Math.min(task.target, task.progress + increment) };
    }),
  };

  return { state: applyProgressionRewards(withProgress, rewards), rewards };
}

export type ProgressionClaim =
  | { kind: 'LOGIN' }
  | { kind: 'CHALLENGE' }
  | { kind: 'TASK'; taskId: string };

export interface AppliedProgressionClaim {
  state: ProgressionState;
  granted: ProgressionGrant;
}

/** Returns null when the claim is not currently valid (already claimed / not ready). */
export function applyProgressionClaim(
  state: ProgressionState,
  claim: ProgressionClaim
): AppliedProgressionClaim | null {
  if (claim.kind === 'LOGIN') {
    if (state.loginClaimedToday) return null;
    const dayIndex = (Math.max(1, state.loginStreak) - 1) % 7;
    const reward = LOGIN_REWARDS_7DAY[dayIndex];
    const granted: ProgressionGrant = {
      xp: DAILY_LOGIN_XP,
      gold: reward.gold,
      diamonds: reward.diamonds,
    };
    return {
      state: applyProgressionRewards({ ...state, loginClaimedToday: true }, granted),
      granted,
    };
  }

  if (claim.kind === 'CHALLENGE') {
    if (state.dailyChallengeClaimed || state.dailyChallengeProgress < state.dailyChallengeTarget) {
      return null;
    }
    return {
      state: applyProgressionRewards(
        { ...state, dailyChallengeClaimed: true },
        DAILY_CHALLENGE_REWARDS
      ),
      granted: { ...DAILY_CHALLENGE_REWARDS },
    };
  }

  const task = state.dailyTasks.find((item) => item.id === claim.taskId);
  if (!task || task.claimed || task.progress < task.target) return null;
  const granted: ProgressionGrant = {
    xp: task.rewardXp,
    gold: task.rewardGold,
    diamonds: task.rewardDiamonds,
  };
  return {
    state: applyProgressionRewards(
      {
        ...state,
        dailyTasks: state.dailyTasks.map((item) =>
          item.id === task.id ? { ...item, claimed: true } : item
        ),
      },
      granted
    ),
    granted,
  };
}

/**
 * Strip fields that belong to a single device before persisting on the server.
 * Notifications, sound and haptics stay local so signing in on a second phone
 * does not overwrite that phone's preferences.
 */
export function toServerProgressionState(state: ProgressionState): ProgressionState {
  return { ...state, notifications: [], soundEnabled: true, hapticsEnabled: true };
}

/** Re-apply device-local fields on top of a server-owned state. */
export function mergeServerProgression(
  local: ProgressionState,
  server: ProgressionState
): ProgressionState {
  return {
    ...server,
    notifications: local.notifications,
    soundEnabled: local.soundEnabled,
    hapticsEnabled: local.hapticsEnabled,
  };
}

/**
 * Merge a device's local progress into an account. Used only when the account
 * has no saved progress yet (first sign-in after this update), so existing
 * local players keep what they earned.
 */
export function mergeLocalProgressionIntoAccount(
  local: ProgressionState,
  account: ProgressionState | null
): ProgressionState {
  if (!account) return sanitizeProgressionState(toServerProgressionState(local));
  return {
    ...account,
    gamesPlayed: Math.max(account.gamesPlayed, local.gamesPlayed),
    gamesWon: Math.max(account.gamesWon, local.gamesWon),
    zeroSnapWins: Math.max(account.zeroSnapWins, local.zeroSnapWins),
    onlineWins: Math.max(account.onlineWins, local.onlineWins),
    roomsHosted: Math.max(account.roomsHosted, local.roomsHosted),
    biggestSnapSurvived: Math.max(account.biggestSnapSurvived, local.biggestSnapSurvived),
  };
}
