import React, { useLayoutEffect, useRef, useState } from 'react';
import type { RopeSize, SurfaceTheme } from '@mrg/physics';
import { SpriteIcon } from '../components/SpriteIcon';
import { AboutUsContent } from '../components/AboutUsModal';
import { CountryFlag } from '../components/CountryFlag';
import { CountryPickerModal } from '../components/CountryPickerModal';
import { detectDefaultCountry, getCountryName } from '../engine/countries';
import type { IncomingRoomInvite } from '../engine/invites';
import {
  xpNeededForLevel,
  type PlayerProgressionState,
} from '../engine/progression';
import { getRankProgress, getRankThumbUrl } from '../engine/ranks';

function HubDialog({ label, close, children }: {
  label: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={label} className="hub-dialog"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      {children}
    </dialog>
  );
}

interface HomeHubScreenProps {
  playerName: string;
  avatarUrl?: string | null;
  country?: string | null;
  ropeSize: RopeSize;
  surface: SurfaceTheme;
  turnTimerSec: number;
  progression: PlayerProgressionState;
  onChangeRopeSize: (size: RopeSize) => void;
  onChangeTurnTimer: (sec: number) => void;
  onChangeCountry?: (country: string) => void;
  onOpenOfflineSetup: () => void;
  onlineReady: boolean;
  onStartQuickMatch: (ranked: boolean) => void;
  onCreatePrivateRoom: () => void;
  onJoinRoomCode: (code: string) => void;
  onClaimDailyChallenge: () => void;
  onMarkNotificationsRead: () => void;
  pendingInvites?: IncomingRoomInvite[];
  onAcceptInvite?: (invite: IncomingRoomInvite) => void;
  onDeclineInvite?: (invite: IncomingRoomInvite) => void;
  onToggleSound: () => void;
  onToggleHaptics: () => void;
  onOpenProfile: () => void;
  statusMessage?: string | null;
}

export const HomeHubScreen: React.FC<HomeHubScreenProps> = ({
  playerName,
  avatarUrl,
  country,
  progression,
  onChangeCountry,
  onOpenOfflineSetup,
  onlineReady,
  onStartQuickMatch,
  onCreatePrivateRoom,
  onJoinRoomCode,
  onClaimDailyChallenge,
  onMarkNotificationsRead,
  pendingInvites = [],
  onAcceptInvite,
  onDeclineInvite,
  onToggleSound,
  onToggleHaptics,
  onOpenProfile,
  statusMessage,
}) => {
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [showAboutUs, setShowAboutUs] = useState(false);
  const [tipBanner, setTipBanner] = useState<string | null>(null);

  const rankInfo = getRankProgress(progression.level);
  const xpMax = xpNeededForLevel(progression.level);
  const xpPct = Math.min(100, Math.round((progression.xp / xpMax) * 100));
  const unreadCount = progression.notifications.filter((n) => !n.read).length + pendingInvites.length;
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

  return (
    <>
      {/* ==================== MOBILE & TABLET (< 1024px) ==================== */}
      <div className="hub-mobile">
        <section className="hero-wrap hub-hero">
          <div className="hub-hero-top">
            <div className="hub-topbar hub-topbar--clean">
              <div className="hub-topbar-left">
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
              </div>

              <div className="hub-topbar-right">
                <button
                  type="button"
                  className="pill-card hub-bell"
                  aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
                  onClick={() => {
                    setShowNotifs(true);
                    setShowSettings(false);
                  }}
                >
                  {unreadCount > 0 && <span className="mrg-nav-badge">{unreadCount}</span>}
                  <img src="/icons/notification-circle.png" alt="" className="circle-icon-img" />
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
                  <img src="/icons/setting-circle.png" alt="" className="circle-icon-img" />
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="img-action-btn img-play-btn play-online-overlay"
            aria-label="Play Online — Challenge players worldwide"
            onClick={() => onStartQuickMatch(false)}
          >
            {onlineReady ? <img src="/assets/play-online-btn.webp" alt="PLAY ONLINE" loading="eager" decoding="async" /> : <span className="hub-online-text">PLAY ONLINE<small>Sign in or reconnect to play</small></span>}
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
              <img src="/assets/local-play-card.webp" alt="Local Play — Play with friends nearby" loading="eager" decoding="async" />
            </button>

            <button
              type="button"
              className="img-action-btn img-tile-btn"
              aria-label="Private Room — Create or join with code"
              onClick={() => setShowJoinModal(true)}
            >
              <img src="/assets/private-room-card.webp" alt="Private Room — Create or join with code" loading="eager" decoding="async" />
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
              disabled={progression.dailyChallengeClaimed}
              style={!challengeReady && !progression.dailyChallengeClaimed ? { opacity: 0.72 } : undefined}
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
              ) : challengeReady ? (
                'Claim'
              ) : (
                'In Progress'
              )}
            </button>
          </section>

          {(statusMessage || tipBanner) && (
            <button
              type="button"
              className="hub-toast-pill"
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
              <span className="hub-profile-sub" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <img
                  src={getRankThumbUrl(rankInfo.current)}
                  alt=""
                  style={{ width: '18px', height: '18px', objectFit: 'contain', filter: 'drop-shadow(0 2px 3px rgba(0, 0, 0, 0.3))' }}
                />
                Lv. {progression.level} &bull; {rankInfo.current.name}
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
            <img src="/icons/ranking.svg" alt="" width={36} height={36} style={{ flexShrink: 0 }} />
            <span>
              <small>Next Rank</small>
              <strong>{rankInfo.next ? rankInfo.next.name : 'MAX RANK'}</strong>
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
            <img src="/icons/notification-circle.png" alt="" className="circle-icon-img" />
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
            <img src="/icons/setting-circle.png" alt="" className="circle-icon-img" />
          </button>
        </header>

        <div className="desk-grid">
          {/* Open transparent window over the full-page looping hero video */}
          <div className="desk-hero-spacer" aria-hidden="true" />

          <section className="desk-panel">
            <button
              type="button"
              className="img-action-btn img-play-btn"
              aria-label="Play Online — Challenge players worldwide"
              onClick={() => onStartQuickMatch(false)}
            >
              {onlineReady ? <img src="/assets/play-online-btn.webp" alt="PLAY ONLINE" loading="eager" decoding="async" /> : <span className="hub-online-text">PLAY ONLINE<small>Sign in or reconnect to play</small></span>}
            </button>

            <div className="hub-tiles">
              <button
                type="button"
                className="img-action-btn img-tile-btn"
                aria-label="Local Play — Play with friends nearby"
                onClick={onOpenOfflineSetup}
              >
                <img src="/assets/local-play-card.webp" alt="Local Play — Play with friends nearby" loading="eager" decoding="async" />
              </button>

              <button
                type="button"
                className="img-action-btn img-tile-btn"
                aria-label="Private Room — Create or join with code"
                onClick={() => setShowJoinModal(true)}
              >
                <img src="/assets/private-room-card.webp" alt="Private Room — Create or join with code" loading="eager" decoding="async" />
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
                disabled={progression.dailyChallengeClaimed}
                style={!challengeReady && !progression.dailyChallengeClaimed ? { opacity: 0.72 } : undefined}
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
                ) : challengeReady ? (
                  'Claim'
                ) : (
                  'In Progress'
                )}
              </button>
            </section>
          </section>
        </div>

        {(statusMessage || tipBanner) && (
          <button
            type="button"
            className="hub-toast-pill"
            onClick={() => setTipBanner(null)}
          >
            {tipBanner || statusMessage}
          </button>
        )}
      </div>

      {/* Private Room Modal */}
      {showJoinModal && (
        <HubDialog label="Private Room" close={() => setShowJoinModal(false)}>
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
              aria-label="Six character room code"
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
                disabled={joinCode.trim().length !== 6}
                onClick={() => {
                  setShowJoinModal(false);
                  onJoinRoomCode(joinCode.trim());
                }}
              >
                Join Room
              </button>
            </div>
          </div>
        </HubDialog>
      )}

      {/* Notification Modal */}
      {showNotifs && (
        <HubDialog label="Notifications" close={() => setShowNotifs(false)}>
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '300px', overflowY: 'auto' }}>
              {pendingInvites.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 900, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#0B7A54' }}>
                    Room Invites ({pendingInvites.length})
                  </div>
                  {pendingInvites.map((inv) => (
                    <div
                      key={inv.id}
                      style={{
                        padding: '10px',
                        borderRadius: '14px',
                        background: '#EBFBF4',
                        border: '1.5px solid #16C784',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            overflow: 'hidden',
                            flexShrink: 0,
                            display: 'grid',
                            placeItems: 'center',
                            background: 'linear-gradient(135deg, #0D5C4E 0%, #16C784 100%)',
                            color: '#fff',
                            fontWeight: 900,
                            fontSize: '0.8rem',
                          }}
                        >
                          {inv.fromAvatarUrl ? (
                            <img
                              src={inv.fromAvatarUrl}
                              alt={inv.fromUsername}
                              referrerPolicy="no-referrer"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            inv.fromUsername.slice(0, 1).toUpperCase()
                          )}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0B4A3E' }}>
                            {inv.fromUsername} challenged you!
                          </div>
                          <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#3F6A62' }}>
                            Lv.{inv.fromLevel} &bull; Room {inv.roomCode}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn-emerald"
                          style={{ flex: 1, padding: '6px 10px', fontSize: '0.76rem', borderRadius: '10px' }}
                          onClick={() => {
                            setShowNotifs(false);
                            onAcceptInvite?.(inv);
                          }}
                        >
                          Accept &amp; Join
                        </button>
                        <button
                          type="button"
                          className="btn-cream"
                          style={{ padding: '6px 12px', fontSize: '0.76rem', borderRadius: '10px' }}
                          onClick={() => onDeclineInvite?.(inv)}
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
        </HubDialog>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <HubDialog label="Settings" close={() => setShowSettings(false)}>
          <div
            className="parchment-card"
            style={{ width: '100%', maxWidth: '360px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <SpriteIcon name="gear" size={20} />
              Settings
            </h3>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem', flexShrink: 0 }}>Country</span>
              <button
                type="button"
                aria-label="Country"
                onClick={() => {
                  setShowSettings(false);
                  setShowCountryPicker(true);
                }}
                style={{
                  maxWidth: '195px',
                  width: '100%',
                  padding: '6px 10px',
                  borderRadius: '10px',
                  border: '1.5px solid #D9C9A5',
                  background: '#FFFDF7',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  color: 'var(--ink-dark)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px',
                  cursor: 'pointer',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                  <CountryFlag code={country || detectDefaultCountry()} size="sm" />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {getCountryName(country || detectDefaultCountry())}
                  </span>
                </span>
                <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#0B7A5C', flexShrink: 0 }}>▾</span>
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Sound Effects</span>
              <button
                type="button"
                className={progression.soundEnabled ? 'btn-emerald' : 'btn-cream'}
                style={{ padding: '6px 14px', fontSize: '0.78rem' }}
                aria-label="Sound effects"
                aria-pressed={progression.soundEnabled}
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
                aria-label="Haptic feedback"
                aria-pressed={progression.hapticsEnabled}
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
            <button
              type="button"
              className="btn-cream"
              onClick={() => {
                setShowSettings(false);
                setShowAboutUs(true);
              }}
            >
              About Us
            </button>
            <button type="button" className="btn-emerald" onClick={() => setShowSettings(false)}>
              Done
            </button>
          </div>
        </HubDialog>
      )}

      {/* About Us Modal */}
      {showAboutUs && (
        <HubDialog label="About Us" close={() => setShowAboutUs(false)}>
          <AboutUsContent onClose={() => setShowAboutUs(false)} />
        </HubDialog>
      )}
      {showCountryPicker && (
        <CountryPickerModal
          selectedCode={country || detectDefaultCountry()}
          onSelect={(code) => {
            onChangeCountry?.(code);
            setShowCountryPicker(false);
          }}
          onClose={() => setShowCountryPicker(false)}
        />
      )}
    </>
  );
};
