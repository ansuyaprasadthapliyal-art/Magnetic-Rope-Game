import React, { useEffect, useState } from 'react';
import { CountryFlag } from './CountryFlag';
import { getDefaultApiBase } from '../engine/apiConfig';
import { getCurrentRank, getRankThumbUrl } from '../engine/ranks';

interface LeaderboardEntry {
  rank: number;
  id: string;
  playerUid: string | null;
  username: string;
  country?: string | null;
  avatarUrl: string | null;
  level: number;
  xp: number;
  mmr: number;
  wins: number;
  losses: number;
}

const LB_STORAGE_KEY = 'mrg_lb_cache_v3';
const LB_FRESH_MS = 60_000; // Skip refetch when cached copy is under 60s old.

interface CachedLb {
  top100: LeaderboardEntry[];
  myRank: LeaderboardEntry | null;
  totalPlayers: number;
  savedAt?: number;
}

function readCachedLb(): CachedLb | null {
  try {
    const raw = localStorage.getItem(LB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedLb;
    if (!Array.isArray(parsed.top100)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const LeaderboardPanel: React.FC<{
  currentUserId: string | null;
  sessionToken: string | null;
}> = ({ currentUserId, sessionToken }) => {
  const initial = readCachedLb();
  const [query, setQuery] = useState('');
  const [top100, setTop100] = useState<LeaderboardEntry[]>(initial?.top100 ?? []);
  const [myRank, setMyRank] = useState<LeaderboardEntry | null>(initial?.myRank ?? null);
  const [totalPlayers, setTotalPlayers] = useState(initial?.totalPlayers ?? 0);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    const trimmed = query.trim();
    // Save Worker quota: skip unforced refetch if cached Top 100 is fresh (< 60s).
    if (!trimmed && retryTick === 0 && initial?.savedAt && Date.now() - initial.savedAt < LB_FRESH_MS) {
      return;
    }
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 10_000);
    const timer = window.setTimeout(async () => {
      if (top100.length === 0) setLoading(true);
      setError(null);
      try {
        const url = trimmed.length >= 2
          ? `${getDefaultApiBase()}/v1/leaderboard?q=${encodeURIComponent(trimmed)}`
          : `${getDefaultApiBase()}/v1/leaderboard`;
        const res = await fetch(url, {
          headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP_${res.status}`);
        const data = (await res.json()) as {
          top100?: LeaderboardEntry[];
          myRank?: LeaderboardEntry | null;
          totalPlayers?: number;
        };
        const list = Array.isArray(data.top100) ? data.top100 : [];
        const total = typeof data.totalPlayers === 'number' ? data.totalPlayers : 0;
        setTop100(list);
        setMyRank(data.myRank ?? null);
        setTotalPlayers(total);
        if (!trimmed) {
          try {
            localStorage.setItem(
              LB_STORAGE_KEY,
              JSON.stringify({
                top100: list,
                myRank: data.myRank ?? null,
                totalPlayers: total,
                savedAt: Date.now(),
              })
            );
          } catch {}
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          if (top100.length === 0) setError('Connection timed out. Tap Retry.');
          return;
        }
        if (top100.length === 0) setError('Leaderboard is temporarily unavailable. Tap Retry.');
      } finally {
        window.clearTimeout(timeoutId);
        setLoading(false);
      }
    }, trimmed ? 220 : 0);

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query, sessionToken, retryTick]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          type="search"
          value={query}
          maxLength={24}
          placeholder="Search leaderboard by username or 8-digit UID..."
          onChange={(e) => setQuery(e.target.value)}
          style={{
            flex: 1,
            minWidth: '180px',
            padding: '9px 12px',
            borderRadius: '12px',
            border: '1.5px solid #D9C9A5',
            background: '#FFFDF7',
            fontWeight: 700,
            fontSize: '0.8rem',
            color: 'var(--ink-dark)',
            boxSizing: 'border-box',
          }}
        />
        <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0B7A5C', background: 'rgba(22,199,132,0.14)', padding: '6px 10px', borderRadius: '999px' }}>
          Top 100 of {totalPlayers}
        </span>
      </div>

      {loading && (
        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-muted)', padding: '16px', textAlign: 'center' }}>
          Loading global leaderboard...
        </div>
      )}
      {!loading && error && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', padding: '14px' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#B91C1C', textAlign: 'center' }}>
            {error}
          </div>
          <button
            type="button"
            className="btn-emerald"
            style={{ padding: '6px 14px', fontSize: '0.76rem', borderRadius: '10px' }}
            onClick={() => setRetryTick((t) => t + 1)}
          >
            Retry
          </button>
        </div>
      )}
      {!loading && !error && top100.length === 0 && (
        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink-muted)', padding: '16px', textAlign: 'center' }}>
          No players matched &quot;{query.trim()}&quot;.
        </div>
      )}

      {!loading && !error && top100.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', overflowY: 'auto', flex: '1 1 0', minHeight: 0, paddingRight: '4px', paddingBottom: '12px' }}>
          {top100.map((p) => {
            const isMe = Boolean(currentUserId && p.id === currentUserId);
            const medalBg =
              p.rank === 1
                ? 'linear-gradient(135deg, #FEF08A, #F59E0B)'
                : p.rank === 2
                  ? 'linear-gradient(135deg, #F1F5F9, #94A3B8)'
                  : p.rank === 3
                    ? 'linear-gradient(135deg, #FED7AA, #D97706)'
                    : 'rgba(11, 74, 62, 0.08)';
            return (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  padding: '8px 12px',
                  borderRadius: '14px',
                  background: isMe ? 'rgba(22, 199, 132, 0.14)' : 'rgba(255, 255, 255, 0.85)',
                  border: isMe ? '1.5px solid #16C784' : '1px solid rgba(11, 74, 62, 0.14)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <div
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '10px',
                      background: medalBg,
                      color: p.rank <= 3 ? '#3E2204' : 'var(--ink-dark)',
                      fontWeight: 900,
                      fontSize: '0.78rem',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    #{p.rank}
                  </div>
                  <div
                    style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '50%',
                      overflow: 'hidden',
                      flexShrink: 0,
                      display: 'grid',
                      placeItems: 'center',
                      background: 'linear-gradient(135deg, #0D5C4E, #16C784)',
                      color: '#fff',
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
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '0.84rem', color: 'var(--ink-dark)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.country && <CountryFlag code={p.country} size="sm" />}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.username}{isMe ? ' (You)' : ''}</span>
                      </span>
                      {p.playerUid && (
                        <span style={{ fontSize: '0.64rem', fontWeight: 800, color: '#0B7A5C', background: 'rgba(22,199,132,0.12)', padding: '1px 6px', borderRadius: '6px', flexShrink: 0 }}>
                          #{p.playerUid}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                      <img src={getRankThumbUrl(getCurrentRank(p.level))} alt="" style={{ width: '16px', height: '16px', objectFit: 'contain' }} />
                      <span>{p.wins}W / {p.losses}L &bull; Rating {p.mmr}</span>
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontWeight: 900, fontSize: '0.84rem', color: '#0B7A5C' }}>Lv.{p.level}</div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--ink-muted)' }}>{p.xp.toLocaleString()} XP</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {myRank && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 14px',
            borderRadius: '14px',
            background: 'linear-gradient(120deg, #0E6B4F, #0B3D3A)',
            color: '#fff',
            fontWeight: 800,
            fontSize: '0.82rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span>Your Global Rank: <strong>#{myRank.rank}</strong> &bull;</span>
            {myRank.country && <CountryFlag code={myRank.country} size="xs" />}
            <span>{myRank.username}{myRank.playerUid ? ` (#${myRank.playerUid})` : ''}</span>
          </span>
          <span style={{ color: '#A7F3D0' }}>
            Lv.{myRank.level} &bull; {myRank.xp.toLocaleString()} XP
          </span>
        </div>
      )}
    </div>
  );
};
