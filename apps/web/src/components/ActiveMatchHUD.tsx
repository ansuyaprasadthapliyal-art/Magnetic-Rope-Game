import React, { useEffect, useState } from 'react';
import type { PlayerSlot } from '@mrg/shared';
import { QuickChatControl } from './QuickChatControl';
import { QuickChatToast } from './QuickChatToast';
import type { QuickEmoteId } from './quickChat';

interface ActiveMatchHUDProps {
  players: PlayerSlot[];
  activePlayerIndex: number;
  totalMagnets: number;
  turnLabel: string;
  timerSec?: number | null;
  /** When set, the HUD counts down itself so the whole app does not re-render each second. */
  timerDeadlineMs?: number | null;
  getServerNowMs?: () => number;
  turnPaused?: boolean;
  isMyTurn?: boolean;
  rejoinCountdownSec?: number | null;
  statusBanner: string | null;
  footerLabel: string;
  latencyMs?: number | null;
  canSlowMo: boolean;
  onSlowMo: () => void;
  onPause: () => void;
  onChatOrMute: () => void;
  muted: boolean;
  onSendQuickChat?: (emoteId: QuickEmoteId) => void;
  quickChatSenderName?: string | null;
  quickChatEmoteId?: string | null;
}

/**
 * Mockup 2 Active Match HUD:
 * Top-left circular Pause button, center bronze VS pill with gold Turn badge,
 * top-right Chat/Audio button, and subtle bottom rule footer (0 bottom nav!).
 */
export const ActiveMatchHUD: React.FC<ActiveMatchHUDProps> = ({
  players,
  activePlayerIndex,
  totalMagnets,
  turnLabel,
  timerSec,
  timerDeadlineMs,
  getServerNowMs,
  turnPaused = false,
  isMyTurn = true,
  rejoinCountdownSec = null,
  statusBanner,
  footerLabel,
  latencyMs,
  canSlowMo,
  onSlowMo,
  onPause,
  onChatOrMute,
  muted,
  onSendQuickChat,
  quickChatSenderName,
  quickChatEmoteId,
}) => {
  const p1 = players[0];
  const p2 = players[1];

  // Countdown lives here (not in App) so a ticking clock re-renders this small
  // component instead of the whole match tree.
  const [deadlineSec, setDeadlineSec] = useState<number | null>(null);
  useEffect(() => {
    if (timerDeadlineMs === null || timerDeadlineMs === undefined || !getServerNowMs) {
      setDeadlineSec(null);
      return;
    }
    const tick = () =>
      setDeadlineSec(Math.max(0, Math.ceil((timerDeadlineMs - getServerNowMs()) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [timerDeadlineMs, getServerNowMs]);
  const effectiveTimerSec =
    timerDeadlineMs !== null && timerDeadlineMs !== undefined ? deadlineSec : timerSec;

  return (
    <>
      {/* Top Floating HUD */}
      <div
        style={{
          position: 'absolute',
          top: 'max(10px, env(safe-area-inset-top, 10px))',
          left: '12px',
          right: '12px',
          zIndex: 20,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '8px',
          pointerEvents: 'none',
        }}
      >
        {/* Top-Left Pause Button */}
        <button
          type="button"
          className="bronze-pill"
          onClick={onPause}
          aria-label="Pause Menu"
          style={{
            width: '40px',
            height: '40px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: '0.9rem',
            pointerEvents: 'auto',
            flexShrink: 0,
          }}
        >
          ❚❚
        </button>

        {/* Center Bronze Match Card */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            pointerEvents: 'auto',
            maxWidth: '420px',
            flex: 1,
          }}
        >
          {/* Gold Top Tab */}
          <div
            style={{
              background: 'linear-gradient(180deg, #f3d098 0%, #c68e4a 100%)',
              color: '#2b1808',
              fontWeight: 800,
              fontSize: '0.72rem',
              letterSpacing: '0.06em',
              padding: '3px 14px',
              borderRadius: '10px 10px 0 0',
              border: '1px solid #96612b',
              borderBottom: 'none',
              boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
            }}
          >
            {turnLabel}{' '}
            {turnPaused
              ? '⏸ PAUSED'
              : effectiveTimerSec !== null && effectiveTimerSec !== undefined
                ? `⏱ ${effectiveTimerSec}`
                : ''}
          </div>

          {/* Bronze Player VS Bar */}
          <div
            className="bronze-pill"
            style={{
              borderRadius: '14px',
              padding: '7px 14px',
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            {players.length <= 2 && p1 && p2 ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <div style={{ textAlign: 'right', lineHeight: 1.15 }}>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: activePlayerIndex === 0 ? '#fff5e4' : '#c8b6a2',
                      }}
                    >
                      {p1.name}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#e2bd89', fontWeight: 700 }}>
                      🧲 {p1.remainingMagnets} / {totalMagnets}
                    </div>
                  </div>
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '999px',
                      background: p1.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#1b1410',
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      overflow: 'hidden',
                      border: activePlayerIndex === 0 ? '2px solid #fff' : 'none',
                    }}
                  >
                    {p1.avatarUrl ? (
                      <img
                        src={p1.avatarUrl}
                        alt={p1.name}
                        referrerPolicy="no-referrer"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      p1.name.slice(0, 1).toUpperCase()
                    )}
                  </div>
                </div>

                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#d7b589' }}>VS</span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '999px',
                      background: p2.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#1b1410',
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      overflow: 'hidden',
                      border: activePlayerIndex === 1 ? '2px solid #fff' : 'none',
                    }}
                  >
                    {p2.avatarUrl ? (
                      <img
                        src={p2.avatarUrl}
                        alt={p2.name}
                        referrerPolicy="no-referrer"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      p2.name.slice(0, 1).toUpperCase()
                    )}
                  </div>
                  <div style={{ textAlign: 'left', lineHeight: 1.15 }}>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: activePlayerIndex === 1 ? '#fff5e4' : '#c8b6a2',
                      }}
                    >
                      {p2.name}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#e2bd89', fontWeight: 700 }}>
                      🧲 {p2.remainingMagnets} / {totalMagnets}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
                {players.map((p, idx) => (
                  <span
                    key={p.id}
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '8px',
                      background: idx === activePlayerIndex ? 'rgba(236, 194, 131, 0.25)' : 'transparent',
                      border: `1px solid ${idx === activePlayerIndex ? p.color : 'transparent'}`,
                    }}
                  >
                    {p.name}: {p.remainingMagnets}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Live Status / Snap Alert + Slow-Mo Replay Pill */}
          {(statusBanner || canSlowMo || rejoinCountdownSec !== null) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
              {statusBanner && (
                <div
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                  className="bronze-pill"
                  style={{
                    padding: '4px 12px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    color: statusBanner.startsWith('Rejected')
                      ? '#ffd6cf'
                      : statusBanner.startsWith('SNAP') ||
                          statusBanner.startsWith('Turn paused') ||
                          statusBanner.startsWith('Waiting for')
                        ? '#facc15'
                        : '#f7efe2',
                    background: statusBanner.startsWith('Rejected')
                      ? 'rgba(126, 31, 18, 0.92)'
                      : undefined,
                  }}
                >
                  {statusBanner}
                </div>
              )}
              {rejoinCountdownSec !== null && (
                <div
                  className="bronze-pill"
                  style={{
                    padding: '4px 12px',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    color: rejoinCountdownSec <= 15 ? '#ffd6cf' : '#facc15',
                    background: rejoinCountdownSec <= 15 ? 'rgba(126, 31, 18, 0.92)' : undefined,
                  }}
                >
                  ⏳ REJOIN {Math.floor(rejoinCountdownSec / 60)}:
                  {String(rejoinCountdownSec % 60).padStart(2, '0')}
                </div>
              )}
              {canSlowMo && (
                <button
                  type="button"
                  className="btn-gold"
                  style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                  onClick={onSlowMo}
                >
                  0.35x Replay
                </button>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Quick Chat + Mute */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', pointerEvents: 'auto', flexShrink: 0 }}>
          {onSendQuickChat && <QuickChatControl onSend={onSendQuickChat} compact />}
          <button
            type="button"
            className="bronze-pill"
            onClick={onChatOrMute}
            aria-label="Toggle Sound"
            style={{
              width: '40px',
              height: '40px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1rem',
              flexShrink: 0,
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      {onSendQuickChat && quickChatSenderName && quickChatEmoteId && (
        <div style={{ position: 'absolute', top: 'max(78px, calc(env(safe-area-inset-top, 10px) + 68px))', right: '12px', zIndex: 25, pointerEvents: 'none' }}>
          <QuickChatToast senderName={quickChatSenderName} emoteId={quickChatEmoteId} compact />
        </div>
      )}

      {typeof effectiveTimerSec === 'number' && effectiveTimerSec > 0 && effectiveTimerSec <= 5 && !turnPaused && isMyTurn && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'absolute',
            top:
              onSendQuickChat && quickChatSenderName && quickChatEmoteId
                ? 'max(132px, calc(env(safe-area-inset-top, 10px) + 122px))'
                : 'max(78px, calc(env(safe-area-inset-top, 10px) + 68px))',
            right: '12px',
            zIndex: 24,
            maxWidth: '215px',
            padding: '8px 12px',
            borderRadius: '12px',
            background: 'rgba(122, 24, 24, 0.92)',
            border: '1px solid rgba(255, 196, 132, 0.55)',
            boxShadow: '0 8px 20px rgba(0, 0, 0, 0.35)',
            color: '#fff6e8',
            fontSize: '0.74rem',
            fontWeight: 700,
            lineHeight: 1.35,
            pointerEvents: 'none',
          }}
        >
          Place a magnet now! Otherwise 1 magnet will auto-drop in {effectiveTimerSec}s.
        </div>
      )}

      {latencyMs !== undefined && (
        <div
          style={{
            position: 'absolute',
            right: '12px',
            bottom: 'max(10px, env(safe-area-inset-bottom, 10px))',
            zIndex: 16,
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            padding: '3px 8px',
            borderRadius: '999px',
            background: 'rgba(18, 28, 16, 0.58)',
            border: '1px solid rgba(247, 239, 226, 0.18)',
            color: '#f7efe2',
            fontSize: '0.68rem',
            fontWeight: 700,
            letterSpacing: '0.02em',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              width: '6px',
              height: '6px',
              borderRadius: '50%',
              background: latencyMs === null ? '#d4a64e' : '#4ade80',
              boxShadow: '0 0 6px rgba(74, 222, 128, 0.65)',
            }}
          />
          {latencyMs === null ? 'LIVE' : `${latencyMs} ms`}
        </div>
      )}

      {/* Subtle Bottom Match Rule Footer (Mockup 2) */}
      <div
        style={{
          position: 'absolute',
          bottom: 'max(10px, env(safe-area-inset-bottom, 10px))',
          left: 0,
          right: 0,
          textAlign: 'center',
          fontSize: '0.74rem',
          fontWeight: 600,
          color: 'rgba(247, 239, 226, 0.72)',
          textShadow: '0 1px 3px rgba(0,0,0,0.6)',
          pointerEvents: 'none',
          zIndex: 15,
        }}
      >
        {footerLabel}
      </div>
    </>
  );
};
