import React, { useState } from 'react';
import type { RopeSize, SurfaceTheme } from '@mrg/physics';
import {
  BellIcon,
  CoinIcon,
  CrownIcon,
  DiamondIcon,
  Gamepad3DIcon,
  GearIcon,
  GiftBox3DIcon,
  GlobeOrbitIcon,
  LaurelTrophyBadge,
  Magnet3DIcon,
  PadlockShieldIcon,
  StopwatchIcon,
  Trophy3DIcon,
} from '../components/GameIcons';
import { HeroRopePreview } from '../components/HeroRopePreview';
import {
  getRankForLevel,
  xpNeededForLevel,
  type PlayerProgressionState,
} from '../engine/progression';
import { useInputModality } from '../hooks/useInputModality';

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
  const { isLandscapeDesktop } = useInputModality();
  const [showJoinBox, setShowJoinBox] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [currencyTip, setCurrencyTip] = useState<string | null>(null);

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

  return (
    <div className={`mrg-container ${isLandscapeDesktop ? 'hub-wide' : ''}`}>
      {/* TOP HEADER BAR */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          flexWrap: 'nowrap',
        }}
      >
        {/* Left: Profile Card (Lv. 1+ & Rank) */}
        <button
          type="button"
          className="sky-pill"
          onClick={onOpenProfile}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '5px 12px 5px 6px',
            minWidth: 0,
            textAlign: 'left',
          }}
        >
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '999px',
                background: 'linear-gradient(135deg, #ffe066, #d97706)',
                border: '2px solid #b57312',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '1rem',
                color: '#2b1a07',
                overflow: 'hidden',
              }}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={playerName}
                  referrerPolicy="no-referrer"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                playerName.slice(0, 1).toUpperCase()
              )}
            </div>
            <span
              style={{
                position: 'absolute',
                bottom: 0,
                right: 0,
                width: '10px',
                height: '10px',
                borderRadius: '999px',
                background: '#22c55e',
                border: '2px solid #fcf9f0',
              }}
            />
          </div>

          <div style={{ minWidth: 0, lineHeight: 1.15 }}>
            <div
              style={{
                fontWeight: 800,
                fontSize: '0.86rem',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '145px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <span>{playerName}</span>
              <CrownIcon size={15} />
            </div>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
              Lv. {progression.level} • {rankInfo.current.name}
              {rankInfo.prestige > 0 ? ` ★${rankInfo.prestige}` : ''}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '3px' }}>
              <div
                style={{
                  width: '68px',
                  height: '6px',
                  borderRadius: '999px',
                  background: '#dcd0b4',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${xpPct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #459d2f, #7be053)',
                  }}
                />
              </div>
              <span style={{ fontSize: '0.62rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                {progression.xp}/{xpMax}
              </span>
            </div>
          </div>
        </button>

        {/* Center (Desktop/Tablet Landscape): Next Rank Laurel Badge */}
        {isLandscapeDesktop && (
          <div
            className="sky-pill"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '4px 14px 4px 8px',
              flexShrink: 0,
            }}
          >
            <LaurelTrophyBadge size={34} />
            <div style={{ lineHeight: 1.15 }}>
              <div style={{ fontSize: '0.64rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                {rankInfo.next ? `Next Rank (Lv. ${rankInfo.next.minLevel})` : 'Max Rank'}
              </div>
              <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#2b4719' }}>
                {rankInfo.next ? rankInfo.next.name : 'Eternal Legend'}
              </div>
            </div>
          </div>
        )}

        {/* Right: Diamonds + Gold Coins + Notification Bell + Settings Gear */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <div
            style={{
              display: 'flex',
              flexDirection: isLandscapeDesktop ? 'row' : 'column',
              gap: '5px',
            }}
          >
            <button
              type="button"
              className="sky-pill"
              onClick={() => setCurrencyTip('Earn Diamonds by winning matches & 7-Day Streaks!')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '6px',
                padding: '4px 8px',
                fontSize: '0.78rem',
                fontWeight: 800,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <DiamondIcon size={18} />
                {progression.diamonds.toLocaleString()}
              </span>
              <span className="currency-plus">+</span>
            </button>
            <button
              type="button"
              className="sky-pill"
              onClick={() => setCurrencyTip('Earn Gold by playing matches & Daily Challenges!')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '6px',
                padding: '4px 8px',
                fontSize: '0.78rem',
                fontWeight: 800,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <CoinIcon size={18} />
                {progression.gold.toLocaleString()}
              </span>
              <span className="currency-plus">+</span>
            </button>
          </div>

          {/* Bell + Settings Gear */}
          <div
            style={{
              display: 'flex',
              flexDirection: isLandscapeDesktop ? 'row' : 'column',
              gap: '4px',
            }}
          >
            <button
              type="button"
              className="sky-pill"
              aria-label="Notifications"
              onClick={() => {
                setShowNotifs((v) => !v);
                setShowSettings(false);
              }}
              style={{
                width: '36px',
                height: '36px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
              }}
            >
              <BellIcon size={19} />
              {unreadCount > 0 && (
                <span className="notif-badge">{unreadCount}</span>
              )}
            </button>
            <button
              type="button"
              className="sky-pill"
              aria-label="Settings"
              onClick={() => {
                setShowSettings((v) => !v);
                setShowNotifs(false);
              }}
              style={{
                width: '36px',
                height: '36px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <GearIcon size={19} />
            </button>
          </div>
        </div>
      </div>

      {currencyTip && (
        <div
          className="parchment-card"
          onClick={() => setCurrencyTip(null)}
          style={{
            padding: '8px 14px',
            fontSize: '0.78rem',
            fontWeight: 700,
            textAlign: 'center',
            cursor: 'pointer',
          }}
        >
          {currencyTip} (Tap to dismiss)
        </div>
      )}

      {/* MAIN HUB BODY: 2-Column Landscape on Tablet/Laptop, Vertical Stack on Mobile */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isLandscapeDesktop ? '1.05fr 1fr' : '1fr',
          gap: isLandscapeDesktop ? '18px' : '10px',
          alignItems: 'center',
        }}
      >
        {/* Hero Brand + Pedestal Rope Preview */}
        <div className="hero-brand-col" style={{ textAlign: 'center', padding: '0' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '2px' }}>
            <Magnet3DIcon size={isLandscapeDesktop ? 32 : 28} />
          </div>
          <div
            className="hero-title-white"
            style={{ fontSize: isLandscapeDesktop ? '2.55rem' : '1.95rem', lineHeight: 0.94 }}
          >
            MAGNETIC
          </div>
          <div
            className="hero-title-gold"
            style={{ fontSize: isLandscapeDesktop ? '2.55rem' : '1.95rem', lineHeight: 0.96 }}
          >
            ROPE GAME
          </div>
          <div className="hero-subtitle-ribbon">
            ✦ CONNECT • PULL • SOLVE ✦
          </div>
          <HeroRopePreview ropeSize={ropeSize} />
        </div>

        {/* Mode Action Cards Stack */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* 1. Online Multiplayer */}
          <div
            className="parchment-card"
            style={{
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              <GlobeOrbitIcon size={48} className="mode-icon-shadow" />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: '0.98rem' }}>Online Multiplayer</div>
                <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                  Challenge players worldwide
                </div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    marginTop: '3px',
                    padding: '1px 8px',
                    borderRadius: '999px',
                    background: '#dcfce7',
                    color: '#166534',
                    fontSize: '0.65rem',
                    fontWeight: 800,
                  }}
                >
                  ● Online
                </span>
              </div>
            </div>
            <button
              type="button"
              className="btn-emerald"
              style={{ flexShrink: 0, fontSize: '0.86rem' }}
              onClick={() => onStartQuickMatch(false)}
            >
              ▶ Play Now
            </button>
          </div>

          {/* 2. Local Play */}
          <div
            className="parchment-card"
            style={{
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div
              style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, cursor: 'pointer' }}
              onClick={onOpenOfflineSetup}
            >
              <Gamepad3DIcon size={48} className="mode-icon-shadow" />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: '0.98rem' }}>Local Play</div>
                <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                  Play on the same device (tap to setup)
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn-cream"
              style={{ flexShrink: 0, fontSize: '0.86rem' }}
              onClick={onQuickStartPassAndPlay}
            >
              ▶ Play
            </button>
          </div>

          {/* 3. Private Room */}
          <div
            className="parchment-card"
            style={{
              padding: '12px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                <PadlockShieldIcon size={48} className="mode-icon-shadow" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.98rem' }}>Private Room</div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                    Create or join with code
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn-cream"
                style={{ flexShrink: 0, fontSize: '0.86rem' }}
                onClick={() => setShowJoinBox((v) => !v)}
              >
                👥 Join
              </button>
            </div>

            {showJoinBox && (
              <div style={{ display: 'flex', gap: '8px', paddingTop: '4px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-gold"
                  style={{ fontSize: '0.78rem', padding: '8px 12px' }}
                  onClick={onCreatePrivateRoom}
                >
                  + Create Room
                </button>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="6-CHAR CODE"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  style={{
                    flex: 1,
                    minWidth: '110px',
                    padding: '8px 10px',
                    borderRadius: '10px',
                    border: '1.5px solid #cdbd96',
                    background: '#fffdf7',
                    fontWeight: 800,
                    textAlign: 'center',
                    letterSpacing: '0.1em',
                  }}
                />
                <button
                  type="button"
                  className="btn-emerald"
                  style={{ fontSize: '0.78rem', padding: '8px 14px' }}
                  onClick={() => onJoinRoomCode(joinCode)}
                >
                  Enter
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM STRIP: Game Setup + Daily Challenge */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isLandscapeDesktop ? '1.35fr 1fr' : '1fr',
          gap: '10px',
        }}
      >
        {/* Game Setup Card */}
        <div
          className="parchment-card game-setup-card"
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <GearIcon size={24} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.86rem' }}>Game Setup</div>
              <div style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                Choose your settings
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {(['SMALL', 'MEDIUM', 'LARGE'] as RopeSize[]).map((sz) => {
              const active = ropeSize === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  className={`setup-size-btn ${active ? 'active' : ''}`}
                  onClick={() => onChangeRopeSize(sz)}
                >
                  <Magnet3DIcon size={15} />
                  <span>{sz === 'SMALL' ? 'Small' : sz === 'MEDIUM' ? 'Medium' : 'Large'}</span>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <StopwatchIcon size={18} />
            <select
              aria-label="Time Limit"
              value={turnTimerSec}
              onChange={(e) => onChangeTurnTimer(Number(e.target.value))}
              style={{
                padding: '6px 10px',
                borderRadius: '10px',
                border: '1.5px solid #d5c6a3',
                background: '#fffdf7',
                fontWeight: 700,
                fontSize: '0.76rem',
                color: 'var(--ink-dark)',
              }}
            >
              <option value={25}>25s Turn</option>
              <option value={45}>45s Turn</option>
              <option value={600}>10 Minutes</option>
              <option value={0}>No Limit</option>
            </select>
          </div>
        </div>

        {/* Daily Challenge Card */}
        <div
          className="daily-challenge-card"
          style={{
            background: 'linear-gradient(135deg, #2d6f1f 0%, #1c4d13 100%)',
            border: '1.5px solid #82c84d',
            borderRadius: '18px',
            padding: '10px 14px',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            boxShadow: '0 8px 20px rgba(24, 64, 15, 0.28)',
          }}
        >
          <Trophy3DIcon size={40} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: '0.9rem' }}>Daily Challenge</div>
            <div style={{ fontSize: '0.72rem', opacity: 0.92 }}>{progression.dailyChallengeTitle}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
              <div
                style={{
                  flex: 1,
                  height: '7px',
                  borderRadius: '999px',
                  background: 'rgba(0,0,0,0.35)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${challengePct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #8ee54f, #ffe066)',
                  }}
                />
              </div>
              <span style={{ fontSize: '0.74rem', fontWeight: 800 }}>
                {progression.dailyChallengeProgress}/{progression.dailyChallengeTarget}
              </span>
            </div>
          </div>
          {challengeReady ? (
            <button
              type="button"
              className="btn-gold"
              style={{ padding: '6px 10px', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              onClick={onClaimDailyChallenge}
            >
              <GiftBox3DIcon size={20} />
              <span>Claim!</span>
            </button>
          ) : (
            <div style={{ opacity: progression.dailyChallengeClaimed ? 0.45 : 1, flexShrink: 0 }}>
              <GiftBox3DIcon size={38} />
            </div>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          className="parchment-card"
          style={{
            padding: '8px 14px',
            fontSize: '0.78rem',
            fontWeight: 700,
            textAlign: 'center',
          }}
        >
          {statusMessage}
        </div>
      )}

      {/* Notification Popover Modal */}
      {showNotifs && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(18, 28, 12, 0.45)',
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
              <h3 style={{ fontWeight: 800 }}>🔔 Notifications</h3>
              <button
                type="button"
                className="btn-cream"
                style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                onClick={onMarkNotificationsRead}
              >
                Mark all read
              </button>
            </div>
            <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {progression.notifications.map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: '10px',
                    borderRadius: '12px',
                    background: n.read ? '#f6efe0' : '#fffdf7',
                    border: n.read ? '1px solid #dfd3b5' : '1.5px solid #459d2f',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 800 }}>
                    <span>{n.title}</span>
                    <span style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>{n.timeLabel}</span>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '2px' }}>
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

      {/* Settings Modal (Sound + Haptics Toggles + Rank Info) */}
      {showSettings && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(18, 28, 12, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
          onClick={() => setShowSettings(false)}
        >
          <div
            className="parchment-card"
            style={{ width: '100%', maxWidth: '360px', padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontWeight: 800 }}>⚙️ Settings</h3>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>🔊 Sound Effects</span>
              <button
                type="button"
                className={progression.soundEnabled ? 'btn-emerald' : 'btn-cream'}
                style={{ padding: '6px 14px', fontSize: '0.76rem' }}
                onClick={onToggleSound}
              >
                {progression.soundEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>📳 Haptic Feedback</span>
              <button
                type="button"
                className={progression.hapticsEnabled ? 'btn-emerald' : 'btn-cream'}
                style={{ padding: '6px 14px', fontSize: '0.76rem' }}
                onClick={onToggleHaptics}
              >
                {progression.hapticsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <button type="button" className="btn-cream" onClick={() => { setShowSettings(false); onOpenProfile(); }}>
              Open Account &amp; Sign Out
            </button>
            <button type="button" className="btn-emerald" onClick={() => setShowSettings(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
