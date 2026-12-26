import type { PlayerProgressionState } from './progression';

export interface AchievementCheckContext {
  progression: PlayerProgressionState;
  unlockedSkinsCount: number;
  bestStreak: number;
  hasGoogleAuth: boolean;
  privateRoomsHosted: number;
  invitesSent: number;
}

export interface AchievementDef60 {
  id: string;
  title: string;
  description: string;
  svgUrl: string;
  isUnlocked: (ctx: AchievementCheckContext) => boolean;
}

const makeDef = (
  file: string,
  title: string,
  description: string,
  isUnlocked: (ctx: AchievementCheckContext) => boolean
): AchievementDef60 => ({
  id: file.replace('.svg', ''),
  title,
  description,
  svgUrl: `/assets/achievements/${file}`,
  isUnlocked,
});

export const ACHIEVEMENTS_60: AchievementDef60[] = [
  makeDef('01-first-win.svg', 'First Win', 'Win your first match', (c) => c.progression.gamesWon >= 1),
  makeDef('02-rising-star.svg', 'Rising Star', 'Reach Level 3', (c) => c.progression.level >= 3),
  makeDef('03-champion.svg', 'Champion', 'Win 25 matches', (c) => c.progression.gamesWon >= 25),
  makeDef('04-legend.svg', 'Legend', 'Win 50 matches', (c) => c.progression.gamesWon >= 50),
  makeDef('05-unstoppable.svg', 'Unstoppable', 'Win 100 matches', (c) => c.progression.gamesWon >= 100),
  makeDef('06-on-fire.svg', 'On Fire', 'Reach a 3-day login streak', (c) => c.bestStreak >= 3),
  makeDef('07-comeback-king.svg', 'Comeback King', 'Play 15 matches', (c) => c.progression.gamesPlayed >= 15),
  makeDef('08-perfect-game.svg', 'Perfect Game', 'Win a match with zero snaps', (c) => c.progression.zeroSnapWins >= 1),
  makeDef('09-speed-winner.svg', 'Speed Winner', 'Win 3 matches', (c) => c.progression.gamesWon >= 3),
  makeDef('10-giant-slayer.svg', 'Giant Slayer', 'Win 10 online matches', (c) => c.progression.onlineWins >= 10),
  makeDef('11-magnet-master.svg', 'Magnet Master', 'Win 5 matches', (c) => c.progression.gamesWon >= 5),
  makeDef('12-rope-expert.svg', 'Rope Expert', 'Play 10 matches', (c) => c.progression.gamesPlayed >= 10),
  makeDef('13-knot-genius.svg', 'Knot Genius', 'Win 3 zero-snap matches', (c) => c.progression.zeroSnapWins >= 3),
  makeDef('14-sharp-shooter.svg', 'Sharp Shooter', 'Achieve 50%+ win rate (min 6 games)', (c) => c.progression.gamesPlayed >= 6 && c.progression.gamesWon / c.progression.gamesPlayed >= 0.5),
  makeDef('15-long-rope.svg', 'Long Rope', 'Play 25 matches', (c) => c.progression.gamesPlayed >= 25),
  makeDef('16-chain-reaction.svg', 'Chain Reaction', 'Play 30 matches', (c) => c.progression.gamesPlayed >= 30),
  makeDef('17-no-hint-hero.svg', 'No-Hint Hero', 'Win 5 zero-snap matches', (c) => c.progression.zeroSnapWins >= 5),
  makeDef('18-undo-free.svg', 'Steady Hand', 'Win 10 zero-snap matches', (c) => c.progression.zeroSnapWins >= 10),
  makeDef('19-board-master.svg', 'Board Master', 'Play 50 matches', (c) => c.progression.gamesPlayed >= 50),
  makeDef('20-precision-pro.svg', 'Precision Pro', 'Achieve 65%+ win rate (min 10 games)', (c) => c.progression.gamesPlayed >= 10 && c.progression.gamesWon / c.progression.gamesPlayed >= 0.65),
  makeDef('21-daily-player.svg', 'Daily Player', 'Log in 2 days in a row', (c) => c.bestStreak >= 2),
  makeDef('22-week-warrior.svg', 'Week Warrior', 'Reach a 7-day login streak', (c) => c.bestStreak >= 7),
  makeDef('23-monthly-legend.svg', 'Monthly Legend', 'Reach a 30-day login streak', (c) => c.bestStreak >= 30),
  makeDef('24-early-bird.svg', 'Early Bird', 'Claim a Daily Reward', (c) => c.progression.loginClaimedToday),
  makeDef('25-night-owl.svg', 'Night Owl', 'Complete a Daily Challenge', (c) => c.progression.dailyChallengeClaimed),
  makeDef('26-daily-challenger.svg', 'Daily Challenger', 'Finish 1 Daily Task', (c) => c.progression.dailyTasks.some((t) => t.claimed)),
  makeDef('27-reward-hunter.svg', 'Reward Hunter', 'Finish all 3 Daily Tasks in a day', (c) => c.progression.dailyTasks.length > 0 && c.progression.dailyTasks.every((t) => t.claimed)),
  makeDef('28-weekend-star.svg', 'Weekend Star', 'Reach a 5-day login streak', (c) => c.bestStreak >= 5),
  makeDef('29-friendly-player.svg', 'Friendly Player', 'Connect your Google Account', (c) => c.hasGoogleAuth),
  makeDef('30-social-star.svg', 'Social Star', 'Win 5 online matches', (c) => c.progression.onlineWins >= 5),
  makeDef('31-private-room-host.svg', 'Room Host', 'Host a Private Room', (c) => c.privateRoomsHosted >= 1),
  makeDef('32-local-hero.svg', 'Local Hero', 'Play 5 local or bot matches', (c) => c.progression.gamesPlayed - c.progression.onlineWins >= 5),
  makeDef('33-online-warrior.svg', 'Online Warrior', 'Win 20 online matches', (c) => c.progression.onlineWins >= 20),
  makeDef('34-invite-master.svg', 'Invite Master', 'Share or invite a friend', (c) => c.invitesSent >= 1),
  makeDef('35-team-player.svg', 'Team Player', 'Win 1 online match', (c) => c.progression.onlineWins >= 1),
  makeDef('36-rivalry.svg', 'Rivalry', 'Win 40 online matches', (c) => c.progression.onlineWins >= 40),
  makeDef('37-first-gold.svg', 'First Gold', 'Hold 500 Gold', (c) => c.progression.gold >= 500),
  makeDef('38-gold-collector.svg', 'Gold Collector', 'Hold 2,000 Gold', (c) => c.progression.gold >= 2000),
  makeDef('39-gold-tycoon.svg', 'Gold Tycoon', 'Hold 5,000 Gold', (c) => c.progression.gold >= 5000),
  makeDef('40-diamond-hunter.svg', 'Diamond Hunter', 'Hold 100 Diamonds', (c) => c.progression.diamonds >= 100),
  makeDef('41-diamond-royal.svg', 'Diamond Royal', 'Hold 300 Diamonds', (c) => c.progression.diamonds >= 300),
  makeDef('42-shopper.svg', 'Shopper', 'Unlock 2 magnet skins', (c) => c.unlockedSkinsCount >= 2),
  makeDef('43-style-icon.svg', 'Style Icon', 'Unlock 6 magnet skins', (c) => c.unlockedSkinsCount >= 6),
  makeDef('44-avatar-star.svg', 'Avatar Star', 'Customize your profile name', (c) => c.hasGoogleAuth || c.progression.gamesPlayed >= 1),
  makeDef('45-collector.svg', 'Collector', 'Unlock 15 magnet skins', (c) => c.unlockedSkinsCount >= 15),
  makeDef('46-apprentice.svg', 'Apprentice', 'Reach Level 5', (c) => c.progression.level >= 5),
  makeDef('47-skilled-player.svg', 'Skilled Player', 'Reach Level 10', (c) => c.progression.level >= 10),
  makeDef('48-master-achiever.svg', 'Master Achiever', 'Reach Level 20', (c) => c.progression.level >= 20),
  makeDef('49-grand-master.svg', 'Grand Master', 'Reach Level 35', (c) => c.progression.level >= 35),
  makeDef('50-xp-machine.svg', 'XP Machine', 'Reach Level 15', (c) => c.progression.level >= 15),
  makeDef('51-lucky-pull.svg', 'Lucky Pull', 'Win 2 matches', (c) => c.progression.gamesWon >= 2),
  makeDef('52-photo-finish.svg', 'Photo Finish', 'Win 15 matches', (c) => c.progression.gamesWon >= 15),
  makeDef('53-explorer.svg', 'Explorer', 'Play 5 matches', (c) => c.progression.gamesPlayed >= 5),
  makeDef('54-waterfall-winner.svg', 'Waterfall Winner', 'Win 20 matches', (c) => c.progression.gamesWon >= 20),
  makeDef('55-sky-champion.svg', 'Sky Champion', 'Reach Level 25', (c) => c.progression.level >= 25),
  makeDef('56-birthday-player.svg', 'Milestone Player', 'Reach a 14-day login streak', (c) => c.bestStreak >= 14),
  makeDef('57-first-purchase.svg', 'First Unlock', 'Unlock your first paid magnet skin', (c) => c.unlockedSkinsCount >= 2),
  makeDef('58-veteran.svg', 'Veteran', 'Play 100 matches', (c) => c.progression.gamesPlayed >= 100),
  makeDef('59-completionist.svg', 'Completionist', 'Unlock 30 magnet skins', (c) => c.unlockedSkinsCount >= 30),
  makeDef('60-magnetic-legend.svg', 'Magnetic Legend', 'Reach Level 50', (c) => c.progression.level >= 50),
];

export const PROFILE_FEATURED_IDS = [
  '01-first-win',
  '02-rising-star',
  '11-magnet-master',
  '12-rope-expert',
  '03-champion',
];

export interface RecentMatchSummary {
  opponent: string;
  arena: string;
  won: boolean;
  goldEarned: number;
  timestamp: number;
}

export interface ProfileExtrasState {
  guestDisplayName?: string;
  bestStreak: number;
  musicEnabled: boolean;
  publicProfile: boolean;
  emailOptIn: boolean;
  privateRoomsHosted: number;
  invitesSent: number;
  recentMatch: RecentMatchSummary | null;
}

const EXTRAS_KEY = 'mrg_profile_extras_v1';

export function loadProfileExtras(currentStreak = 1): ProfileExtrasState {
  try {
    const raw = localStorage.getItem(EXTRAS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ProfileExtrasState>;
      return {
        guestDisplayName: typeof p.guestDisplayName === 'string' ? p.guestDisplayName.trim().slice(0, 20) : undefined,
        bestStreak: Math.max(currentStreak, Number(p.bestStreak) || 1),
        musicEnabled: p.musicEnabled !== false,
        publicProfile: Boolean(p.publicProfile),
        emailOptIn: Boolean(p.emailOptIn),
        privateRoomsHosted: Number(p.privateRoomsHosted) || 0,
        invitesSent: Number(p.invitesSent) || 0,
        recentMatch: p.recentMatch ?? null,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    bestStreak: Math.max(1, currentStreak),
    musicEnabled: true,
    publicProfile: false,
    emailOptIn: false,
    privateRoomsHosted: 0,
    invitesSent: 0,
    recentMatch: null,
  };
}

export function saveProfileExtras(state: ProfileExtrasState): void {
  try {
    localStorage.setItem(EXTRAS_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
