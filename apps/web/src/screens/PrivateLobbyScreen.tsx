import React, { useState } from 'react';
import type { RopeSize, SurfaceTheme } from '@mrg/physics';
import type { RoomConfig, RoomSnapshotPayload } from '@mrg/shared';
import { getCurrentRank, getRankThumbUrl } from '../engine/ranks';
import { QuickChatControl } from '../components/QuickChatControl';
import { QuickChatToast } from '../components/QuickChatToast';
import type { QuickEmoteId } from '../components/quickChat';

interface PrivateLobbyScreenProps {
  snapshot: RoomSnapshotPayload;
  myUserId: string;
  myLevel?: number;
  onBack: () => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateConfig: (patch: Partial<RoomConfig>) => void;
  onStartMatch: () => void;
  onSendEmote: (emote: QuickEmoteId) => void;
  incomingEmote?: { playerId: string; emoteId: string; ts: number } | null;
}

/**
 * Mockup 3: Private Custom Lobby with brass-riveted room code plate,
 * 2x2 player grid, Host Rules steppers, and Start Match + Quick Chat.
 */
export const PrivateLobbyScreen: React.FC<PrivateLobbyScreenProps> = ({
  snapshot,
  myUserId,
  myLevel = 1,
  onBack,
  onToggleReady,
  onUpdateConfig,
  onStartMatch,
  onSendEmote,
  incomingEmote = null,
}) => {
  const [copied, setCopied] = useState(false);
  const myPlayer = snapshot.players.find((p) => p.id === myUserId);
  const isHost = Boolean(myPlayer?.isHost);
  const code = snapshot.roomCode ?? '------';
  const inviteUrl = `${window.location.origin}/join/${code}`;
  const emoteSender = incomingEmote
    ? snapshot.players.find((p) => p.id === incomingEmote.playerId)
    : null;

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard errors in restricted frames
    }
  };

  const emptySlots = Math.max(0, Math.max(4, snapshot.config.playerCap) - snapshot.players.length);

  return (
    <div className="mrg-container">
      {/* Top Parchment Header Bar (Mockup 3) */}
      <div
        className="parchment-card"
        style={{
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderRadius: '14px',
        }}
      >
        <button
          type="button"
          onClick={onBack}
          style={{
            background: 'transparent',
            fontWeight: 700,
            fontSize: '0.85rem',
            color: 'var(--ink-dark)',
          }}
        >
          &lsaquo; Back
        </button>
        <h1
          style={{
            fontFamily: "'Cinzel', Georgia, serif",
            fontSize: '1rem',
            fontWeight: 800,
            letterSpacing: '0.04em',
          }}
        >
          PRIVATE CUSTOM LOBBY
        </h1>
        <button
          type="button"
          onClick={() => handleCopy(inviteUrl)}
          style={{
            background: 'transparent',
            fontWeight: 700,
            fontSize: '0.78rem',
            color: 'var(--ink-muted)',
          }}
        >
          {copied ? 'COPIED!' : 'SHARE ↗'}
        </button>
      </div>

      {/* Brass-Riveted Room Code Plate */}
      <div className="brass-plate" style={{ padding: '14px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
              ROOM CODE:
            </div>
            <div style={{ fontSize: '1.65rem', fontWeight: 800, letterSpacing: '0.08em' }}>
              {code}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-end' }}>
            <button
              type="button"
              onClick={() => handleCopy(code)}
              style={{
                background: 'transparent',
                fontSize: '0.74rem',
                fontWeight: 800,
                color: 'var(--ink-dark)',
              }}
            >
              📋 {copied ? 'COPIED' : 'COPY'}
            </button>
            <button
              type="button"
              className="btn-cream"
              style={{ padding: '5px 10px', fontSize: '0.72rem' }}
              onClick={() => handleCopy(inviteUrl)}
            >
              🔗 INVITE LINK
            </button>
          </div>
        </div>
        <div
          style={{
            fontSize: '0.74rem',
            color: 'var(--ink-muted)',
            textAlign: 'center',
            marginTop: '6px',
          }}
        >
          Share code with friends to join from home
        </div>
      </div>

      {/* Responsive 2x2 Player Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '10px',
        }}
      >
        {snapshot.players.map((p) => (
          <div
            key={p.id}
            className="parchment-card"
            style={{
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '6px',
              textAlign: 'center',
            }}
          >
            <span style={{ position: 'absolute', top: '8px', right: '10px', fontSize: '0.9rem' }}>
              {p.isHost ? '👑' : '⭐'}
            </span>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '999px',
                background: p.color,
                border: '2px solid #c69a53',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                color: '#1b1410',
                overflow: 'hidden',
              }}
            >
              {p.avatarUrl ? (
                <img
                  src={p.avatarUrl}
                  alt={p.name}
                  referrerPolicy="no-referrer"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                p.name.slice(0, 1).toUpperCase()
              )}
            </div>
            <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>
              {p.name} {p.isHost ? '(Host)' : ''}
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.68rem', fontWeight: 700, color: '#0B4A3E' }}>
              {(() => {
                const slotLevel = p.level ?? (p.id === myUserId ? myLevel : 1);
                const rank = getCurrentRank(slotLevel);
                return (
                  <>
                    <img
                      src={getRankThumbUrl(rank)}
                      alt=""
                      style={{ width: '24px', height: '24px', objectFit: 'contain', filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.3))' }}
                    />
                    <span>Lv.{slotLevel} {rank.name}</span>
                  </>
                );
              })()}
            </div>
            <span
              style={{
                background: p.ready ? '#2f8a57' : '#d2862a',
                color: '#fff',
                fontSize: '0.66rem',
                fontWeight: 800,
                padding: '2px 10px',
                borderRadius: '999px',
              }}
            >
              {p.ready ? 'READY' : 'WAITING...'}
            </span>
          </div>
        ))}

        {Array.from({ length: emptySlots }, (_, i) => (
          <button
            key={`empty-${i}`}
            type="button"
            onClick={() => handleCopy(inviteUrl)}
            style={{
              background: 'rgba(38, 24, 14, 0.55)',
              border: '1.5px dashed rgba(216, 174, 114, 0.45)',
              borderRadius: '16px',
              padding: '16px 12px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              color: '#e8d8c2',
            }}
          >
            <span
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '999px',
                border: '1.5px solid rgba(232, 216, 194, 0.6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.1rem',
              }}
            >
              +
            </span>
            <span style={{ fontSize: '0.76rem', fontWeight: 800 }}>INVITE FRIEND</span>
            <span style={{ fontSize: '0.66rem', opacity: 0.72 }}>(WAITING...)</span>
          </button>
        ))}
      </div>

      {/* Host Rules Card */}
      <div className="parchment-card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '6px' }}>Rope Size</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <select
              disabled={!isHost}
              value={snapshot.config.ropeSize}
              onChange={(e) => onUpdateConfig({ ropeSize: e.target.value as RopeSize })}
              style={{
                flex: 1,
                padding: '8px 10px',
                borderRadius: '10px',
                border: '1px solid var(--cream-border)',
                background: '#fffaf2',
                color: 'var(--ink-dark)',
                fontWeight: 700,
                fontSize: '0.82rem',
              }}
            >
              <option value="SMALL">Small Arena (Blitz)</option>
              <option value="MEDIUM">Medium Arena (Standard)</option>
              <option value="LARGE">Large Arena (Extended)</option>
              <option value="FIGURE8">Figure-8 Arena</option>
            </select>
            <div
              style={{
                width: '88px',
                height: '12px',
                borderRadius: '999px',
                background:
                  'repeating-linear-gradient(45deg, #f46f27 0px, #f46f27 5px, #b93b0a 5px, #b93b0a 10px)',
                border: '1px solid #6e2105',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '0.84rem', fontWeight: 800 }}>Magnets Per Player</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>Classic Hematite Shapes</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              disabled={!isHost}
              className="btn-cream"
              onClick={() =>
                onUpdateConfig({ magnetsPerPlayer: Math.max(4, snapshot.config.magnetsPerPlayer - 2) })
              }
            >
              −
            </button>
            <div style={{ textAlign: 'center', minWidth: '52px', fontSize: '0.8rem', fontWeight: 800 }}>
              {snapshot.config.magnetsPerPlayer}
              <div style={{ fontSize: '0.66rem', color: 'var(--ink-muted)' }}>Magnets</div>
            </div>
            <button
              type="button"
              disabled={!isHost}
              className="btn-cream"
              onClick={() =>
                onUpdateConfig({ magnetsPerPlayer: Math.min(20, snapshot.config.magnetsPerPlayer + 2) })
              }
            >
              +
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 800 }}>Turn Timer</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              disabled={!isHost}
              className="btn-cream"
              onClick={() =>
                onUpdateConfig({ turnTimerSec: Math.max(10, snapshot.config.turnTimerSec - 5) })
              }
            >
              −
            </button>
            <div style={{ textAlign: 'center', minWidth: '52px', fontSize: '0.8rem', fontWeight: 800 }}>
              {snapshot.config.turnTimerSec}
              <div style={{ fontSize: '0.66rem', color: 'var(--ink-muted)' }}>Seconds</div>
            </div>
            <button
              type="button"
              disabled={!isHost}
              className="btn-cream"
              onClick={() =>
                onUpdateConfig({ turnTimerSec: Math.min(60, snapshot.config.turnTimerSec + 5) })
              }
            >
              +
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '0.84rem', fontWeight: 800 }}>Arena Board</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              {snapshot.config.surface === 'WOOD'
                ? 'Warm Oak Table'
                : snapshot.config.surface === 'FELT'
                ? 'Tournament Felt'
                : 'Frosted Slate'}
            </div>
          </div>
          <select
            disabled={!isHost}
            value={snapshot.config.surface}
            onChange={(e) => onUpdateConfig({ surface: e.target.value as SurfaceTheme })}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid var(--cream-border)',
              background: '#fffaf2',
              color: 'var(--ink-dark)',
              fontWeight: 700,
              fontSize: '0.78rem',
            }}
          >
            <option value="WOOD">Warm Oak</option>
            <option value="FELT">Felt</option>
            <option value="ICE">Ice</option>
          </select>
        </div>
      </div>

      {incomingEmote && (
        <QuickChatToast senderName={emoteSender?.name ?? 'Opponent'} emoteId={incomingEmote.emoteId} />
      )}

      {/* Bottom Action Row */}
      <div style={{ display: 'flex', gap: '10px', alignItems: 'stretch' }}>
        {isHost ? (
          (() => {
            const notEnoughPlayers = snapshot.players.length < 2;
            return (
              <button
                type="button"
                className="btn-copper"
                style={{
                  flex: 1,
                  fontSize: '0.96rem',
                  letterSpacing: '0.04em',
                  opacity: notEnoughPlayers ? 0.65 : 1,
                }}
                disabled={notEnoughPlayers}
                onClick={onStartMatch}
              >
                {notEnoughPlayers ? 'WAITING FOR FRIEND TO JOIN...' : 'START MATCH'}
              </button>
            );
          })()
        ) : (
          <button
            type="button"
            className="btn-gold"
            style={{ flex: 1, fontSize: '0.95rem' }}
            onClick={() => onToggleReady(!myPlayer?.ready)}
          >
            {myPlayer?.ready ? 'READY ✓ (TAP TO UNREADY)' : 'MARK READY'}
          </button>
        )}
        <QuickChatControl onSend={onSendEmote} />
      </div>
    </div>
  );
};
