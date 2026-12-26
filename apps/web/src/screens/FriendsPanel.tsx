import React, { useCallback, useEffect, useState } from 'react';
import {
  MAX_FRIENDS,
  fetchFriends,
  friendErrorMessage,
  removeFriend,
  respondToFriendRequest,
  searchPlayers,
  sendFriendRequest,
  type PlayerSummary,
} from '../engine/friends';
import { CountryFlag } from '../components/CountryFlag';
import { getCurrentRank, getRankThumbUrl } from '../engine/ranks';
import { xpNeededForLevel } from '../engine/progression';

interface FriendsPanelProps {
  currentUserId: string | null;
  sessionToken: string | null;
  isGoogleSignedIn: boolean;
  onInvitePlayer: (userId: string, username: string) => Promise<boolean>;
}

type FriendsTab = 'FRIENDS' | 'REQUESTS' | 'SEARCH';

export const FriendsPanel: React.FC<FriendsPanelProps> = ({
  currentUserId,
  sessionToken,
  isGoogleSignedIn,
  onInvitePlayer,
}) => {
  const [tab, setTab] = useState<FriendsTab>('SEARCH');
  const [friends, setFriends] = useState<PlayerSummary[]>([]);
  const [incoming, setIncoming] = useState<PlayerSummary[]>([]);
  const [outgoing, setOutgoing] = useState<PlayerSummary[]>([]);
  const [count, setCount] = useState(0);
  const [maxFriends, setMaxFriends] = useState(MAX_FRIENDS);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlayerSummary[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!isGoogleSignedIn || !sessionToken) return;
    try {
      const data = await fetchFriends(sessionToken);
      setFriends(data.friends);
      setIncoming(data.incoming);
      setOutgoing(data.outgoing);
      setCount(data.count);
      setMaxFriends(data.maxFriends);
    } catch {
      // Non-fatal; search still works independently.
    }
  }, [isGoogleSignedIn, sessionToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab !== 'SEARCH') return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      setSearchError(null);
      try {
        const list = await searchPlayers(trimmed, sessionToken, controller.signal);
        setResults(list);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setSearchError('Search is temporarily unavailable. Please try again.');
        setResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [tab, query, sessionToken]);

  const handleAddFriend = async (player: PlayerSummary) => {
    if (!isGoogleSignedIn || !sessionToken) {
      setFeedback('Tap Play Online first to set up your profile and add friends (max 40).');
      return;
    }
    setBusyId(player.id);
    setFeedback(null);
    const res = await sendFriendRequest(sessionToken, { targetUserId: player.id });
    setBusyId(null);
    if (!res.ok) {
      setFeedback(friendErrorMessage(res.error));
      return;
    }
    setResults((prev) =>
      prev.map((p) =>
        p.id === player.id
          ? { ...p, friendshipStatus: res.status === 'ACCEPTED' ? 'ACCEPTED' : 'PENDING_OUT' }
          : p
      )
    );
    setFeedback(
      res.status === 'ACCEPTED'
        ? `You and ${player.username} are now friends!`
        : `Friend request sent to ${player.username}.`
    );
    void loadOverview();
  };

  const handleRespond = async (player: PlayerSummary, action: 'ACCEPT' | 'DECLINE') => {
    if (!sessionToken) return;
    setBusyId(player.id);
    setFeedback(null);
    const res = await respondToFriendRequest(sessionToken, player.id, action);
    setBusyId(null);
    if (!res.ok) {
      setFeedback(friendErrorMessage(res.error));
      return;
    }
    setFeedback(
      action === 'ACCEPT' ? `Added ${player.username} as a friend!` : `Declined ${player.username}.`
    );
    void loadOverview();
  };

  const handleRemove = async (player: PlayerSummary) => {
    if (!sessionToken) return;
    setBusyId(player.id);
    setFeedback(null);
    const res = await removeFriend(sessionToken, player.id);
    setBusyId(null);
    if (!res.ok) {
      setFeedback(friendErrorMessage(res.error));
      return;
    }
    void loadOverview();
  };

  const renderRow = (p: PlayerSummary, actions: React.ReactNode) => {
    const xpMax = xpNeededForLevel(p.level);
    return (
      <div
        key={p.id}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          padding: '9px 10px',
          borderRadius: '12px',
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
            {p.avatarUrl && !failedAvatars[p.id] ? (
              <img
                src={p.avatarUrl}
                alt={p.username}
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={() => setFailedAvatars((prev) => ({ ...prev, [p.id]: true }))}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              p.username.slice(0, 1).toUpperCase()
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1, flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.84rem',
                fontWeight: 800,
                color: 'var(--ink-dark)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {p.country && <CountryFlag code={p.country} size="xs" />}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.username}</span>
            </span>
            {p.playerUid && (
              <span style={{ fontSize: '0.64rem', fontWeight: 800, color: '#0B7A5C', background: 'rgba(22,199,132,0.14)', padding: '1px 6px', borderRadius: '6px', flexShrink: 0 }}>
                #{p.playerUid}
              </span>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.69rem', fontWeight: 700, color: 'var(--ink-muted)', minWidth: 0 }}>
            <img
              src={getRankThumbUrl(getCurrentRank(p.level))}
              alt=""
              style={{ width: '16px', height: '16px', objectFit: 'contain', flexShrink: 0 }}
            />
            <span>
              Lv.{p.level} ({p.xp}/{xpMax} XP) &bull; {p.wins}W/{p.losses}L &bull; Rating {p.mmr}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>{actions}</div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '5px' }}>
          {(['SEARCH', 'FRIENDS', 'REQUESTS'] as const).map((t) => {
            const label =
              t === 'SEARCH'
                ? 'Search'
                : t === 'FRIENDS'
                  ? `Friends (${count}/${maxFriends})`
                  : incoming.length > 0
                    ? `Requests (${incoming.length})`
                    : 'Requests';
            const active = tab === t;
            return (
              <button
                key={t}
                type="button"
                className={active ? 'btn-emerald' : 'btn-cream'}
                style={{ padding: '4px 9px', fontSize: '0.69rem', borderRadius: '8px' }}
                onClick={() => {
                  setTab(t);
                  setFeedback(null);
                  if (t !== 'SEARCH') void loadOverview();
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0B7A5C', background: 'rgba(22,199,132,0.1)', padding: '5px 8px', borderRadius: '8px' }}>
          {feedback}
        </div>
      )}

      {tab === 'SEARCH' && (
        <>
          <input
            type="text"
            value={query}
            maxLength={24}
            placeholder="Search by username or 8-digit UID..."
            onChange={(e) => setQuery(e.target.value)}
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
          {searchLoading && <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 700 }}>Searching players...</div>}
          {!searchLoading && searchError && <div style={{ fontSize: '0.74rem', color: '#C53030', fontWeight: 700 }}>{searchError}</div>}
          {!searchLoading && !searchError && query.trim().length >= 2 && results.length === 0 && (
            <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
              No players found matching &quot;{query.trim()}&quot;.
            </div>
          )}
          {!searchLoading && results.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '210px', overflowY: 'auto' }}>
              {results.map((p) => {
                const isSelf = p.id === currentUserId;
                const st = p.friendshipStatus ?? 'NONE';
                return renderRow(
                  p,
                  <>
                    {!isSelf && isGoogleSignedIn && st === 'NONE' && (
                      <button
                        type="button"
                        className="btn-gold"
                        disabled={busyId === p.id}
                        style={{ padding: '4px 8px', fontSize: '0.67rem', borderRadius: '8px' }}
                        onClick={() => void handleAddFriend(p)}
                      >
                        + Add
                      </button>
                    )}
                    {!isSelf && st === 'PENDING_OUT' && (
                      <span style={{ fontSize: '0.65rem', fontWeight: 800, color: '#92400E' }}>Pending</span>
                    )}
                    {!isSelf && st === 'ACCEPTED' && (
                      <span style={{ fontSize: '0.65rem', fontWeight: 800, color: '#065F46' }}>Friend</span>
                    )}
                    {!isSelf && st === 'PENDING_IN' && (
                      <button
                        type="button"
                        className="btn-emerald"
                        disabled={busyId === p.id}
                        style={{ padding: '4px 8px', fontSize: '0.67rem', borderRadius: '8px' }}
                        onClick={() => void handleRespond(p, 'ACCEPT')}
                      >
                        Accept
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-emerald"
                      disabled={isSelf}
                      style={{ padding: '4px 8px', fontSize: '0.67rem', borderRadius: '8px', opacity: isSelf ? 0.45 : 1 }}
                      onClick={async () => {
                        if (!isSelf && (await onInvitePlayer(p.id, p.username))) {
                          setInvitedIds((prev) => ({ ...prev, [p.id]: true }));
                        }
                      }}
                    >
                      {isSelf ? 'You' : invitedIds[p.id] ? 'Sent ✓' : 'Invite'}
                    </button>
                  </>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'FRIENDS' && (
        !isGoogleSignedIn ? (
          <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
            Tap Play Online to get your 8-digit Player UID and add up to {MAX_FRIENDS} friends.
          </div>
        ) : friends.length === 0 ? (
          <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
            No friends yet — search by username or 8-digit UID to add up to {MAX_FRIENDS}.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '210px', overflowY: 'auto' }}>
            {friends.map((p) =>
              renderRow(
                p,
                <>
                  <button
                    type="button"
                    className="btn-emerald"
                    style={{ padding: '4px 8px', fontSize: '0.67rem', borderRadius: '8px' }}
                    onClick={async () => {
                      if (await onInvitePlayer(p.id, p.username)) {
                        setInvitedIds((prev) => ({ ...prev, [p.id]: true }));
                      }
                    }}
                  >
                    {invitedIds[p.id] ? 'Sent ✓' : 'Invite'}
                  </button>
                  <button
                    type="button"
                    className="btn-cream"
                    disabled={busyId === p.id}
                    style={{ padding: '4px 7px', fontSize: '0.67rem', borderRadius: '8px' }}
                    onClick={() => void handleRemove(p)}
                  >
                    Remove
                  </button>
                </>
              )
            )}
          </div>
        )
      )}

      {tab === 'REQUESTS' && (
        !isGoogleSignedIn ? (
          <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
            Tap Play Online first to manage friend requests.
          </div>
        ) : incoming.length === 0 && outgoing.length === 0 ? (
          <div style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
            No pending friend requests right now.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '210px', overflowY: 'auto' }}>
            {incoming.map((p) =>
              renderRow(
                p,
                <>
                  <button
                    type="button"
                    className="btn-emerald"
                    disabled={busyId === p.id}
                    style={{ padding: '4px 8px', fontSize: '0.67rem', borderRadius: '8px' }}
                    onClick={() => void handleRespond(p, 'ACCEPT')}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="btn-cream"
                    disabled={busyId === p.id}
                    style={{ padding: '4px 7px', fontSize: '0.67rem', borderRadius: '8px' }}
                    onClick={() => void handleRespond(p, 'DECLINE')}
                  >
                    Decline
                  </button>
                </>
              )
            )}
            {outgoing.map((p) =>
              renderRow(
                p,
                <button
                  type="button"
                  className="btn-cream"
                  disabled={busyId === p.id}
                  style={{ padding: '4px 8px', fontSize: '0.67rem', borderRadius: '8px' }}
                  onClick={() => void handleRemove(p)}
                >
                  Cancel
                </button>
              )
            )}
          </div>
        )
      )}
    </div>
  );
};
