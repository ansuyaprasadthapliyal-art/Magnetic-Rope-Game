import React, { useState } from 'react';
import type { BotDifficulty, SurfaceTheme } from '@mrg/physics';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import type { AuthUserProfile } from '../engine/RemoteMatchClient';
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
}> = ({ progression }) => {
  const rankInfo = getRankForLevel(progression.level);

  return (
    <div className="mrg-container">
      <h1 className="hero-title-gold" style={{ fontSize: '1.5rem', textAlign: 'center' }}>
        ACHIEVEMENTS &amp; RANKS
      </h1>

      <div className="parchment-card" style={{ padding: '14px' }}>
        <div style={{ fontWeight: 800, fontSize: '0.92rem', marginBottom: '8px' }}>
          🏅 Standardized Milestone Badges
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '8px' }}>
          {STANDARD_BADGES.map((b) => {
            const unlocked = b.isUnlocked(progression);
            return (
              <div
                key={b.id}
                style={{
                  padding: '10px',
                  borderRadius: '12px',
                  background: unlocked ? '#dff7d2' : '#f5efe0',
                  border: unlocked ? '1.5px solid #2f8a3d' : '1px solid #d5c6a3',
                  opacity: unlocked ? 1 : 0.65,
                }}
              >
                <div style={{ fontSize: '1.3rem' }}>{b.icon}</div>
                <div style={{ fontWeight: 800, fontSize: '0.78rem', marginTop: '2px' }}>{b.title}</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>{b.description}</div>
              </div>
            );
          })}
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
          <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--ink-muted)' }}>
            🪙 {gold} &nbsp;•&nbsp; 💎 {diamonds}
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
                ? `🪙 ${skin.costGold}`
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
                    Unlock {priceLabel}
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
  onChangeName: (name: string) => void;
  authUser: AuthUserProfile | null;
  progression: PlayerProgressionState;
  onGoogleCredential: (credential: string) => void;
  onLogout: () => void;
}> = ({ playerName, onChangeName, authUser, progression, onGoogleCredential, onLogout }) => {
  const rankInfo = getRankForLevel(progression.level);
  const xpMax = xpNeededForLevel(progression.level);

  return (
    <div className="mrg-container">
      <h1 className="hero-title-gold" style={{ fontSize: '1.5rem', textAlign: 'center' }}>
        PLAYER PROFILE
      </h1>
      <div className="parchment-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '50px',
              height: '50px',
              borderRadius: '999px',
              background: 'linear-gradient(135deg, #ffe066, #d97706)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '1.2rem',
              overflow: 'hidden',
            }}
          >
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
          <div>
            <div style={{ fontWeight: 800, fontSize: '1rem' }}>{playerName}</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
              {rankInfo.current.icon} Lv. {progression.level} {rankInfo.current.name} • {progression.xp}/{xpMax} XP
            </div>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, marginTop: '2px' }}>
              🪙 {progression.gold.toLocaleString()} Gold • 💎 {progression.diamonds.toLocaleString()} Diamonds
            </div>
          </div>
        </div>

        <label style={{ fontSize: '0.76rem', fontWeight: 800 }}>
          Display Name
          <input
            type="text"
            value={playerName}
            maxLength={20}
            onChange={(e) => onChangeName(e.target.value)}
            style={{
              width: '100%',
              marginTop: '4px',
              padding: '9px 12px',
              borderRadius: '10px',
              border: '1.5px solid #d5c6a3',
              background: '#fffdf7',
              fontWeight: 700,
              fontSize: '0.9rem',
            }}
          />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', textAlign: 'center' }}>
          <div style={{ background: '#fffdf7', padding: '10px', borderRadius: '10px', border: '1px solid #dfd3b5' }}>
            <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{progression.gamesPlayed}</div>
            <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>Games</div>
          </div>
          <div style={{ background: '#fffdf7', padding: '10px', borderRadius: '10px', border: '1px solid #dfd3b5' }}>
            <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{progression.gamesWon}</div>
            <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>Wins</div>
          </div>
          <div style={{ background: '#fffdf7', padding: '10px', borderRadius: '10px', border: '1px solid #dfd3b5' }}>
            <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>{progression.loginStreak}d</div>
            <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>Streak</div>
          </div>
        </div>

        {authUser?.provider === 'GOOGLE' ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#2f8a3d' }}>
              ✓ Google Account Connected (Online Ready)
            </span>
            <button type="button" className="btn-cream" style={{ padding: '7px 12px', fontSize: '0.76rem' }} onClick={onLogout}>
              Sign Out
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
            <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
              Continue with Google to unlock Online Quick Match &amp; Private Rooms:
            </div>
            <GoogleSignInButton onCredential={onGoogleCredential} />
          </div>
        )}
      </div>
    </div>
  );
};
