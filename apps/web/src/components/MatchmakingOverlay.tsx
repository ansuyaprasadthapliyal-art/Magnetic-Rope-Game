import React, { useEffect, useState } from 'react';
import type { RopeSize } from '@mrg/physics';

interface MatchmakingOverlayProps {
  playerName: string;
  avatarUrl?: string | null;
  ropeSize: RopeSize;
  onCancel: () => void;
}

/**
 * Displays two side-by-side profile icons while waiting in the online queue:
 * Left = Signed-in player's Google avatar & name
 * Right = Pulsing opponent waiting slot until a challenger joins
 */
export const MatchmakingOverlay: React.FC<MatchmakingOverlayProps> = ({
  playerName,
  avatarUrl,
  ropeSize,
  onCancel,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 65,
        background: 'rgba(18, 10, 5, 0.8)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '18px',
      }}
    >
      <div
        className="parchment-card"
        style={{
          width: '100%',
          maxWidth: '420px',
          padding: '26px 20px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
        }}
      >
        <div>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#b54210', letterSpacing: '0.08em' }}>
            ONLINE MATCHMAKING · {ropeSize} ARENA
          </div>
          <h2 style={{ fontFamily: "'Cinzel', Georgia, serif", fontSize: '1.35rem', marginTop: '4px' }}>
            FINDING CHALLENGER
          </h2>
        </div>

        {/* Two Side-by-Side Profile Icons */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-around',
            gap: '12px',
            padding: '10px 4px',
          }}
        >
          {/* Left: Your Profile */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', flex: 1 }}>
            <div
              style={{
                width: '68px',
                height: '68px',
                borderRadius: '999px',
                border: '3px solid #2f8a57',
                background: 'linear-gradient(135deg, #ecc283, #a5672c)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '1.5rem',
                color: '#2b1a0c',
                overflow: 'hidden',
                boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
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
            <div style={{ fontWeight: 800, fontSize: '0.88rem' }}>{playerName}</div>
            <span
              style={{
                background: '#2f8a57',
                color: '#fff',
                fontSize: '0.66rem',
                fontWeight: 800,
                padding: '2px 10px',
                borderRadius: '999px',
              }}
            >
              READY
            </span>
          </div>

          <div
            style={{
              fontFamily: "'Cinzel', Georgia, serif",
              fontWeight: 800,
              fontSize: '1.1rem',
              color: '#9d6832',
            }}
          >
            VS
          </div>

          {/* Right: Waiting Opponent Icon */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', flex: 1 }}>
            <div
              style={{
                width: '68px',
                height: '68px',
                borderRadius: '999px',
                border: '2.5px dashed #c69a53',
                background: 'rgba(198, 154, 83, 0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '1.5rem',
                color: '#9d6832',
              }}
            >
              ?
            </div>
            <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Waiting...
            </div>
            <span
              style={{
                background: '#d4a36a',
                color: '#2b1d12',
                fontSize: '0.66rem',
                fontWeight: 800,
                padding: '2px 10px',
                borderRadius: '999px',
              }}
            >
              {elapsedSec}s
            </span>
          </div>
        </div>

        <p style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
          Waiting for another player to join the {ropeSize.toLowerCase()} arena...
        </p>

        <button type="button" className="btn-cream" onClick={onCancel}>
          CANCEL SEARCH
        </button>
      </div>
    </div>
  );
};
