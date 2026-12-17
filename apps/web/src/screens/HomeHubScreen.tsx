import React, { useState } from 'react';
import type { RopeSize, SurfaceTheme } from '@mrg/physics';
import { LoopHeroVideo } from '../components/LoopHeroVideo';
import { SpriteIcon } from '../components/SpriteIcon';
import {
  getRankForLevel,
  xpNeededForLevel,
  type PlayerProgressionState,
} from '../engine/progression';

interface HomeHubScreenProps {
  playerName: string;
  avatarUrl?: string | null;
  ropeSize: RopeSize;
  surface: SurfaceTheme;
  turnTimerSec: number;
  progression: PlayerProgressionState;
  onChangeRopeSize: (size: RopeSize) => void;
  onChangeTurnTimer: (sec: number) => void;
  onOpenOfflineSetup: () => void;
  onQuickStartPassAndPlay: () => void;
  onStartQuickMatch: (ranked: boolean) => void;
  onCreatePrivateRoom: () => void;
  onJoinRoomCode: (code: string) => void;
  onClaimDailyChallenge: () => void;
  onMarkNotificationsRead: () => void;
  onToggleSound: () => void;
  onToggleHaptics: () => void;
  onOpenProfile: () => void;
  statusMessage?: string | null;
}

export const HomeHubScreen: React.FC<HomeHubScreenProps> = ({
  playerName,
  avatarUrl,
  ropeSize,
  turnTimerSec,
  progression,
  onChangeRopeSize,
  onChangeTurnTimer,
  onOpenOfflineSetup,
  onQuickStartPassAndPlay,
  onStartQuickMatch,
  onCreatePrivateRoom,
  onJoinRoomCode,
  onClaimDailyChallenge,
  onMarkNotificationsRead,
  onToggleSound,
  onToggleHaptics,
  onOpenProfile,
  statusMessage,
}) => {
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [tipBanner, setTipBanner] = useState<string | null>(null);
  const [heroStaticFallback, setHeroStaticFallback] = useState(false);

  const rankInfo = getRankForLevel(progression.level);
  const xpMax = xpNeededForLevel(progression.level);
  const xpPct = Math.min(100, Math.round((progression.xp / xpMax) * 100));
  const unreadCount = progression.notifications.filter((n) => !n.read).length;
  const challengeReady =
    progression.dailyChallengeProgress >= progression.dailyChallengeTarget &&
    !progression.dailyChallengeClaimed;
  const challengePct = Math.min(
    100,
    Math.round((progression.dailyChallengeProgress / Math.max(1, progression.dailyChallengeTarget)) * 100)
  );

  const renderAvatar = (iconSize: number) => (
    <span className="hub-avatar">
      {avatarUrl ? (
        <img src={avatarUrl} alt={playerName} referrerPolicy="no-referrer" />
      ) : (
        <SpriteIcon name="user" size={iconSize} />
      )}
      <span className="hub-avatar-dot" />
    </span>
  );

  const renderTitleBlock = (magnetSize: number) => (
    <div className="hub-title-block">
      <div className="hub-magnet-logo" style={{ width: magnetSize, height: magnetSize }}>
        <SpriteIcon name="magnet" size={magnetSize} />
      </div>
      <h1>
        <span className="hub-t1">MAGNETIC</span>
        <span className="hub-t2">ROPE GAME</span>
      </h1>
      <span className="hub-tagline">
        CONNECT <i /> PULL <i /> SOLVE
      </span>
    </div>
  );

  return (
    <>
      {/* ==================== MOBILE & TABLET (< 1024px) ==================== */}
      <div className="hub-mobile">
        <section className="hero-wrap hub-hero">
          <LoopHeroVideo
            className="hub-hero-art"
            src="/assets/hero-loop-mobile.mp4"
            poster="/assets/arena-mobile.webp"
            alt="Floating island stone arena with braided green and sand magnetic rope"
            onStaticFallback={setHeroStaticFallback}
          />
          <div className="hub-hero-shade" />

          <div className="hub-hero-top">
            <div className="hub-topbar">
              <button
                type="button"
                className="pill-card hub-profile"
                onClick={onOpenProfile}
                aria-label={`${playerName}, Lv. ${progression.level} ${rankInfo.current.name}`}
              >
                {renderAvatar(22)}
                <span className="hub-profile-text">
                  <span className="hub-profile-name">{playerName}</span>
                  <span className="hub-profile-sub">
                    Lv. {progression.level} • {rankInfo.current.name}
                  </span>
                  <span className="hub-xp-row">
                    <span className="hub-xp-track">
                      <span className="hub-xp-fill" style={{ width: `${xpPct}%` }} />
                    </span>
                    <span className="hub-xp-num">
                      {progression.xp}/{xpMax} XP
                    </span>
                  </span>
                </span>
              </button>

              <button
                type="button"
                className="pill-card hub-pill"
                onClick={() => setTipBanner('Earn Diamonds by winning matches & 7-Day Streaks!')}
                aria-label={`${progression.diamonds} gems`}
              >
                <img src="/icons/diamond.svg" alt="" width={20} height={20} className="gem-ic" />
                <span>{progression.diamonds.toLocaleString()}</span>
                <span className="hub-pill-plus">+</span>
              </button>

              <button
                type="button"
                className="pill-card hub-pill"
                onClick={() => setTipBanner('Earn Gold by playing matches & Daily Challenges!')}
                aria-label={`${progression.gold} coins`}
              >
                <img src="/icons/coin.svg" alt="" width={20} height={20} className="coin-ic" />
                <span>{progression.gold.toLocaleString()}</span>
                <span className="hub-pill-plus">+</span>
              </button>

              <button
                type="button"
                className="pill-card hub-gear"
                aria-label="Settings"
                onClick={() => {
                  setShowSettings(true);
                  setShowNotifs(false);
                }}
              >
                <img src="/icons/setting-rounded.svg" alt="" width={24} height={24} />
              </button>
            </div>
          </div>

          {heroStaticFallback && renderTitleBlock(62)}

          <button
            type="button"
            className="img-action-btn img-play-btn play-online-overlay"
            aria-label="Play Online — Challenge players worldwide"
            onClick={() => onStartQuickMatch(false)}
          >
            <img src="/assets/play-online-btn.webp" alt="PLAY ONLINE — Challenge players worldwide" />
          </button>
        </section>

        <div className="hub-below">
          <div className="hub-tiles">
            <button
              type="button"
              className="img-action-btn img-tile-btn"
              aria-label="Local Play — Play with friends nearby"
              onClick={onOpenOfflineSetup}
            >
              <img src="/assets/local-play-card.webp" alt="Local Play — Play with friends nearby" />
            </button>

            <button
              type="button"
              className="img-action-btn img-tile-btn"
              aria-label="Private Room — Create or join with code"
              onClick={() => setShowJoinModal(true)}
            >
              <img src="/assets/private-room-card.webp" alt="Private Room — Create or join with code" />
            </button>
          </div>

          <section className="hub-daily" aria-label="Daily Challenge">
            <span className="ic-circle">
              <SpriteIcon name="gift" size={28} />
            </span>
            <div className="hub-daily-body">
              <h2>Daily Challenge</h2>
              <p>{progression.dailyChallengeTitle}</p>
              <div className="hub-progress-row">
                <span className="hub-progress-track">
                  <span className="hub-progress-fill" style={{ width: `${challengePct}%` }} />
                </span>
                <span className="hub-progress-num">
                  {progression.dailyChallengeProgress}/{progression.dailyChallengeTarget}
                </span>
              </div>
            </div>
            <button
              type="button"
              className={`hub-claim ${progression.dailyChallengeClaimed ? 'claimed' : ''}`}
              disabled={!challengeReady && progression.dailyChallengeClaimed}
              onClick={() => {
                if (challengeReady) {
                  onClaimDailyChallenge();
                } else {
                  setTipBanner(
                    progression.dailyChallengeClaimed
                      ? 'Daily Challenge already claimed today!'
                      : `Complete ${progression.dailyChallengeTarget - progression.dailyChallengeProgress} more to claim!`
                  );
                }
              }}
            >
              {progression.dailyChallengeClaimed ? (
                <>
                  <SpriteIcon name="check" size={18} />
                  Claimed
                </>
              ) : (
                'Claim'
              )}
            </button>
          </section>

          <section className="hub-card" aria-label="Game Setup">
            <div className="hub-card-head">
              <span className="ic-circle ic-mint">
                <img src="/icons/setting.svg" alt="" width={26} height={26} />
              </span>
              <span>
                <h2>Game Setup</h2>
                <p>Choose your settings</p>
              </span>
            </div>
            <div className="hub-setup-groups">
              <div className="hub-setup-row">
                <span className="hub-group-label">Board Size</span>
                <div className="hub-chips" role="group" aria-label="Board size">
                  {(['SMALL', 'MEDIUM', 'LARGE'] as RopeSize[]).map((sz) => {
                    const active = ropeSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        className={`hub-chip ${active ? 'selected' : ''}`}
                        aria-pressed={active}
                        onClick={() => onChangeRopeSize(sz)}
                      >
                        {active && <SpriteIcon name="magnet" size={16} />}
                        <span>{sz === 'SMALL' ? 'Small' : sz === 'MEDIUM' ? 'Medium' : 'Large'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="hub-setup-row">
                <span className="hub-group-label">
                  <SpriteIcon name="clock" size={18} />
                  Time Limit
                </span>
                <select
                  aria-label="Time Limit"
                  className="hub-time-select"
                  value={turnTimerSec}
                  onChange={(e) => onChangeTurnTimer(Number(e.target.value))}
                >
                  <option value={25}>25s Turn</option>
                  <option value={45}>45s Turn</option>
                  <option value={600}>10 Minutes</option>
                  <option value={0}>No Limit</option>
                </select>
              </div>
            </div>
          </section>

          {(statusMessage || tipBanner) && (
            <button
              type="button"
              className="hub-card"
              style={{ textAlign: 'center', fontWeight: 800, fontSize: '0.84rem' }}
              onClick={() => setTipBanner(null)}
            >
              {tipBanner || statusMessage}
            </button>
          )}
        </div>
      </div>

      {/* ==================== DESKTOP (>= 1024px) ==================== */}
      <div className="hub-desktop">
        <header className="desk-topbar">
          <button
            type="button"
            className="pill-card hub-profile"
            onClick={onOpenProfile}
            aria-label={`${playerName}, Lv. ${progression.level} ${rankInfo.current.name}`}
          >
            {renderAvatar(26)}
            <span className="hub-profile-text">
              <span className="hub-profile-name">
                <span>{playerName}</span>
                <SpriteIcon name="crown" size={18} />
              </span>
              <span className="hub-profile-sub">
                Lv. {progression.level} • {rankInfo.current.name}
              </span>
              <span className="hub-xp-row">
                <span className="hub-xp-track">
                  <span className="hub-xp-fill" style={{ width: `${xpPct}%` }} />
                </span>
                <span className="hub-xp-num">
                  {progression.xp}/{xpMax} XP
                </span>
              </span>
            </span>
          </button>

          <button
            type="button"
            className="pill-card next-rank-pill"
            onClick={onOpenProfile}
          >
            <span className="ic-circle">
              <img src="/icons/ranking.svg" alt="" width={22} height={22} />
            </span>
            <span>
              <small>Next Rank</small>
              <strong>{rankInfo.next ? rankInfo.next.name : 'Eternal Legend'}</strong>
              <span className="rank-track">
                <span className="rank-fill" style={{ width: `${xpPct}%` }} />
              </span>
            </span>
          </button>

          <button
            type="button"
            className="pill-card hub-pill"
            onClick={() => setTipBanner('Earn Diamonds by winning matches & 7-Day Streaks!')}
          >
            <img src="/icons/diamond.svg" alt="" width={22} height={22} className="gem-ic" />
            <span>{progression.diamonds.toLocaleString()}</span>
            <span className="hub-pill-plus">+</span>
          </button>

          <button
            type="button"
            className="pill-card hub-pill"
            onClick={() => setTipBanner('Earn Gold by playing matches & Daily Challenges!')}
          >
            <img src="/icons/coin.svg" alt="" width={22} height={22} className="coin-ic" />
            <span>{progression.gold.toLocaleString()}</span>
            <span className="hub-pill-plus">+</span>
          </button>

          <button
            type="button"
            className="pill-card desk-bell"
            aria-label="Notifications"
            onClick={() => {
              setShowNotifs(true);
              setShowSettings(false);
            }}
          >
            {unreadCount > 0 && <span className="mrg-nav-badge">{unreadCount}</span>}
            <img src="/icons/notification.svg" alt="" width={23} height={23} />
          </button>

          <button
            type="button"
            className="pill-card hub-gear"
            aria-label="Settings"
            onClick={() => {
              setShowSettings(true);
              setShowNotifs(false);
            }}
          >
            <img src="/icons/setting-rounded.svg" alt="" width={24} height={24} />
          </button>
        </header>

        <div className="desk-grid">
          <section className="desk-hero">
            <LoopHeroVideo
              src="/assets/hero-loop-desktop.mp4"
              poster="/assets/arena-hybrid.webp"
              alt="Floating island stone arena with green and sand magnetic rope ring"
              onStaticFallback={setHeroStaticFallback}
            />
            <div className="hub-hero-shade" />
            {heroStaticFallback && renderTitleBlock(70)}
          </section>

          <section className="desk-panel">
            <button
              type="button"
              className="img-action-btn img-play-btn"
              aria-label="Play Online — Challenge players worldwide"
              onClick={() => onStartQuickMatch(false)}
            >
              <img src="/assets/play-online-btn.webp" alt="PLAY ONLINE — Challenge players worldwide" />
            </button>

            <div className="hub-tiles">
              <button
                type="button"
                className="img-action-btn img-tile-btn"
                aria-label="Local Play — Play with friends nearby"
                onClick={onQuickStartPassAndPlay}
              >
                <img src="/assets/local-play-card.webp" alt="Local Play — Play with friends nearby" />
              </button>

              <button
                type="button"
                className="img-action-btn img-tile-btn"
                aria-label="Private Room — Create or join with code"
                onClick={() => setShowJoinModal(true)}
              >
                <img src="/assets/private-room-card.webp" alt="Private Room — Create or join with code" />
              </button>
            </div>

            <section className="hub-daily" aria-label="Daily Challenge">
              <span className="ic-circle">
                <SpriteIcon name="trophy" size={28} />
              </span>
              <div className="hub-daily-body">
                <h2>Daily Challenge</h2>
                <p>{progression.dailyChallengeTitle}</p>
                <div className="hub-progress-row">
                  <span className="hub-progress-track">
                    <span className="hub-progress-fill" style={{ width: `${challengePct}%` }} />
                  </span>
                  <span className="hub-progress-num">
                    {progression.dailyChallengeProgress}/{progression.dailyChallengeTarget}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className={`hub-claim ${progression.dailyChallengeClaimed ? 'claimed' : ''}`}
                onClick={() => {
                  if (challengeReady) {
                    onClaimDailyChallenge();
                  } else {
                    setTipBanner(
                      progression.dailyChallengeClaimed
                        ? 'Daily Challenge already claimed today!'
                        : `Complete ${progression.dailyChallengeTarget - progression.dailyChallengeProgress} more to claim!`
                    );
                  }
                }}
              >
                {progression.dailyChallengeClaimed ? (
                  <>
                    <SpriteIcon name="check" size={18} />
                    Claimed
                  </>
                ) : (
                  'Claim'
                )}
              </button>
            </section>
          </section>
        </div>

        <div className="desk-bottom">
          <section className="hub-card desk-setup-card" aria-label="Game Setup">
            <div className="hub-card-head">
              <span className="ic-circle ic-mint">
                <img src="/icons/setting.svg" alt="" width={26} height={26} />
              </span>
              <span>
                <h2>Game Setup</h2>
                <p>Choose your settings</p>
              </span>
            </div>

            <div className="hub-setup-groups">
              <div>
                <span className="hub-group-label" style={{ marginBottom: '6px' }}>
                  Board Size
                </span>
                <div className="hub-chips" role="group" aria-label="Board size">
                  {(['SMALL', 'MEDIUM', 'LARGE'] as RopeSize[]).map((sz) => {
                    const active = ropeSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        className={`hub-chip ${active ? 'selected' : ''}`}
                        aria-pressed={active}
                        onClick={() => onChangeRopeSize(sz)}
                      >
                        <SpriteIcon name="magnet" size={18} />
                        <span>{sz === 'SMALL' ? 'Small' : sz === 'MEDIUM' ? 'Medium' : 'Large'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="hub-group-label" style={{ marginBottom: '6px' }}>
                  Time Limit
                </span>
                <select
                  aria-label="Time Limit"
                  className="hub-time-select"
                  value={turnTimerSec}
                  onChange={(e) => onChangeTurnTimer(Number(e.target.value))}
                >
                  <option value={25}>25s Turn</option>
                  <option value={45}>45s Turn</option>
                  <option value={600}>10 Minutes</option>
                  <option value={0}>No Limit</option>
                </select>
              </div>
            </div>
          </section>

          <section className="hub-card desk-lb-card" aria-label="Leaderboard">
            <div className="hub-card-head">
              <span className="ic-circle ic-gold">
                <SpriteIcon name="trophy" size={26} />
              </span>
              <span>
                <h2>Leaderboard</h2>
                <p>Top Magnet Players</p>
              </span>
            </div>
            <div className="lb-row">
              <span className="avatar-stack" aria-hidden="true">
                <span className="mini-av" style={{ background: 'linear-gradient(145deg,#1FA98A,#0B5B52)' }}>
                  {playerName.slice(0, 1).toUpperCase()}
                </span>
                <span className="mini-av" style={{ background: 'linear-gradient(145deg,#FF8A5C,#D84A50)' }}>
                  M
                </span>
                <span className="mini-av" style={{ background: 'linear-gradient(145deg,#FFB020,#E8890C)' }}>
                  R
                </span>
              </span>
              <button type="button" className="lb-btn" onClick={onOpenProfile}>
                <span>
                  Lv. {progression.level}
                  <br />
                  {rankInfo.current.name}
                </span>
                <SpriteIcon name="play" size={16} />
              </button>
            </div>
          </section>
        </div>

        {(statusMessage || tipBanner) && (
          <button
            type="button"
            className="hub-card"
            style={{ padding: '10px 16px', textAlign: 'center', fontWeight: 800, fontSize: '0.86rem' }}
            onClick={() => setTipBanner(null)}
          >
            {tipBanner || statusMessage}
          </button>
        )}
      </div>

      {/* Private Room Modal */}
      {showJoinModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(6, 39, 35, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
          onClick={() => setShowJoinModal(false)}
        >
          <div
            className="parchment-card"
            style={{ width: '100%', maxWidth: '380px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hub-card-head">
              <span className="ic-circle ic-peach">
                <SpriteIcon name="key" size={24} />
              </span>
              <span>
                <h2>Private Room</h2>
                <p>Create or join with a 6-character code</p>
              </span>
            </div>
            <button
              type="button"
              className="btn-emerald"
              style={{ width: '100%', padding: '12px' }}
              onClick={() => {
                setShowJoinModal(false);
                onCreatePrivateRoom();
              }}
            >
              Create New Room
            </button>
            <input
              type="text"
              maxLength={6}
              placeholder="ENTER 6-CHAR CODE"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '16px',
                border: '2px solid #E7DCC0',
                background: '#fff',
                fontWeight: 800,
                fontSize: '1.05rem',
                textAlign: 'center',
                letterSpacing: '0.18em',
              }}
            />
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn-cream"
                style={{ flex: 1 }}
                onClick={() => setShowJoinModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-gold"
                style={{ flex: 1 }}
                onClick={() => {
                  if (joinCode.trim().length < 6) return;
                  setShowJoinModal(false);
                  onJoinRoomCode(joinCode.trim());
                }}
              >
                Join Room
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notification Modal */}
      {showNotifs && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(6, 39, 35, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
          onClick={() => setShowNotifs(false)}
        >
          <div
            className="parchment-card"
            style={{ width: '100%', maxWidth: '380px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <SpriteIcon name="bell" size={20} />
                Notifications
              </h3>
              <button type="button" className="btn-cream" style={{ padding: '4px 10px', fontSize: '0.72rem' }} onClick={onMarkNotificationsRead}>
                Mark all read
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '260px', overflowY: 'auto' }}>
              {progression.notifications.map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: '10px',
                    borderRadius: '14px',
                    background: n.read ? '#F7EFE0' : '#FFFDF7',
                    border: n.read ? '1px solid #DFD3B5' : '1.5px solid #16C784',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 800 }}>
                    <span>{n.title}</span>
                    <span style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>{n.timeLabel}</span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
                    {n.body}
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className="btn-emerald" onClick={() => setShowNotifs(false)}>
              Close
            </button>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(6, 39, 35, 0.55)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
          onClick={() => setShowSettings(false)}
        >
          <div
            className="parchment-card"
            style={{ width: '100%', maxWidth: '360px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <SpriteIcon name="gear" size={20} />
              Settings
            </h3>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Sound Effects</span>
              <button
                type="button"
                className={progression.soundEnabled ? 'btn-emerald' : 'btn-cream'}
                style={{ padding: '6px 14px', fontSize: '0.78rem' }}
                onClick={onToggleSound}
              >
                {progression.soundEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Haptic Feedback</span>
              <button
                type="button"
                className={progression.hapticsEnabled ? 'btn-emerald' : 'btn-cream'}
                style={{ padding: '6px 14px', fontSize: '0.78rem' }}
                onClick={onToggleHaptics}
              >
                {progression.hapticsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <button
              type="button"
              className="btn-cream"
              onClick={() => {
                setShowSettings(false);
                onOpenOfflineSetup();
              }}
            >
              Local Match Options (2–6 Players)
            </button>
            <button
              type="button"
              className="btn-cream"
              onClick={() => {
                setShowSettings(false);
                onOpenProfile();
              }}
            >
              Account &amp; Sign Out
            </button>
            <button type="button" className="btn-emerald" onClick={() => setShowSettings(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
