import React, { useEffect, useState } from 'react';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { getDefaultApiBase } from '../engine/apiConfig';
import type { AuthUserProfile } from '../engine/RemoteMatchClient';
import {
  ACHIEVEMENTS_60,
  PROFILE_FEATURED_IDS,
  formatRelativeTime,
  type AchievementCheckContext,
  type ProfileExtrasState,
} from '../engine/achievements';
import { xpNeededForLevel, type PlayerProgressionState } from '../engine/progression';
import { getCurrentRank, getRankProgress, getRankThumbUrl } from '../engine/ranks';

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
  onInvitePlayer?: (userId: string, username: string) => void;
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
  onInvitePlayer,
  onShareProfile,
  onOpenCustomize,
  onGoogleCredential,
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
  const [privacyAgreed, setPrivacyAgreed] = useState(true);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showPlayerSearch, setShowPlayerSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    Array<{ id: string; username: string; avatarUrl: string | null; level: number; mmr: number; wins: number; losses: number }>
  >([]);
  const [failedAvatarIds, setFailedAvatarIds] = useState<Record<string, boolean>>({});
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const nameInputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!showPlayerSearch) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      setSearchError(null);
      try {
        const res = await fetch(
          `${getDefaultApiBase()}/v1/players/search?q=${encodeURIComponent(trimmed)}&limit=8`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP_${res.status}`);
        const data = (await res.json()) as {
          players?: Array<{ id: string; username: string; avatarUrl?: string | null; level?: number; mmr: number; wins: number; losses: number }>;
        };
        setSearchResults(
          Array.isArray(data.players)
            ? data.players.map((p) => ({
                ...p,
                avatarUrl: p.avatarUrl ?? null,
                level: typeof p.level === 'number' && p.level >= 1 ? Math.floor(p.level) : 1,
              }))
            : []
        );
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setSearchError('Search is temporarily unavailable. Please try again.');
        setSearchResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [showPlayerSearch, searchQuery]);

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
                  <img
                    src={getRankThumbUrl(rankInfo.current)}
                    alt=""
                    style={{ width: '24px', height: '24px', objectFit: 'contain', filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35))' }}
                  />
                  Lv. {progression.level} {rankInfo.current.name}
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
                    aria-label="Background music preference (coming soon)"
                    aria-checked={profileExtras.musicEnabled}
                    className={`profile-switch ${profileExtras.musicEnabled ? 'is-on' : ''}`}
                    onClick={() => onUpdateExtras({ musicEnabled: !profileExtras.musicEnabled })}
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
                  <span>🌐 Public Profile</span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Public profile visibility"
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
              <button
                type="button"
                className="btn-cream"
                style={{ width: '100%', padding: '9px 14px', fontSize: '0.8rem', borderRadius: '12px' }}
                onClick={() => setShowPlayerSearch((v) => !v)}
              >
                {showPlayerSearch ? 'Hide Player Search' : 'Search Player'}
              </button>

              {showPlayerSearch && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    paddingTop: '4px',
                    borderTop: '1px solid rgba(18, 48, 58, 0.1)',
                  }}
                >
                  <input
                    type="search"
                    value={searchQuery}
                    maxLength={24}
                    placeholder="Type username (min 2 chars)..."
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1.5px solid #D9C9A5',
                      background: '#FFFDF7',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      color: 'var(--ink-dark)',
                    }}
                  />
                  {searchLoading && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
                      Searching players...
                    </div>
                  )}
                  {!searchLoading && searchError && (
                    <div style={{ fontSize: '0.74rem', color: '#C53030', fontWeight: 700 }}>
                      {searchError}
                    </div>
                  )}
                  {!searchLoading && !searchError && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
                      No players found matching &quot;{searchQuery.trim()}&quot;.
                    </div>
                  )}
                  {!searchLoading && searchResults.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto' }}>
                      {searchResults.map((p) => (
                        <div
                          key={p.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '6px 10px',
                            borderRadius: '10px',
                            background: 'rgba(11, 74, 62, 0.06)',
                            border: '1px solid rgba(11, 74, 62, 0.14)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                            <div
                              style={{
                                width: '34px',
                                height: '34px',
                                borderRadius: '50%',
                                overflow: 'hidden',
                                flexShrink: 0,
                                display: 'grid',
                                placeItems: 'center',
                                background: 'linear-gradient(135deg, #0D5C4E 0%, #16C784 100%)',
                                border: '1.5px solid rgba(22, 199, 132, 0.55)',
                                color: '#FFFFFF',
                                fontWeight: 900,
                                fontSize: '0.82rem',
                              }}
                            >
                              {p.avatarUrl && !failedAvatarIds[p.id] ? (
                                <img
                                  src={p.avatarUrl}
                                  alt={p.username}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  onError={() =>
                                    setFailedAvatarIds((prev) => ({ ...prev, [p.id]: true }))
                                  }
                                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                />
                              ) : (
                                p.username.slice(0, 1).toUpperCase()
                              )}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: '0.78rem',
                                  fontWeight: 800,
                                  color: 'var(--ink-dark)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {p.username}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.68rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                                <img
                                  src={getRankThumbUrl(getCurrentRank(p.level))}
                                  alt=""
                                  style={{ width: '16px', height: '16px', objectFit: 'contain', flexShrink: 0 }}
                                />
                                <span>Lv.{p.level} &bull; {p.wins}W/{p.losses}L &bull; {p.mmr}</span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn-emerald"
                            disabled={p.id === authUser?.id}
                            style={{
                              padding: '5px 10px',
                              fontSize: '0.7rem',
                              borderRadius: '8px',
                              flexShrink: 0,
                              opacity: p.id === authUser?.id ? 0.45 : 1,
                            }}
                            onClick={() => {
                              if (p.id === authUser?.id) return;
                              setInvitedIds((prev) => ({ ...prev, [p.id]: true }));
                              if (onInvitePlayer) {
                                onInvitePlayer(p.id, p.username);
                              } else {
                                onInviteFriend();
                              }
                            }}
                          >
                            {p.id === authUser?.id ? 'You' : invitedIds[p.id] ? 'Sent ✓' : 'Invite'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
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
                    Reset Local Progress
                  </button>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                    <span style={{ fontSize: '0.68rem', color: '#7F1D1D', fontWeight: 600 }}>
                      Clears local device data &amp; signs out (remote account is kept).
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
    </div>
  );
};
