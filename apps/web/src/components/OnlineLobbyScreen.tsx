import React, { useState } from 'react';
import type { RopeSize } from '@mrg/physics';
import type { RemoteMatchClient } from '../engine/RemoteMatchClient';

interface OnlineLobbyScreenProps {
  client: RemoteMatchClient;
  onConnectedToRoom: (wsUrl: string, roomToken: string, roomCode?: string) => void;
  onBack: () => void;
}

export const OnlineLobbyScreen: React.FC<OnlineLobbyScreenProps> = ({
  client,
  onConnectedToRoom,
  onBack,
}) => {
  const [username, setUsername] = useState('Player');
  const [joinCode, setJoinCode] = useState('');
  const [ropeSize, setRopeSize] = useState<RopeSize>('MEDIUM');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleQuickMatch = async () => {
    if (!client.isGoogleAuthenticated) {
      setStatus('Continue with Google to access Online Matchmaking.');
      return;
    }
    setBusy(true);
    setStatus('Searching for opponent...');
    try {
      const res = await client.enqueueMatchmaking(ropeSize);
      if (res.status === 'MATCHED') {
        onConnectedToRoom(res.wsUrl, res.roomToken);
        return;
      }
      const poll = window.setInterval(async () => {
        const st = await client.pollMatchmaking();
        if (st.status === 'MATCHED') {
          window.clearInterval(poll);
          onConnectedToRoom(st.wsUrl, st.roomToken);
        }
      }, 1500);
    } catch (err: any) {
      setStatus(err?.message ?? 'Failed to connect');
      setBusy(false);
    }
  };

  const handleCreatePrivate = async () => {
    if (!client.isGoogleAuthenticated) {
      setStatus('Continue with Google to create a Private Room.');
      return;
    }
    setBusy(true);
    setStatus('Creating private room...');
    try {
      const room = await client.createCustomRoom({ ropeSize, magnetsPerPlayer: 10, turnTimerSec: 25 });
      onConnectedToRoom(room.wsUrl, room.roomToken, room.roomCode);
    } catch (err: any) {
      setStatus(err?.message ?? 'Failed to create room');
      setBusy(false);
    }
  };

  const handleJoinCode = async () => {
    if (joinCode.trim().length < 4) return;
    if (!client.isGoogleAuthenticated) {
      setStatus('Continue with Google to join a Private Room.');
      return;
    }
    setBusy(true);
    setStatus('Joining room...');
    try {
      const room = await client.joinRoomByCode(joinCode);
      onConnectedToRoom(room.wsUrl, room.roomToken, room.roomCode);
    } catch (err: any) {
      setStatus(err?.message ?? 'Room not found');
      setBusy(false);
    }
  };

  return (
    <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '460px',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div>
          <nav aria-label="Breadcrumb" style={{ fontSize: '0.75rem', color: 'var(--ui-muted-sand)', marginBottom: '6px' }}>
            <span>Home</span> &rsaquo; <span>Magnetic Rope Game</span> &rsaquo; <span style={{ color: 'var(--ui-brass)' }}>Online</span>
          </nav>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h1 style={{ fontSize: '1.35rem', fontWeight: 800 }}>Online Multiplayer</h1>
            <button className="btn-secondary" onClick={onBack}>
              Back
            </button>
          </div>
        </div>

        <div>
          <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Display Name</label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            maxLength={16}
            style={{
              width: '100%',
              marginTop: '6px',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
              padding: '10px 12px',
              borderRadius: '10px',
            }}
          />
        </div>

        <div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px' }}>
            Rope Size
          </div>
          <div className="pill-group">
            {(['SMALL', 'MEDIUM', 'LARGE', 'XLARGE'] as RopeSize[]).map((sz) => (
              <button
                key={sz}
                className={`pill ${ropeSize === sz ? 'active' : ''}`}
                onClick={() => setRopeSize(sz)}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        <button className="btn-primary" disabled={busy} onClick={handleQuickMatch}>
          Find Quick Match
        </button>

        <div style={{ height: '1px', background: 'var(--border-subtle)' }} />

        <button className="btn-secondary" disabled={busy} onClick={handleCreatePrivate}>
          Create Private Room (6-Char Code)
        </button>

        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            placeholder="Enter 6-char code"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            maxLength={6}
            style={{
              flex: 1,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
              padding: '10px 12px',
              borderRadius: '10px',
              letterSpacing: '0.15em',
              fontWeight: 700,
            }}
          />
          <button className="btn-secondary" disabled={busy} onClick={handleJoinCode}>
            Join
          </button>
        </div>

        {status && (
          <div style={{ fontSize: '0.85rem', color: '#38bdf8', textAlign: 'center' }}>{status}</div>
        )}
      </div>
    </div>
  );
};
