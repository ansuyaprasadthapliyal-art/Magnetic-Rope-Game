import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ALL_RANKS,
  getRankFullUrl,
  getRankProgress,
  getRankThumbUrl,
  getRankVideoUrls,
  type RankEntry,
} from '../engine/ranks';
import { getRankThemeColor } from '../engine/rankThemes';
import { RankUpRevealModal } from './RankUpRevealModal';
import { LeaderboardPanel } from './LeaderboardPanel';

const TrophySvg: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M7 4h10v5a5 5 0 0 1-10 0V4Z"
      fill="#F6B93B"
      stroke="#9C650C"
      strokeWidth="1.6"
    />
    <path
      d="M7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3M12 14v5M8 20h8"
      stroke="#9C650C"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </svg>
);

const CheckSvg: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <circle cx="10" cy="10" r="8.5" fill="#16C784" />
    <path
      d="M6.2 10.2 8.8 12.8 14 7.5"
      stroke="#ffffff"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const LockSvg: React.FC = () => (
  <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <rect x="4.5" y="9" width="11" height="8" rx="2" fill="#94A3B8" />
    <path
      d="M7 9V6.8a3 3 0 0 1 6 0V9"
      stroke="#64748B"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

export const RankLadderScreen: React.FC<{
  playerLevel: number;
  currentUserId?: string | null;
  sessionToken?: string | null;
}> = ({ playerLevel, currentUserId = null, sessionToken = null }) => {
  const [viewMode, setViewMode] = useState<'LADDER' | 'LEADERBOARD'>('LADDER');
  const progress = getRankProgress(playerLevel);
  const { current, next, levelsRemaining, progressPct, isMaxRank } = progress;

  const currentTileRef = useRef<HTMLButtonElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [lockedToast, setLockedToast] = useState<string | null>(null);
  const [revealRank, setRevealRank] = useState<RankEntry | null>(null);

  const showLockedMessage = (rank: RankEntry) => {
    const levelsAway = Math.max(1, rank.level - playerLevel);
    setLockedToast(
      `Reach Lv.${rank.level} to unlock ${rank.name} (${levelsAway} level${levelsAway === 1 ? '' : 's'} to go)`
    );
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setLockedToast(null);
      toastTimerRef.current = null;
    }, 2400);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Preload only current + next rank thumbnails so initial open is instant.
  // Silently prefetch only the current unlocked rank's tiny video (never all 18/41).
  useEffect(() => {
    const curImg = new Image();
    curImg.src = getRankThumbUrl(current);
    if (next) {
      const nextImg = new Image();
      nextImg.src = getRankThumbUrl(next);
    }

    const videoUrls = getRankVideoUrls(current);
    if (!videoUrls) return;
    const probe = document.createElement('video');
    const prefersWebm = probe.canPlayType('video/webm; codecs="vp9"') !== '';
    const href = prefersWebm ? videoUrls.webm : videoUrls.mp4;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'fetch';
    link.href = href;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
    return () => {
      link.remove();
    };
  }, [current, next]);

  // Auto-scroll the 41-rank grid to the player's current rank on open.
  useEffect(() => {
    currentTileRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [current.level]);

  return (
    <div className="rank-container">
      <div className="rank-shell-card">
        {/* Top Header */}
        <div className="rank-header">
          <div className="rank-header-left">
            <div className="rank-header-trophy">
              <TrophySvg />
            </div>
            <div>
              <h1 style={{ fontFamily: 'var(--display)', fontSize: '1.38rem', fontWeight: 800, lineHeight: 1.1 }}>
                Rank Ladder
              </h1>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                41 Ranks &bull; Lv.1 to Lv.200
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '4px', background: 'rgba(11, 74, 62, 0.08)', padding: '3px', borderRadius: '999px' }}>
              <button
                type="button"
                className={viewMode === 'LADDER' ? 'btn-emerald' : 'btn-cream'}
                style={{ padding: '5px 12px', fontSize: '0.74rem', borderRadius: '999px' }}
                onClick={() => setViewMode('LADDER')}
              >
                41 Ranks
              </button>
              <button
                type="button"
                className={viewMode === 'LEADERBOARD' ? 'btn-emerald' : 'btn-cream'}
                style={{ padding: '5px 12px', fontSize: '0.74rem', borderRadius: '999px' }}
                onClick={() => setViewMode('LEADERBOARD')}
              >
                Top 100 Leaderboard
              </button>
            </div>
            <div className="rank-current-chip">
              <img
                src={getRankThumbUrl(current)}
                alt={current.name}
                style={{ width: '26px', height: '26px', objectFit: 'contain' }}
              />
              <span>
                Current: Lv.{playerLevel} {current.name}
              </span>
            </div>
          </div>
        </div>

        {viewMode === 'LEADERBOARD' ? (
          <LeaderboardPanel currentUserId={currentUserId} sessionToken={sessionToken} />
        ) : (
        /* 2-Column Split Body */
        <div className="rank-body-split">
          {/* Left Hero Spotlight Card */}
          <div
            className="rank-hero-panel"
            style={{ '--rank-glow': getRankThemeColor(current.level) } as React.CSSProperties}
          >
            <div className="rank-hero-pill">CURRENT RANK</div>

            <div className="rank-hero-stage">
              <div className="rank-hero-aura" aria-hidden="true" />
              <div className="rank-hero-pedestal" aria-hidden="true" />
              <img
                src={getRankFullUrl(current)}
                alt={current.name}
                className="rank-hero-badge-img"
              />
            </div>

            <div className="rank-hero-title">{current.name}</div>
            <div className="rank-hero-lvl-pill">Lv.{playerLevel}</div>

            <div className="rank-hero-progress">
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#D7FFF0' }}>
                {isMaxRank
                  ? 'MAX RANK REACHED'
                  : `${levelsRemaining} level${levelsRemaining === 1 ? '' : 's'} to ${next!.name} (Lv.${next!.level})`}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div className="rank-hero-track">
                  <div className="rank-hero-fill" style={{ width: `${progressPct}%` }} />
                </div>
                {next && (
                  <img
                    src={getRankThumbUrl(next)}
                    alt={next.name}
                    style={{ width: '22px', height: '22px', objectFit: 'contain', flexShrink: 0 }}
                  />
                )}
              </div>
            </div>

            {next ? (
              <div className="rank-hero-next-row">
                <img
                  src={getRankThumbUrl(next)}
                  alt={next.name}
                  className="rank-next-badge-img"
                />
                <div>
                  <div style={{ fontSize: '0.64rem', fontWeight: 800, letterSpacing: '0.08em', color: '#9BEFD0' }}>
                    NEXT RANK
                  </div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 800 }}>{next.name}</div>
                  <div style={{ fontSize: '0.74rem', color: getRankThemeColor(next.level), fontWeight: 800 }}>
                    Lv.{next.level}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rank-hero-next-row">
                <div>
                  <div style={{ fontSize: '0.64rem', fontWeight: 800, letterSpacing: '0.08em', color: '#FFE07D' }}>
                    PINNACLE
                  </div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 800 }}>MAX RANK</div>
                </div>
              </div>
            )}
          </div>

          {/* Right 3-Column Scrollable 41-Rank Grid */}
          <div className="rank-grid-wrap">
            <div className="rank-grid-scroll">
              <div className="rank-grid">
                {ALL_RANKS.map((r) => {
                  const isCurrent = r.level === current.level;
                  const isCompleted = r.level < current.level;
                  const isLocked = r.level > playerLevel;
                  const glowColor = getRankThemeColor(r.level);
                  return (
                    <button
                      key={r.level}
                      ref={isCurrent ? currentTileRef : undefined}
                      type="button"
                      style={{ '--rank-glow': glowColor } as React.CSSProperties}
                      className={`rank-tile ${isCurrent ? 'is-current' : ''} ${isLocked ? 'is-locked' : ''}`}
                      onClick={() => {
                        if (isLocked) {
                          showLockedMessage(r);
                        } else {
                          setRevealRank(r);
                        }
                      }}
                    >
                      {isCurrent && <span className="rank-tile-current-tag">CURRENT</span>}
                      <div className="rank-tile-stage">
                        <div className="rank-tile-aura" aria-hidden="true" />
                        <img
                          src={getRankThumbUrl(r)}
                          alt={r.name}
                          loading={isCurrent || r.level === next?.level ? 'eager' : 'lazy'}
                          className="rank-tile-thumb"
                        />
                      </div>
                      <div className="rank-tile-name">{r.name}</div>
                      <div className="rank-tile-lvl">Lv.{r.level}+</div>
                      {isCompleted && (
                        <span className="rank-tile-status-ico" aria-label="Completed">
                          <CheckSvg />
                        </span>
                      )}
                      {isLocked && (
                        <span className="rank-tile-status-ico" aria-label="Locked">
                          <LockSvg />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ textAlign: 'center', fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
              Scroll for all 41 ranks up to Lv.200 Magnetic Deity
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Floating unlock toast for locked ranks (no modal popup) */}
      {lockedToast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="hub-toast-pill"
            role="status"
            aria-live="polite"
            style={{
              zIndex: 9998,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <LockSvg />
            <span>{lockedToast}</span>
          </div>,
          document.body
        )}

      {/* Full-Screen Blurred Video / Badge Reveal (Unlocked Ranks Only) */}
      {revealRank && (
        <RankUpRevealModal
          rank={revealRank}
          headline={revealRank.level === current.level ? 'CURRENT RANK' : 'UNLOCKED RANK'}
          onClose={() => setRevealRank(null)}
        />
      )}
    </div>
  );
};
