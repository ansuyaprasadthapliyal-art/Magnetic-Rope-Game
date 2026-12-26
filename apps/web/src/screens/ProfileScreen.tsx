import React, { useEffect, useState } from 'react';
import { AvatarPickerModal } from '../components/AvatarPickerModal';
import { CountryFlag } from '../components/CountryFlag';
import { CountryPickerModal } from '../components/CountryPickerModal';
import { getDefaultApiBase } from '../engine/apiConfig';
import { detectDefaultCountry, getCountryName } from '../engine/countries';
import type { AuthUserProfile } from '../engine/RemoteMatchClient';
import {
  ACHIEVEMENTS_60,
  PROFILE_FEATURED_IDS,
  formatRelativeTime,
  type AchievementCheckContext,
  type ProfileExtrasState,
} from '../engine/achievements';
import { xpNeededForLevel, type PlayerProgressionState } from '../engine/progression';
import { getRankProgress, getRankThumbUrl } from '../engine/ranks';
import { FriendsPanel } from './FriendsPanel';
import { PrivacyPolicyModal } from '../components/PrivacyPolicyModal';

export const ProfileScreen: React.FC<{
  playerName: string;
  onSaveName: (name: string) => void;
  authUser: AuthUserProfile | null;
  sessionToken?: string | null;
  progression: PlayerProgressionState;
  profileExtras: ProfileExtrasState;
  unlockedSkinsCount: number;
  onUpdateExtras: (patch: Partial<ProfileExtrasState>) => void;
  onToggleSound: () => void;
  onToggleNotifications: () => void;
  onClaimDailyReward: () => void;
  onViewAllAchievements: () => void;
  onInviteFriend: () => void;
  onInvitePlayer: (userId: string, username: string) => Promise<boolean>;
  onShareProfile: () => Promise<string>;
  onOpenCustomize: () => void;
  onGoogleCredential?: (credential: string) => void;
  onChangeCountry?: (country: string) => void;
  onAvatarUpdated?: (avatarUrl: string) => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
}> = ({
  playerName,
  onSaveName,
  authUser,
  sessionToken = null,
  progression,
  profileExtras,
  unlockedSkinsCount,
  onUpdateExtras,
  onToggleSound,
  onToggleNotifications,
  onClaimDailyReward,
  onViewAllAchievements,
  onInviteFriend,
  onInvitePlayer,
  onShareProfile,
  onOpenCustomize,
  onChangeCountry,
  onAvatarUpdated,
  onLogout,
  onDeleteAccount,
}) => {
  const rankInfo = getRankProgress(progression.level);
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
  const [shareStatus, setShareStatus] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showPlayerSearch, setShowPlayerSearch] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState('');
  const [uidCopied, setUidCopied] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryCopied, setRecoveryCopied] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [uidSyncing, setUidSyncing] = useState(false);

  const handleRetryUidSync = async () => {
    if (!sessionToken || uidSyncing) return;
    setUidSyncing(true);
    setRecoveryError(null);
    try {
      const res = await fetch(`${getDefaultApiBase()}/v1/me`, {
        headers: { Authorization: `Bearer ${sessionToken}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        setRecoveryError('Session expired — please sign out and tap Play Online again.');
        return;
      }
      if (!res.ok) {
        setRecoveryError(`Could not sync UID (HTTP ${res.status}). Tap to retry.`);
        return;
      }
      const data = (await res.json()) as { user?: Partial<AuthUserProfile> };
      if (data.user?.playerUid) {
        // Persist refreshed profile so UID shows immediately on reload too.
        try {
          const raw = localStorage.getItem('mrg_auth_session');
          if (raw) {
            const parsed = JSON.parse(raw) as { token?: string; user?: AuthUserProfile };
            localStorage.setItem(
              'mrg_auth_session',
              JSON.stringify({ ...parsed, user: { ...parsed.user, ...data.user } })
            );
          }
        } catch {}
        window.location.reload();
      } else {
        setRecoveryError('UID is still syncing on server. Please try again in a moment.');
      }
    } catch {
      setRecoveryError('Network error while syncing UID.');
    } finally {
      setUidSyncing(false);
    }
  };

  const handleLoadRecoveryCode = async (rotate = false) => {
    if (!sessionToken || recoveryBusy) return;
    if (recoveryCode && !rotate) {
      void navigator.clipboard?.writeText(recoveryCode).catch(() => {});
      setRecoveryCopied(true);
      window.setTimeout(() => setRecoveryCopied(false), 1800);
      return;
    }
    setRecoveryBusy(true);
    setRecoveryError(null);
    try {
      const url = rotate
        ? `${getDefaultApiBase()}/v1/me/recovery-code/rotate`
        : `${getDefaultApiBase()}/v1/me/recovery-code`;
      const res = await fetch(url, {
        method: rotate ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      if (res.status === 401) {
        setRecoveryError('Session expired — sign out and tap Play Online to refresh.');
        return;
      }
      if (res.status === 404) {
        setRecoveryError('Account not found on server yet — tap UID to sync.');
        return;
      }
      if (!res.ok) {
        setRecoveryError(`Could not load Recovery Code (HTTP ${res.status}). Tap to retry.`);
        return;
      }
      const data = (await res.json()) as { recoveryCode?: string };
      if (data.recoveryCode) {
        setRecoveryCode(data.recoveryCode);
        void navigator.clipboard?.writeText(data.recoveryCode).catch(() => {});
        setRecoveryCopied(true);
        window.setTimeout(() => setRecoveryCopied(false), 1800);
      } else {
        setRecoveryError('No Recovery Code returned. Please try again.');
      }
    } catch {
      setRecoveryError('Network error — check your connection and tap again.');
    } finally {
      setRecoveryBusy(false);
    }
  };
  const nameInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleSelectAvatar = async (nextUrl: string) => {
    setShowAvatarPicker(false);
    if (!sessionToken || !authUser) {
      onAvatarUpdated?.(nextUrl);
      setAvatarMsg('Avatar updated ✓');
      window.setTimeout(() => setAvatarMsg(''), 2000);
      return;
    }
    setAvatarBusy(true);
    setAvatarMsg('');
    try {
      const res = await fetch(`${getDefaultApiBase()}/v1/me/avatar`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ avatarUrl: nextUrl }),
      });
      if (!res.ok) throw new Error(`HTTP_${res.status}`);
      onAvatarUpdated?.(nextUrl);
      setAvatarMsg('Avatar updated ✓');
      window.setTimeout(() => setAvatarMsg(''), 2200);
    } catch {
      setAvatarMsg('Could not save avatar. Try another one.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleExportData = async () => {
    if (!sessionToken) return;
    try {
      const res = await fetch(`${getDefaultApiBase()}/v1/me/export`, {
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      if (!res.ok) return;
      const blob = new Blob([await res.text()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `magnetic-rope-data-${authUser?.playerUid ?? 'me'}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {}
  };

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
                aria-label="Choose avatar or upload photo"
                title="Choose avatar or upload photo"
                disabled={avatarBusy}
                onClick={() => setShowAvatarPicker(true)}
              >
                ✎
              </button>
            </div>

            <div className="profile-hero-meta">
              <div className="profile-name-row">
                <span className="profile-display-name" style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                  {authUser?.country && <CountryFlag code={authUser.country} size="md" />}
                  <span>{playerName}</span>
                </span>
                <span className="profile-rank-pill">
                  <img
                    src={getRankThumbUrl(rankInfo.current)}
                    alt=""
                    style={{ width: '24px', height: '24px', objectFit: 'contain', filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35))' }}
                  />
                  Lv. {progression.level} {rankInfo.current.name}
                </span>
                {authUser && (
                  authUser.playerUid ? (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(authUser.playerUid!).catch(() => {});
                        setUidCopied(true);
                        window.setTimeout(() => setUidCopied(false), 1800);
                      }}
                      title="Copy 8-digit Player UID"
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        color: '#0B7A5C',
                        background: 'rgba(22, 199, 132, 0.14)',
                        border: '1px solid rgba(22, 199, 132, 0.4)',
                        borderRadius: '999px',
                        padding: '2px 8px',
                        cursor: 'pointer',
                      }}
                    >
                      {uidCopied ? 'UID Copied ✓' : `UID: ${authUser.playerUid}`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={uidSyncing}
                      onClick={() => void handleRetryUidSync()}
                      title="Tap to refresh your 8-digit Player UID"
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        color: '#0B7A5C',
                        background: 'rgba(11, 74, 62, 0.08)',
                        border: '1px solid rgba(11, 74, 62, 0.18)',
                        borderRadius: '999px',
                        padding: '2px 8px',
                        cursor: 'pointer',
                      }}
                    >
                      {uidSyncing ? 'UID: Syncing…' : 'UID: Tap to Sync ↻'}
                    </button>
                  )
                )}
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
                onClick={async () => setShareStatus(await onShareProfile())}
              >
                🔗 Share Profile
              </button>
              {shareStatus && <span role="status">{shareStatus}</span>}
            </div>
          </div>
        </div>

        {/* 2-Column Body */}
        <div className="profile-body-grid">
          {/* Left Column */}
          <div className="profile-col">
            {/* Display Name */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0, maxWidth: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 800 }}>Display Name</div>
                {avatarMsg && <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#0B7A5C' }}>{avatarMsg}</span>}
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%', minWidth: 0, maxWidth: '100%' }}>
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
                    flex: '1 1 0',
                    minWidth: 0,
                    maxWidth: '100%',
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 12px',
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
                  style={{ padding: '10px 18px', fontSize: '0.84rem', borderRadius: '12px', flexShrink: 0 }}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>Country</span>
                <button
                  type="button"
                  aria-label="Country"
                  onClick={() => setShowCountryPicker(true)}
                  style={{
                    flex: '1 1 170px',
                    maxWidth: '230px',
                    padding: '7px 11px',
                    borderRadius: '10px',
                    border: '1.5px solid #D9C9A5',
                    background: '#FFFDF7',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    color: 'var(--ink-dark)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                    <CountryFlag code={authUser?.country || detectDefaultCountry()} size="sm" />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {getCountryName(authUser?.country || detectDefaultCountry())}
                    </span>
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#0B7A5C', flexShrink: 0 }}>Change</span>
                </button>
              </div>
              <div className="profile-settings-grid">
                <div className="profile-toggle-row">
                  <span>🔊 Sound</span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Sound effects"
                    aria-checked={progression.soundEnabled}
                    className={`profile-switch ${progression.soundEnabled ? 'is-on' : ''}`}
                    onClick={onToggleSound}
                  >
                    <span className="profile-switch-knob" />
                  </button>
                </div>
                <div className="profile-toggle-row">
                  <span>🎵 Music <small style={{ opacity: 0.65, fontSize: '0.68rem' }}>(Soon)</small></span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Background music (coming soon)"
                    disabled
                    aria-checked={false}
                    className="profile-switch"
                  >
                    <span className="profile-switch-knob" />
                  </button>
                </div>
                <div className="profile-toggle-row">
                  <span>📳 Haptics</span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Haptics and vibration feedback"
                    aria-checked={progression.hapticsEnabled}
                    className={`profile-switch ${progression.hapticsEnabled ? 'is-on' : ''}`}
                    onClick={onToggleNotifications}
                  >
                    <span className="profile-switch-knob" />
                  </button>
                </div>
                <div className="profile-toggle-row">
                  <span>🌐 Public Profile <small>(Unavailable)</small></span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Public profile visibility"
                    disabled
                    aria-checked={false}
                    className="profile-switch"
                  >
                    <span className="profile-switch-knob" />
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.73rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(true)}
                  style={{ color: '#0B7A54', fontWeight: 800, background: 'transparent', textDecoration: 'underline', padding: 0, cursor: 'pointer' }}
                >
                  Privacy Policy (DPDP Notice)
                </button>
                {authUser && (
                  <button
                    type="button"
                    onClick={() => void handleLoadRecoveryCode(false)}
                    style={{ color: '#0B7A54', fontWeight: 800, background: 'transparent', textDecoration: 'underline', padding: 0, cursor: 'pointer' }}
                  >
                    {recoveryBusy
                      ? 'Loading code...'
                      : recoveryCode
                        ? recoveryCopied
                          ? `${recoveryCode} (Copied ✓)`
                          : `Backup Code: ${recoveryCode}`
                        : 'Get Backup Recovery Code'}
                  </button>
                )}
                {authUser && recoveryCode && (
                  <button
                    type="button"
                    disabled={recoveryBusy}
                    onClick={() => void handleLoadRecoveryCode(true)}
                    style={{ color: '#B45309', fontWeight: 700, background: 'transparent', textDecoration: 'underline', padding: 0, cursor: 'pointer' }}
                  >
                    Regenerate Code
                  </button>
                )}
                {authUser && (
                  <button
                    type="button"
                    onClick={() => void handleExportData()}
                    style={{ color: '#0B7A54', fontWeight: 700, background: 'transparent', textDecoration: 'underline', padding: 0, cursor: 'pointer' }}
                  >
                    Export My Data (JSON)
                  </button>
                )}
              </div>
              {authUser && recoveryError && (
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#B91C1C', lineHeight: 1.35 }}>
                  {recoveryError}
                </div>
              )}
              {authUser && recoveryCode && (
                <div style={{ fontSize: '0.67rem', fontWeight: 700, color: '#92400E', lineHeight: 1.35 }}>
                  Keep this code private — anyone with this code can restore your account. Tap <strong>Regenerate Code</strong> if it is ever shared by mistake.
                </div>
              )}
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
              <button
                type="button"
                className="btn-cream"
                style={{ width: '100%', padding: '9px 14px', fontSize: '0.8rem', borderRadius: '12px' }}
                onClick={() => setShowPlayerSearch((v) => !v)}
              >
                {showPlayerSearch ? 'Hide Friends & Search' : 'Friends & Search Player'}
              </button>

              {showPlayerSearch && (
                <div
                  style={{
                    paddingTop: '6px',
                    borderTop: '1px solid rgba(18, 48, 58, 0.1)',
                  }}
                >
                  <FriendsPanel
                    currentUserId={authUser?.id ?? null}
                    sessionToken={sessionToken}
                    isGoogleSignedIn={Boolean(authUser)}
                    onInvitePlayer={onInvitePlayer}
                  />
                </div>
              )}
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
              {authUser ? (
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0B7A54', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>✅</span> Player Profile Active (Online Ready)
                </div>
              ) : (
                <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                  Tap <strong>Play Online</strong> on the Home screen to set up your name, avatar &amp; country!
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
                {authUser && (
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
                    Reset Local Progress
                  </button>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                    <span style={{ fontSize: '0.68rem', color: '#7F1D1D', fontWeight: 600 }}>
                      Resets this game on this device and signs out. Your remote account is kept.
                    </span>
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
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {showAvatarPicker && (
        <AvatarPickerModal
          currentAvatar={authUser?.avatarUrl ?? null}
          onSelect={(url) => void handleSelectAvatar(url)}
          onClose={() => setShowAvatarPicker(false)}
        />
      )}
      {showCountryPicker && (
        <CountryPickerModal
          selectedCode={authUser?.country || detectDefaultCountry()}
          onSelect={(code) => {
            onChangeCountry?.(code);
            setShowCountryPicker(false);
          }}
          onClose={() => setShowCountryPicker(false)}
        />
      )}
      {showPrivacyModal && <PrivacyPolicyModal onClose={() => setShowPrivacyModal(false)} />}
    </div>
  );
};
