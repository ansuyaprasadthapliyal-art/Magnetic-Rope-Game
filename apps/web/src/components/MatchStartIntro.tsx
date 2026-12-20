import React from 'react';
import { START_COUNTDOWN_MS, type RoomSnapshotPayload } from '@mrg/shared';
import { QuickChatControl } from './QuickChatControl';
import { QuickChatToast } from './QuickChatToast';
import type { QuickEmoteId } from './quickChat';

interface MatchStartIntroProps {
  snapshot: RoomSnapshotPayload;
  myUserId: string;
  serverNowMs: number;
  readyPending: boolean;
  onReady: () => void;
  onCancel: () => void;
  onSendQuickChat?: (emoteId: QuickEmoteId) => void;
  quickChatSenderName?: string | null;
  quickChatEmoteId?: string | null;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export const MatchStartIntro: React.FC<MatchStartIntroProps> = ({
  snapshot,
  myUserId,
  serverNowMs,
  readyPending,
  onReady,
  onCancel,
  onSendQuickChat,
  quickChatSenderName,
  quickChatEmoteId,
}) => {
  const me = snapshot.players.find((p) => p.id === myUserId) ?? snapshot.players[0];
  const opponent = snapshot.players.find((p) => p.id !== me?.id) ?? snapshot.players[1];
  const deadline = snapshot.startDeadlineMs ?? serverNowMs + 10_000;
  const msLeft = Math.max(0, deadline - serverNowMs);
  const secondsLeft = Math.max(0, Math.ceil(msLeft / 1000));
  const progress = Math.min(
    100,
    Math.max(0, ((START_COUNTDOWN_MS - msLeft) / START_COUNTDOWN_MS) * 100)
  );
  const myReady = Boolean(me && snapshot.startReady?.[me.id]);
  const opponentReady = Boolean(opponent && snapshot.startReady?.[opponent.id]);

  const renderPlayer = (player: typeof me, isMe: boolean) => {
    if (!player) return null;
    const ready = Boolean(snapshot.startReady?.[player.id]);
    return (
      <div className={`start-player ${ready ? 'is-ready' : ''} ${player.connected ? '' : 'is-offline'}`}>
        <div
          className="start-avatar"
          style={{ borderColor: player.color, boxShadow: `0 0 0 4px ${player.color}22` }}
        >
          {player.avatarUrl ? (
            <img src={player.avatarUrl} alt={player.name} referrerPolicy="no-referrer" />
          ) : (
            <span style={{ color: player.color }}>{initials(player.name)}</span>
          )}
          <span className="start-avatar-dot" />
        </div>
        <div className="start-player-name">{player.name}</div>
        <div className="start-player-tag">
          {isMe ? 'YOU' : player.isHost ? 'HOST' : 'CHALLENGER'}
        </div>
        <div className={`start-ready-chip ${ready ? 'is-ready' : ''}`}>
          {ready ? 'READY ✓' : player.connected ? 'TAP READY' : 'RECONNECTING'}
        </div>
      </div>
    );
  };

  return (
    <div className="mrg-match-shell mrg-start-shell">
      <div className="start-aura start-aura--left" aria-hidden="true" />
      <div className="start-aura start-aura--right" aria-hidden="true" />

      <div className="start-header">
        <span className="start-eyebrow">MATCH FOUND</span>
        <span className="start-room-code">{snapshot.roomCode ? `ROOM ${snapshot.roomCode}` : 'ARENA READY'}</span>
      </div>

      <div className="start-vs-row">
        {renderPlayer(me, true)}
        <div className="start-versus">
          <span className="start-vs-word">VS</span>
          <div className="start-countdown" aria-live="polite">
            {secondsLeft}
          </div>
          <span className="start-countdown-label">SECONDS</span>
        </div>
        {renderPlayer(opponent, false)}
      </div>

      <div className="start-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>

      <p className="start-message">
        {myReady && opponentReady
          ? 'Both players are ready — entering the arena...'
          : myReady
            ? 'Waiting for your opponent to tap READY.'
            : opponentReady
              ? 'Your opponent is ready. Your turn to confirm.'
              : 'Tap READY to lock in. At 1 second left both players are readied automatically.'}
      </p>

      <button
        type="button"
        className={`btn-copper start-ready-button ${myReady ? 'is-ready' : ''}`}
        disabled={myReady || readyPending}
        onClick={onReady}
      >
        {myReady ? 'READY ✓' : readyPending ? 'CONFIRMING...' : 'READY'}
      </button>

      {onSendQuickChat && (
        <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'center', pointerEvents: 'auto' }}>
          <QuickChatControl onSend={onSendQuickChat} />
        </div>
      )}

      <button type="button" className="start-cancel" onClick={onCancel}>
        LEAVE MATCH
      </button>

      {onSendQuickChat && quickChatSenderName && quickChatEmoteId && (
        <div style={{ position: 'absolute', top: 'max(14px, env(safe-area-inset-top, 14px))', right: '14px', zIndex: 30, pointerEvents: 'none' }}>
          <QuickChatToast senderName={quickChatSenderName} emoteId={quickChatEmoteId} compact />
        </div>
      )}
    </div>
  );
};
