import React from 'react';
import type { MatchOverPayload, PlayerSlot } from '@mrg/shared';
import { getCurrentRank, getRankThumbUrl } from '../engine/ranks';
import { QuickChatControl } from './QuickChatControl';
import { QuickChatToast } from './QuickChatToast';
import type { QuickEmoteId } from './quickChat';

interface MatchResultScreenProps {
  result: MatchOverPayload | null;
  players: PlayerSlot[];
  myUserId: string | null;
  playerLevel?: number;
  pending: boolean;
  pendingMessage?: string;
  pendingActionLabel?: string;
  exitLabel?: string;
  rematchDisabled?: boolean;
  rematchNote?: string | null;
  onRematch: () => void;
  onExit: () => void;
  onSendQuickChat?: (emoteId: QuickEmoteId) => void;
  quickChatSenderName?: string | null;
  quickChatEmoteId?: string | null;
}

export const MatchResultScreen: React.FC<MatchResultScreenProps> = ({
  result,
  players,
  myUserId,
  playerLevel = 1,
  pending,
  pendingMessage,
  pendingActionLabel,
  exitLabel,
  rematchDisabled,
  rematchNote,
  onRematch,
  onExit,
  onSendQuickChat,
  quickChatSenderName,
  quickChatEmoteId,
}) => {
  const winner = result ? players.find((p) => p.id === result.winnerId) : null;
  const loser = result ? players.find((p) => p.id !== result.winnerId) : null;
  const didWin = Boolean(result && result.winnerId === myUserId);
  const wasForfeit = result?.reason === 'OPPONENT_FORFEIT';

  const face = pending ? '⏳' : didWin ? '🏆' : wasForfeit ? '🚪' : '🧲';
  const title = pending
    ? pendingActionLabel
      ? 'FORFEIT NOT CONFIRMED'
      : 'FINALISING MATCH'
    : didWin
      ? 'VICTORY'
      : `${winner?.name ?? 'Opponent'} Wins`;
  const message = pending
    ? pendingMessage ?? 'Confirming the final result with the arena...'
    : wasForfeit
      ? didWin
        ? `${loser?.name ?? 'Opponent'} left the match. You win by forfeit.`
        : 'You left this match. It is finished and cannot be rejoined.'
      : 'Every magnet is placed — a clean finish.';

  return (
    <div className="mrg-match-shell mrg-result-shell">
      <div className="result-aura result-aura--one" aria-hidden="true" />
      <div className="result-aura result-aura--two" aria-hidden="true" />

      <div className="result-card parchment-card">
        <div className="result-crest" aria-hidden="true">
          <div className="result-crest-ring" />
          <span>{face}</span>
        </div>

        <div className="result-eyebrow">{pendingActionLabel ? 'CONNECTION ISSUE' : 'MATCH COMPLETE'}</div>
        <h1 className="result-title">{title}</h1>
        <p className="result-message">{message}</p>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 12px',
            borderRadius: '999px',
            background: 'rgba(11, 74, 62, 0.1)',
            border: '1px solid rgba(11, 74, 62, 0.25)',
            fontSize: '0.74rem',
            fontWeight: 800,
            color: '#0B4A3E',
          }}
        >
          <img
            src={getRankThumbUrl(getCurrentRank(playerLevel))}
            alt=""
            style={{ width: '26px', height: '26px', objectFit: 'contain', filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.3))' }}
          />
          <span>
            Lv.{playerLevel} {getCurrentRank(playerLevel).name}
          </span>
        </div>

        <div className="result-chips">
          <span className="result-chip">
            <span className="result-chip-label">RESULT</span>
            <strong>{pending ? '—' : didWin ? 'WIN' : 'LOSS'}</strong>
          </span>
          <span className="result-chip">
            <span className="result-chip-label">REASON</span>
            <strong>
              {pending
                ? 'SYNCING'
                : wasForfeit
                  ? 'FORFEIT'
                  : 'EMPTY HAND'}
            </strong>
          </span>
        </div>

        {pending && pendingActionLabel && (
          <button type="button" className="btn-copper result-primary" onClick={onRematch}>
            {pendingActionLabel}
          </button>
        )}
        {!pending && didWin && (
          <button
            type="button"
            className="btn-copper result-primary"
            disabled={rematchDisabled}
            onClick={onRematch}
          >
            {rematchDisabled ? 'REMATCH UNAVAILABLE' : 'INSTANT REMATCH'}
          </button>
        )}
        {!pending && rematchNote && <p className="result-note">{rematchNote}</p>}
        {onSendQuickChat && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '4px' }}>
            <QuickChatControl onSend={onSendQuickChat} />
          </div>
        )}
        <button
          type="button"
          className="btn-cream result-secondary"
          onClick={onExit}
        >
          {exitLabel ?? 'EXIT TO HUB'}
        </button>
      </div>

      {onSendQuickChat && quickChatSenderName && quickChatEmoteId && (
        <div style={{ position: 'absolute', top: 'max(14px, env(safe-area-inset-top, 14px))', right: '14px', zIndex: 30, pointerEvents: 'none' }}>
          <QuickChatToast senderName={quickChatSenderName} emoteId={quickChatEmoteId} compact />
        </div>
      )}
    </div>
  );
};
