import React, { useState } from 'react';
import { ACHIEVEMENTS_60, type AchievementCheckContext } from '../engine/achievements';
import type { PlayerProgressionState } from '../engine/progression';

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
      <div className="parchment-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ fontWeight: 800, fontSize: '0.98rem' }}>
            Achievement Badges ({unlockedCount}/{ACHIEVEMENTS_60.length})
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
                {tab === 'ALL'
                  ? `All (${ACHIEVEMENTS_60.length})`
                  : tab === 'UNLOCKED'
                    ? `Unlocked (${unlockedCount})`
                    : `Locked (${ACHIEVEMENTS_60.length - unlockedCount})`}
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
    </div>
  );
};
