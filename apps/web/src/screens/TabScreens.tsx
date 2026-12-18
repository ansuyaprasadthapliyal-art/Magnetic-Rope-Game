import React, { useState } from 'react';
import type { BotDifficulty, SurfaceTheme } from '@mrg/physics';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import type { AuthUserProfile } from '../engine/RemoteMatchClient';
import {
  ACHIEVEMENTS_60,
  PROFILE_FEATURED_IDS,
  formatRelativeTime,
  type AchievementCheckContext,
  type ProfileExtrasState,
} from '../engine/achievements';
import {
  MAGNET_SKINS,
  MAGNET_SKIN_CATEGORIES,
  type MagnetSkinCategory,
  type MagnetSkinId,
} from '../engine/magnetSkins';
import {
  LOGIN_REWARDS_7DAY,
  RANK_TIERS,
  STANDARD_BADGES,
  getRankForLevel,
  xpNeededForLevel,
  type PlayerProgressionState,
} from '../engine/progression';

export const SoloScreen: React.FC<{
  progression: PlayerProgressionState;
  onClaimLoginReward: () => void;
  onClaimTask: (taskId: string) => void;
  onPlayBot: (diff: BotDifficulty) => void;
  onPlayDailyPuzzle: () => void;
}> = ({ progression, onClaimLoginReward, onClaimTask, onPlayBot, onPlayDailyPuzzle }) => {
  const [diff, setDiff] = useState<BotDifficulty>('MEDIUM');
  const currentDay = ((progression.loginStreak - 1) % 7) + 1;

  return (
    <div className="mrg-container">
      <h1 className="hero-title-gold" style={{ fontSize: '1.5rem', textAlign: 'center' }}>
        DAILY TASKS &amp; SOLO
      </h1>

      {/* 7-Day Auto-Repeating Login Rewards */}
      <div className="parchment-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
            📅 7-Day Login Streak (Day {progression.loginStreak})
          </div>
          {!progression.loginClaimedToday ? (
            <button type="button" className="btn-emerald" style={{ padding: '5px 12px', fontSize: '0.74rem' }} onClick={onClaimLoginReward}>
              Claim Day {currentDay}
            </button>
          ) : (
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2f8a3d' }}>✓ Claimed</span>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px' }}>
          {LOGIN_REWARDS_7DAY.map((r) => {
            const isToday = r.day === currentDay;
            const isPast = r.day < currentDay || (isToday && progression.loginClaimedToday);
            return (
              <div
                key={r.day}
                style={{
                  padding: '6px 2px',
                  borderRadius: '10px',
                  textAlign: 'center',
                  fontSize: '0.62rem',
                  fontWeight: 800,
                  background: isToday ? '#dff7d2' : isPast ? '#e7dec6' : '#fffdf7',
                  border: isToday ? '1.5px solid #2f8a3d' : '1px solid #d5c6a3',
                  opacity: isPast && !isToday ? 0.65 : 1,
                }}
              >
                <div>D{r.day}</div>
                <div>🪙{r.gold}</div>
                {r.diamonds > 0 && <div>💎{r.diamonds}</div>}
              </div>
            );
          })}
        </div>
      </div>

      {/* 90-Day Rotating Daily Tasks */}
      <div className="parchment-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
          ✅ Today&apos;s Rotating Tasks (90-Day Season)
        </div>
        {progression.dailyTasks.map((t) => {
          const done = t.progress >= t.target;
          return (
            <div
              key={t.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                padding: '8px 10px',
                borderRadius: '12px',
                background: '#fffdf7',
                border: '1px solid #dfd3b5',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: '0.8rem' }}>{t.title}</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                  {Math.min(t.progress, t.target)}/{t.target} • 🪙{t.rewardGold} 💎{t.rewardDiamonds} +{t.rewardXp}XP
                </div>
              </div>
              {t.claimed ? (
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2f8a3d' }}>✓</span>
              ) : done ? (
                <button
                  type="button"
                  className="btn-gold"
                  style={{ padding: '5px 10px', fontSize: '0.72rem' }}
                  onClick={() => onClaimTask(t.id)}
                >
                  Claim
                </button>
              ) : (
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--ink-muted)' }}>In Progress</span>
              )}
            </div>
          );
        })}
      </div>

      {/* Daily Magnetic Puzzle & AI Bot */}
      <div className="parchment-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>🎯 Daily Magnetic Puzzle</div>
        <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
          Pre-arranged tabletop challenge. Place all remaining magnets without triggering a snap.
        </div>
        <button type="button" className="btn-gold" onClick={onPlayDailyPuzzle}>
          PLAY TODAY&apos;S PUZZLE
        </button>
      </div>

      <div className="parchment-card" style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>🤖 Practice vs. AI Bot</div>
        <div style={{ display: 'flex', gap: '8px' }}>
          {(['EASY', 'MEDIUM', 'HARD'] as BotDifficulty[]).map((d) => (
            <button
              key={d}
              type="button"
              className={diff === d ? 'btn-gold' : 'btn-cream'}
              style={{ flex: 1, fontSize: '0.76rem' }}
              onClick={() => setDiff(d)}
            >
              {d}
            </button>
          ))}
        </div>
        <button type="button" className="btn-copper" onClick={() => onPlayBot(diff)}>
          START SOLO MATCH
        </button>
      </div>
    </div>
  );
};

export const AchievementsScreen: React.FC<{
  progression: PlayerProgressionState;
  unlockedSkinsCount?: number;
  bestStreak?: number;
  hasGoogleAuth?: boolean;
  privateRoomsHosted?: number;
  invitesSent?: number;
}> = ({
  progression,
  unlockedSkinsCount = 1,
  bestStreak = progression.loginStreak,
  hasGoogleAuth = false,
  privateRoomsHosted = 0,
  invitesSent = 0,
}) => {
  const rankInfo = getRankForLevel(progression.level);
  const [filter, setFilter] = useState<'ALL' | 'UNLOCKED' | 'LOCKED'>('ALL');
  const ctx: AchievementCheckContext = {
    progression,
    unlockedSkinsCount,
    bestStreak: Math.max(bestStreak, progression.loginStreak),
    hasGoogleAuth,
    privateRoomsHosted,
    invitesSent,
  };
  const evaluated = ACHIEVEMENTS_60.map((b) => ({
    ...b,
    unlocked: b.isUnlocked(ctx),
  }));
  const unlockedCount = evaluated.filter((b) => b.unlocked).length;
  const visible = evaluated.filter((b) =>
    filter === 'ALL' ? true : filter === 'UNLOCKED' ? b.unlocked : !b.unlocked
  );

  return (
    <div className="mrg-container">
      <h1 className="hero-title-gold" style={{ fontSize: '1.5rem', textAlign: 'center' }}>
        ACHIEVEMENTS &amp; RANKS
      </h1>

      <div className="parchment-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
            🏆 Achievement Badges ({unlockedCount}/{ACHIEVEMENTS_60.length})
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            {(['ALL', 'UNLOCKED', 'LOCKED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={filter === tab ? 'btn-emerald' : 'btn-cream'}
                style={{ padding: '5px 11px', fontSize: '0.72rem' }}
                onClick={() => setFilter(tab)}
              >
                {tab === 'ALL' ? `All (${ACHIEVEMENTS_60.length})` : tab === 'UNLOCKED' ? `Unlocked (${unlockedCount})` : `Locked (${ACHIEVEMENTS_60.length - unlockedCount})`}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))', gap: '10px' }}>
          {visible.map((b) => (
            <div
              key={b.id}
              className={`profile-badge-item ${b.unlocked ? '' : 'is-locked'}`}
              style={{
                padding: '10px 8px',
                borderRadius: '14px',
                background: b.unlocked ? 'rgba(22, 199, 132, 0.12)' : 'rgba(255, 255, 255, 0.55)',
                border: b.unlocked ? '1.5px solid #16C784' : '1px solid rgba(18, 48, 58, 0.12)',
              }}
            >
              <div className="profile-badge-icon-wrap" style={{ width: '54px', height: '54px' }}>
                <img src={b.svgUrl} alt={b.title} loading="lazy" />
                {!b.unlocked && <span className="profile-badge-lock">🔒</span>}
              </div>
              <div style={{ fontWeight: 800, fontSize: '0.76rem', lineHeight: 1.2 }}>{b.title}</div>
              <div style={{ fontSize: '0.66rem', color: 'var(--ink-muted)', lineHeight: 1.2 }}>{b.description}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="parchment-card" style={{ padding: '14px' }}>
        <div style={{ fontWeight: 800, fontSize: '0.92rem', marginBottom: '8px' }}>
          📈 10-Tier Rank Ladder (Current: Lv. {progression.level} {rankInfo.current.name})
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          {RANK_TIERS.map((tier) => {
            const reached = progression.level >= tier.minLevel;
            return (
              <div
                key={tier.name}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '6px 10px',
                  borderRadius: '10px',
                  background: reached ? '#dff7d2' : '#fffdf7',
                  border: reached ? '1px solid #2f8a3d' : '1px solid #e2d7bc',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                }}
              >
                <span>{tier.icon} {tier.name}</span>
                <span>Lv. {tier.minLevel}+</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const CollectionScreen: React.FC<{
  surface: SurfaceTheme;
  onSelectSurface: (s: SurfaceTheme) => void;
  equippedSkin: MagnetSkinId;
  unlockedSkins: MagnetSkinId[];
  gold: number;
  diamonds: number;
  onEquipSkin: (skinId: MagnetSkinId) => void;
  onUnlockSkin: (skinId: MagnetSkinId) => void;
}> = ({
  surface,
  onSelectSurface,
  equippedSkin,
  unlockedSkins,
  gold,
  diamonds,
  onEquipSkin,
  onUnlockSkin,
}) => {
  const [skinFilter, setSkinFilter] = useState<'ALL' | MagnetSkinCategory>('ALL');
  const visibleSkins =
    skinFilter === 'ALL'
      ? MAGNET_SKINS
      : MAGNET_SKINS.filter((s) => s.category === skinFilter);

  return (
    <div className="mrg-container">
      <h1 className="hero-title-gold" style={{ fontSize: '1.5rem', textAlign: 'center' }}>
        CUSTOMIZE TABLE
      </h1>
      <div className="parchment-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>Tabletop Surfaces</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
          {(
            [
              { id: 'WOOD', label: 'Warm Oak', desc: 'Balanced' },
              { id: 'FELT', label: 'Green Felt', desc: 'High Grip' },
              { id: 'ICE', label: 'Frosted Ice', desc: 'Slippery' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={surface === item.id ? 'btn-emerald' : 'btn-cream'}
              style={{
                padding: '12px 6px',
                flexDirection: 'column',
                borderRadius: '14px',
              }}
              onClick={() => onSelectSurface(item.id)}
            >
              <div style={{ fontSize: '0.82rem', fontWeight: 800 }}>{item.label}</div>
              <div style={{ fontSize: '0.68rem', opacity: 0.85 }}>{item.desc}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="parchment-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
            Magnet Skins ({unlockedSkins.length}/{MAGNET_SKINS.length})
          </div>
          <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <img src="/icons/coin.svg" alt="" width={16} height={16} className="coin-ic" /> {gold} &nbsp;•&nbsp;{' '}
            <img src="/icons/diamond.svg" alt="" width={16} height={16} className="gem-ic" /> {diamonds}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px' }}>
          {(['ALL', ...MAGNET_SKIN_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              className={skinFilter === cat ? 'btn-emerald' : 'btn-cream'}
              style={{
                padding: '6px 12px',
                fontSize: '0.72rem',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
              onClick={() => setSkinFilter(cat)}
            >
              {cat === 'ALL' ? `All (${MAGNET_SKINS.length})` : cat}
            </button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '10px' }}>
          {visibleSkins.map((skin) => {
            const isUnlocked = unlockedSkins.includes(skin.id);
            const isEquipped = equippedSkin === skin.id;
            const canAfford = gold >= skin.costGold && diamonds >= skin.costDiamonds;
            const priceLabel =
              skin.costGold > 0
                ? `${skin.costGold} Gold`
                : skin.costDiamonds > 0
                  ? `💎 ${skin.costDiamonds}`
                  : 'Free';

            return (
              <div
                key={skin.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '12px 10px',
                  borderRadius: '16px',
                  background: isEquipped ? 'rgba(22, 199, 132, 0.12)' : 'rgba(255, 255, 255, 0.55)',
                  border: isEquipped ? '2px solid #16C784' : '1px solid rgba(18, 48, 58, 0.12)',
                  textAlign: 'center',
                }}
              >
                <img
                  src={skin.spriteUrl}
                  alt={skin.name}
                  loading="lazy"
                  style={{ width: '64px', height: '64px', objectFit: 'contain' }}
                />
                <div style={{ fontSize: '0.82rem', fontWeight: 800, lineHeight: 1.2 }}>{skin.name}</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', lineHeight: 1.2 }}>{skin.subtitle}</div>
                {isUnlocked ? (
                  <button
                    type="button"
                    className={isEquipped ? 'btn-emerald' : 'btn-cream'}
                    style={{ width: '100%', padding: '7px 10px', fontSize: '0.74rem', marginTop: 'auto' }}
                    onClick={() => onEquipSkin(skin.id)}
                  >
                    {isEquipped ? 'Equipped' : 'Equip'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={canAfford ? 'btn-gold' : 'btn-cream'}
                    disabled={!canAfford}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      fontSize: '0.74rem',
                      marginTop: 'auto',
                      opacity: canAfford ? 1 : 0.6,
                    }}
                    onClick={() => onUnlockSkin(skin.id)}
                  >
                    Unlock{' '}
                    {skin.costGold > 0 ? (
                      <>
                        <img src="/icons/coin.svg" alt="" width={14} height={14} className="coin-ic" /> {skin.costGold}
                      </>
                    ) : skin.costDiamonds > 0 ? (
                      <>
                        <img src="/icons/diamond.svg" alt="" width={14} height={14} className="gem-ic" /> {skin.costDiamonds}
                      </>
                    ) : (
                      'Free'
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const ProfileScreen: React.FC<{
  playerName: string;
  onSaveName: (name: string) => void;
  authUser: AuthUserProfile | null;
  progression: PlayerProgressionState;
  profileExtras: ProfileExtrasState;
  unlockedSkinsCount: number;
  onUpdateExtras: (patch: Partial<ProfileExtrasState>) => void;
  onToggleSound: () => void;
  onToggleNotifications: () => void;
  onClaimDailyReward: () => void;
  onViewAllAchievements: () => void;
  onInviteFriend: () => void;
  onShareProfile: () => void;
  onOpenCustomize: () => void;
  onGoogleCredential: (credential: string) => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
}> = ({
  playerName,
  onSaveName,
  authUser,
  progression,
  profileExtras,
  unlockedSkinsCount,
  onUpdateExtras,
  onToggleSound,
  onToggleNotifications,
  onClaimDailyReward,
  onViewAllAchievements,
  onInviteFriend,
  onShareProfile,
  onOpenCustomize,
  onGoogleCredential,
  onLogout,
  onDeleteAccount,
}) => {
  const rankInfo = getRankForLevel(progression.level);
  const xpMax = xpNeededForLevel(progression.level);
  const xpPct = Math.min(100, Math.round((progression.xp / Math.max(1, xpMax)) * 100));
  const winRate =
    progression.gamesPlayed > 0
      ? Math.round((progression.gamesWon / progression.gamesPlayed) * 100)
      : 0;
  const bestStreak = Math.max(profileExtras.bestStreak, progression.loginStreak);
  const dailyClaimed = progression.loginClaimedToday;

  const [draftName, setDraftName] = useState(playerName);
  const [nameSavedFlash, setNameSavedFlash] = useState(false);
  const [privacyAgreed, setPrivacyAgreed] = useState(true);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const nameInputRef = React.useRef<HTMLInputElement | null>(null);

  const ctx: AchievementCheckContext = {
    progression,
    unlockedSkinsCount,
    bestStreak,
    hasGoogleAuth: authUser?.provider === 'GOOGLE',
    privateRoomsHosted: profileExtras.privateRoomsHosted,
    invitesSent: profileExtras.invitesSent,
  };
  const featuredBadges = PROFILE_FEATURED_IDS.map(
    (id) => ACHIEVEMENTS_60.find((a) => a.id === id) ?? ACHIEVEMENTS_60[0]
  ).map((b) => ({ ...b, unlocked: b.isUnlocked(ctx) }));

  const handleSave = () => {
    const trimmed = draftName.trim();
    if (!trimmed) return;
    onSaveName(trimmed);
    setNameSavedFlash(true);
    window.setTimeout(() => setNameSavedFlash(false), 1600);
  };

  return (
    <div className="profile-container">
      <div className="profile-card">
        {/* Hero Header */}
        <div className="profile-hero">
          <div className="profile-hero-left">
            <div className="profile-avatar-wrap">
              <div className="profile-avatar-ring">
                <div className="profile-avatar-inner">
                  {authUser?.avatarUrl ? (
                    <img
                      src={authUser.avatarUrl}
                      alt={playerName}
                      referrerPolicy="no-referrer"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    playerName.slice(0, 1).toUpperCase()
                  )}
                </div>
              </div>
              <button
                type="button"
                className="profile-avatar-edit"
                aria-label="Edit display name"
                onClick={() => nameInputRef.current?.focus()}
              >
                ✎
              </button>
            </div>

            <div className="profile-hero-meta">
              <div className="profile-name-row">
                <span className="profile-display-name">{playerName}</span>
                <span className="profile-rank-pill">
                  {rankInfo.current.icon} Lv. {progression.level} {rankInfo.current.name}
                </span>
              </div>
              <div className="profile-xp-bar-row">
                <div className="profile-xp-track">
                  <div className="profile-xp-fill" style={{ width: `${xpPct}%` }} />
                </div>
                <span style={{ fontSize: '0.82rem' }}>⭐</span>
              </div>
              <div className="profile-xp-labels">
                <span>
                  {progression.xp.toLocaleString()} / {xpMax.toLocaleString()} XP
                </span>
                <span>Next: Lv. {progression.level + 1}</span>
              </div>
            </div>
          </div>

          <div className="profile-hero-right">
            <div className="profile-currency-row">
              <div className="profile-gold-pill">
                <img src="/icons/coin.svg" alt="" width={18} height={18} className="coin-ic" />
                <span>{progression.gold.toLocaleString()} Gold</span>
              </div>
              <div className="profile-diamond-pill">
                <img src="/icons/diamond.svg" alt="" width={18} height={18} className="gem-ic" />
                <span>{progression.diamonds.toLocaleString()} Diamonds</span>
                <button
                  type="button"
                  onClick={onOpenCustomize}
                  aria-label="Spend currencies in Customize"
                  style={{
                    width: '20px',
                    height: '20px',
                    borderRadius: '999px',
                    background: '#F6C344',
                    color: '#4A2B04',
                    fontWeight: 900,
                    fontSize: '0.8rem',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  +
                </button>
              </div>
            </div>
            <div className="profile-actions-row">
              <button
                type="button"
                className="btn-emerald"
                style={{ padding: '8px 16px', fontSize: '0.8rem' }}
                onClick={() => nameInputRef.current?.focus()}
              >
                ✎ Edit Profile
              </button>
              <button
                type="button"
                className="btn-cream"
                style={{ padding: '8px 16px', fontSize: '0.8rem' }}
                onClick={onShareProfile}
              >
                🔗 Share Profile
              </button>
            </div>
          </div>
        </div>

        {/* 2-Column Body */}
        <div className="profile-body-grid">
          {/* Left Column */}
          <div className="profile-col">
            {/* Display Name */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 800 }}>Display Name</div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <input
                  ref={nameInputRef}
                  type="text"
                  value={draftName}
                  maxLength={20}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSave();
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1.5px solid #D9C9A5',
                    background: '#FFFDF7',
                    fontWeight: 700,
                    fontSize: '0.9rem',
                    color: 'var(--ink-dark)',
                  }}
                />
                <button
                  type="button"
                  className="btn-emerald"
                  style={{ padding: '10px 22px', fontSize: '0.84rem', borderRadius: '12px' }}
                  onClick={handleSave}
                >
                  {nameSavedFlash ? 'Saved ✓' : 'Save'}
                </button>
              </div>
            </div>

            {/* 4 Colored Stat Tiles */}
            <div className="profile-stats-grid">
              <div className="profile-stat-tile profile-stat-tile--games">
                <span style={{ fontSize: '1.25rem' }}>🎮</span>
                <div className="profile-stat-val">{progression.gamesPlayed}</div>
                <div className="profile-stat-lbl">Games</div>
              </div>
              <div className="profile-stat-tile profile-stat-tile--wins">
                <span style={{ fontSize: '1.25rem' }}>🏆</span>
                <div className="profile-stat-val">{progression.gamesWon}</div>
                <div className="profile-stat-lbl">Wins</div>
              </div>
              <div className="profile-stat-tile profile-stat-tile--rate">
                <span style={{ fontSize: '1.25rem' }}>🎯</span>
                <div className="profile-stat-val">{winRate}%</div>
                <div className="profile-stat-lbl">Win Rate</div>
              </div>
              <div className="profile-stat-tile profile-stat-tile--streak">
                <span style={{ fontSize: '1.25rem' }}>🔥</span>
                <div className="profile-stat-val">{progression.loginStreak}d</div>
                <div className="profile-stat-lbl">Streak</div>
                <div style={{ fontSize: '0.64rem', fontWeight: 700, color: '#C05621' }}>
                  Best: {bestStreak}d
                </div>
              </div>
            </div>

            {/* Achievements Preview (5 Featured SVG Badges) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>🏆 Achievements</div>
                <button
                  type="button"
                  onClick={onViewAllAchievements}
                  style={{
                    background: 'transparent',
                    color: '#0B7A54',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                  }}
                >
                  View All &rsaquo;
                </button>
              </div>
              <div className="profile-badges-row">
                {featuredBadges.map((b) => (
                  <div
                    key={b.id}
                    className={`profile-badge-item ${b.unlocked ? '' : 'is-locked'}`}
                    title={b.description}
                  >
                    <div className="profile-badge-icon-wrap">
                      <img src={b.svgUrl} alt={b.title} />
                      {!b.unlocked && <span className="profile-badge-lock">🔒</span>}
                    </div>
                    <div style={{ fontSize: '0.7rem', fontWeight: 800, lineHeight: 1.15 }}>{b.title}</div>
                    {!b.unlocked && (
                      <div style={{ fontSize: '0.62rem', color: 'var(--ink-muted)' }}>Locked</div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Settings & Privacy */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '4px', borderTop: '1px solid rgba(18, 48, 58, 0.08)' }}>
              <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>⚙️ Settings &amp; Privacy</div>
              <div className="profile-settings-grid">
                <div className="profile-toggle-row">
                  <span>🔊 Sound</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={progression.soundEnabled}
                    className={`profile-switch ${progression.soundEnabled ? 'is-on' : ''}`}
                    onClick={onToggleSound}
                  >
                    <span className="profile-switch-knob" />
                  </button>
                </div>
                <div className="profile-toggle-row">
                  <span>🎵 Music</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={profileExtras.musicEnabled}
                    className={`profile-switch ${profileExtras.musicEnabled ? 'is-on' : ''}`}
                    onClick={() => onUpdateExtras({ musicEnabled: !profileExtras.musicEnabled })}
                  >
                    <span className="profile-switch-knob" />
                  </button>
                </div>
                <div className="profile-toggle-row">
                  <span>🔔 Notifications</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={progression.hapticsEnabled}
                    className={`profile-switch ${progression.hapticsEnabled ? 'is-on' : ''}`}
                    onClick={onToggleNotifications}
                  >
                    <span className="profile-switch-knob" />
                  </button>
                </div>
                <div className="profile-toggle-row">
                  <span>🌐 Public Profile</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={profileExtras.publicProfile}
                    className={`profile-switch ${profileExtras.publicProfile ? 'is-on' : ''}`}
                    onClick={() => onUpdateExtras({ publicProfile: !profileExtras.publicProfile })}
                  >
                    <span className="profile-switch-knob" />
                  </button>
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                <input
                  type="checkbox"
                  checked={privacyAgreed}
                  onChange={(e) => setPrivacyAgreed(e.target.checked)}
                />
                <span>
                  I agree to the <span style={{ color: '#0B7A54', fontWeight: 700 }}>Privacy Policy</span>
                </span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                <input
                  type="checkbox"
                  checked={profileExtras.emailOptIn}
                  onChange={(e) => onUpdateExtras({ emailOptIn: e.target.checked })}
                />
                <span>Email me game news and offers</span>
              </label>
            </div>
          </div>

          {/* Right Column */}
          <div className="profile-col">
            {/* Play With Friends / Invite */}
            <div className="profile-side-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>Play With Friends</div>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0B7A54' }}>
                  ● Private Room Ready
                </span>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', lineHeight: 1.4 }}>
                Create a 6-character Private Room and send an instant invite link to challenge a friend.
              </div>
              <button
                type="button"
                className="btn-emerald"
                style={{ width: '100%', padding: '9px 14px', fontSize: '0.8rem', borderRadius: '12px' }}
                onClick={onInviteFriend}
              >
                🔗 Invite Friend to Room
              </button>
            </div>

            {/* Daily Reward Banner */}
            <div className="profile-daily-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span style={{ fontSize: '1.85rem' }}>🎁</span>
                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#3E2204' }}>Daily Reward</div>
                  <div style={{ fontSize: '0.72rem', color: '#784810' }}>
                    {dailyClaimed ? 'Claimed for today!' : 'Come back daily for more!'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className={dailyClaimed ? 'btn-cream' : 'btn-gold'}
                disabled={dailyClaimed}
                style={{
                  padding: '8px 16px',
                  fontSize: '0.8rem',
                  borderRadius: '12px',
                  opacity: dailyClaimed ? 0.7 : 1,
                }}
                onClick={onClaimDailyReward}
              >
                {dailyClaimed ? 'Claimed ✓' : '🎁 Claim'}
              </button>
            </div>

            {/* Recent Match */}
            <div className="profile-side-box">
              <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>🎮 Recent Match</div>
              {profileExtras.recentMatch ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.82rem' }}>
                      {profileExtras.recentMatch.won ? '✅ Won' : 'Played'} vs {profileExtras.recentMatch.opponent}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                      {profileExtras.recentMatch.arena} • {formatRelativeTime(profileExtras.recentMatch.timestamp)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                    <span style={{ fontWeight: 800, fontSize: '0.76rem', color: '#B57312', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      +{profileExtras.recentMatch.goldEarned}{' '}
                      <img src="/icons/coin.svg" alt="" width={14} height={14} className="coin-ic" />
                    </span>
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: '8px',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        background: profileExtras.recentMatch.won ? '#DDF5E6' : '#FFE4E4',
                        color: profileExtras.recentMatch.won ? '#0B7A54' : '#B91C1C',
                      }}
                    >
                      {profileExtras.recentMatch.won ? 'WIN' : 'LOSS'}
                    </span>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                  No recent match recorded yet — play a match to see your summary here!
                </div>
              )}
            </div>

            {/* Account Status & Sign Out / Delete */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: 'auto' }}>
              {authUser?.provider === 'GOOGLE' ? (
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0B7A54', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>✅</span> Google Account Connected (Online Ready)
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                    Connect Google to unlock Online Quick Match &amp; Private Rooms:
                  </div>
                  <GoogleSignInButton onCredential={onGoogleCredential} />
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
                {authUser?.provider === 'GOOGLE' && (
                  <button
                    type="button"
                    className="btn-cream"
                    style={{
                      padding: '8px 16px',
                      fontSize: '0.78rem',
                      borderColor: '#FCA5A5',
                      color: '#B91C1C',
                    }}
                    onClick={onLogout}
                  >
                    ↪ Sign Out
                  </button>
                )}
                {!showDeleteConfirm ? (
                  <button
                    type="button"
                    style={{
                      background: 'transparent',
                      color: '#DC2626',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      textDecoration: 'underline',
                    }}
                    onClick={() => setShowDeleteConfirm(true)}
                  >
                    Delete Account
                  </button>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn-cream"
                      style={{ padding: '5px 10px', fontSize: '0.72rem', color: '#B91C1C', borderColor: '#F87171' }}
                      onClick={() => {
                        setShowDeleteConfirm(false);
                        onDeleteAccount();
                      }}
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      className="btn-cream"
                      style={{ padding: '5px 10px', fontSize: '0.72rem' }}
                      onClick={() => setShowDeleteConfirm(false)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
