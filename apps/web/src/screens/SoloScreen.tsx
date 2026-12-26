import React, { useState } from 'react';
import type { BotDifficulty } from '@mrg/physics';
import { getTaskTierForLevel } from '@mrg/shared';
import { LOGIN_REWARDS_7DAY, type PlayerProgressionState } from '../engine/progression';

function formatCompactNum(n: number): string {
  if (n >= 10_000_000) return `${(n / 10_000_000).toFixed(n % 10_000_000 === 0 ? 0 : 1)}Cr`;
  if (n >= 100_000) return `${(n / 100_000).toFixed(n % 100_000 === 0 ? 0 : 1)}L`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}K`;
  return String(n);
}

function getSecondsUntilUtcMidnight(): number {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
  return Math.max(0, Math.floor((next - now.getTime()) / 1000));
}

function formatHms(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getSeasonDaysLeft(): number {
  const dayNumber = Math.floor(Date.now() / 86_400_000);
  return 90 - (dayNumber % 90);
}

export const SoloScreen: React.FC<{
  progression: PlayerProgressionState;
  onClaimLoginReward: () => void;
  onClaimTask: (taskId: string) => void;
  onPlayBot: (diff: BotDifficulty) => void;
  onPlayDailyPuzzle: () => Promise<boolean>;
  onGoToPlay?: () => void;
  onOpenCustomize?: () => void;
}> = ({
  progression,
  onClaimLoginReward,
  onClaimTask,
  onPlayBot,
  onPlayDailyPuzzle,
  onGoToPlay,
  onOpenCustomize,
}) => {
  const [puzzleState, setPuzzleState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [diff, setDiff] = useState<BotDifficulty>('MEDIUM');
  const [resetSec, setResetSec] = useState<number>(() => getSecondsUntilUtcMidnight());
  React.useEffect(() => {
    const id = window.setInterval(() => setResetSec(getSecondsUntilUtcMidnight()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const currentDay = ((progression.loginStreak - 1) % 7) + 1;
  const doneCount = progression.dailyTasks.filter((t) => t.progress >= t.target || t.claimed).length;
  const seasonDaysLeft = getSeasonDaysLeft();
  const taskTier = getTaskTierForLevel(progression.level);

  const taskIconStyle = (metric: string) => {
    if (metric === 'GAMES_PLAYED') return { bg: '#DDF0FF', icon: '🎮' };
    if (metric === 'GAMES_WON') return { bg: '#FFE6CE', icon: '🏆' };
    if (metric === 'ZERO_SNAP_WIN') return { bg: '#DDF5E6', icon: '🎯' };
    return { bg: '#EDE5FF', icon: '🌐' };
  };

  return (
    <div className="solo-container">
      {/* Top Status Pills (No Heading as requested) */}
      <div className="solo-top-bar">
        <div className="solo-top-pill">
          <img src="/icons/coin.svg" alt="" width={18} height={18} className="coin-ic" />
          <span>{progression.gold.toLocaleString()}</span>
          {onOpenCustomize && (
            <button type="button" className="solo-plus-btn" aria-label="Open Customize" onClick={onOpenCustomize}>
              +
            </button>
          )}
        </div>
        <div className="solo-top-pill">
          <img src="/icons/diamond.svg" alt="" width={18} height={18} className="gem-ic" />
          <span>{progression.diamonds.toLocaleString()}</span>
          {onOpenCustomize && (
            <button type="button" className="solo-plus-btn" aria-label="Open Customize" onClick={onOpenCustomize}>
              +
            </button>
          )}
        </div>
        <div className="solo-top-pill">
          <span>📅</span>
          <span>Season ends in {seasonDaysLeft}d</span>
        </div>
      </div>

      {/* 2-Column Main Grid */}
      <div className="solo-grid">
        {/* Left Column: 7-Day Login Streak + Today's Rotating Tasks */}
        <div className="solo-col">
          <div className="solo-card">
            <div className="solo-card-head">
              <div>
                <div style={{ fontWeight: 900, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <span>📅</span> 7-Day Login Streak
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                  Day {currentDay} of 7 — {progression.loginClaimedToday ? `come back tomorrow for Day ${currentDay === 7 ? 1 : currentDay + 1}` : 'ready to claim today!'}
                </div>
              </div>
              {!progression.loginClaimedToday ? (
                <button
                  type="button"
                  className="btn-emerald"
                  style={{ padding: '8px 18px', fontSize: '0.82rem' }}
                  onClick={onClaimLoginReward}
                >
                  Claim Day {currentDay}
                </button>
              ) : (
                <span
                  style={{
                    padding: '6px 14px',
                    borderRadius: '999px',
                    background: '#DDF5E6',
                    color: '#0B7A54',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                  }}
                >
                  ✓ Claimed
                </span>
              )}
            </div>

            <div className="solo-streak-grid">
              {LOGIN_REWARDS_7DAY.map((r) => {
                const isToday = r.day === currentDay;
                const isDone = r.day < currentDay || (isToday && progression.loginClaimedToday);
                const isFuture = r.day > currentDay;
                return (
                  <div key={r.day} className="solo-day-col">
                    <div className="solo-step-track">
                      <span className={`solo-step-line ${isDone || isToday ? 'is-done' : ''}`} />
                      {isToday && !progression.loginClaimedToday ? (
                        <span className="solo-today-pill">Today</span>
                      ) : isDone ? (
                        <span className="solo-step-dot is-done">✓</span>
                      ) : (
                        <span className="solo-step-dot">🔒</span>
                      )}
                    </div>
                    <div
                      className={`solo-day-tile ${isToday ? 'is-today' : ''} ${isFuture ? 'is-future' : ''} ${r.day === 7 ? 'is-d7' : ''}`}
                    >
                      <div style={{ fontSize: '0.8rem' }}>
                        {isDone ? '✅' : r.day === 7 ? '🎁' : isFuture ? '🔒' : '✨'}
                      </div>
                      <div style={{ fontWeight: 900, fontSize: '0.82rem' }}>D{r.day}</div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.72rem', fontWeight: 800 }}>
                        <img src="/icons/coin.svg" alt="" width={13} height={13} className="coin-ic" />
                        <span>{formatCompactNum(r.gold)}</span>
                      </div>
                      {r.diamonds > 0 && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.72rem', fontWeight: 800 }}>
                          <img src="/icons/diamond.svg" alt="" width={13} height={13} className="gem-ic" />
                          <span>{formatCompactNum(r.diamonds)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="solo-card">
            <div className="solo-card-head">
              <div>
                <div style={{ fontWeight: 900, fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                  <span>✅</span> Today&apos;s Rotating Tasks
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 900,
                      color: taskTier.color,
                      background: taskTier.bg,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      border: `1px solid ${taskTier.color}33`,
                    }}
                  >
                    Lv.{progression.level} &bull; {taskTier.name}
                  </span>
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                  90-Day Season • 🕒 New tasks in {formatHms(resetSec)}
                </div>
              </div>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--ink-muted)' }}>
                {doneCount} of {progression.dailyTasks.length} done
              </div>
            </div>

            {progression.dailyTasks.map((t) => {
              const done = t.progress >= t.target;
              const pct = Math.min(100, Math.round((t.progress / Math.max(1, t.target)) * 100));
              const badge = taskIconStyle(t.metric);
              return (
                <div key={t.id} className="solo-task-row">
                  <div className="solo-task-icon" style={{ background: badge.bg }}>
                    {badge.icon}
                  </div>
                  <div className="solo-task-main">
                    <div style={{ fontWeight: 800, fontSize: '0.86rem' }}>{t.title}</div>
                    <div className="solo-task-bar">
                      <div className="solo-task-track">
                        <div className="solo-task-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                        {Math.min(t.progress, t.target)}/{t.target}
                      </span>
                    </div>
                  </div>

                  <div className="solo-reward-pills">
                    <span className="solo-chip solo-chip--gold">
                      <img src="/icons/coin.svg" alt="" width={13} height={13} className="coin-ic" />
                      {formatCompactNum(t.rewardGold)}
                    </span>
                    {t.rewardDiamonds > 0 && (
                      <span className="solo-chip solo-chip--gem">
                        <img src="/icons/diamond.svg" alt="" width={13} height={13} className="gem-ic" />
                        {formatCompactNum(t.rewardDiamonds)}
                      </span>
                    )}
                    <span className="solo-chip solo-chip--xp">+{t.rewardXp} XP</span>
                  </div>

                  {t.claimed ? (
                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0B7A54', padding: '0 8px' }}>
                      ✓ Done
                    </span>
                  ) : done ? (
                    <button
                      type="button"
                      className="btn-gold"
                      style={{ padding: '7px 14px', fontSize: '0.76rem', borderRadius: '999px' }}
                      onClick={() => onClaimTask(t.id)}
                    >
                      Claim
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-emerald"
                      style={{ padding: '7px 16px', fontSize: '0.76rem' }}
                      onClick={() => (onGoToPlay ? onGoToPlay() : onPlayBot(diff))}
                    >
                      Go
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Daily Magnetic Puzzle + Practice vs. AI Bot */}
        <div className="solo-col">
          <div className="solo-card">
            <div style={{ fontWeight: 900, fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: '7px' }}>
              <span>🎯</span> Daily Magnetic Puzzle
            </div>
            <div className="solo-puzzle-body">
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', lineHeight: 1.45, flex: 1 }}>
                Pre-arranged tabletop challenge. Place all remaining magnets without triggering a snap.
              </div>
              <img
                src="/assets/daily-puzzle-preview.webp"
                alt="Daily Magnetic Puzzle"
                className="solo-puzzle-img"
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 800 }}>🌟 Reward:</span>
              <span className="solo-chip solo-chip--gold">
                <img src="/icons/coin.svg" alt="" width={14} height={14} className="coin-ic" /> 250
              </span>
              <span className="solo-chip solo-chip--gem">
                <img src="/icons/diamond.svg" alt="" width={14} height={14} className="gem-ic" /> 15
              </span>
            </div>
            <button
              type="button"
              className="btn-gold"
              style={{ width: '100%', padding: '12px 16px', fontSize: '0.88rem', borderRadius: '999px' }}
              disabled={puzzleState === 'loading'}
              onClick={async () => {
                setPuzzleState('loading');
                setPuzzleState(await onPlayDailyPuzzle() ? 'idle' : 'error');
              }}
            >
              {puzzleState === 'loading' ? 'Loading puzzle...' : "PLAY TODAY'S PUZZLE"}
            </button>
            {puzzleState === 'error' && <span role="status">Could not load today's puzzle. Please try again.</span>}
          </div>

          <div className="solo-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <img
                src="/assets/ai-bot-avatar.webp"
                alt="AI Bot"
                style={{ width: '42px', height: '42px', borderRadius: '999px', objectFit: 'cover', flexShrink: 0 }}
              />
              <div>
                <div style={{ fontWeight: 900, fontSize: '1.02rem' }}>Practice vs. AI Bot</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                  Warm up your pulls against the bot. No rank at risk.
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              {(['EASY', 'MEDIUM', 'HARD'] as BotDifficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  className={diff === d ? 'btn-gold' : 'btn-cream'}
                  style={{ flex: 1, fontSize: '0.78rem', padding: '9px 6px', borderRadius: '999px' }}
                  onClick={() => setDiff(d)}
                >
                  {d}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn-emerald"
              style={{ width: '100%', padding: '12px 16px', fontSize: '0.88rem' }}
              onClick={() => onPlayBot(diff)}
            >
              START SOLO MATCH
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
