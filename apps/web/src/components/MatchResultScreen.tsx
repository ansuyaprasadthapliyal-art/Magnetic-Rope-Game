import React from 'react';
import type { MatchOverPayload, PlayerSlot } from '@mrg/shared';

interface MatchResultScreenProps {
  result: MatchOverPayload | null;
  players: PlayerSlot[];
  myUserId: string | null;
  pending: boolean;
  pendingMessage?: string;
  pendingActionLabel?: string;
  exitLabel?: string;
  rematchDisabled?: boolean;
  rematchNote?: string | null;
  onRematch: () => void;
  onExit: () => void;
}

export const MatchResultScreen: React.FC<MatchResultScreenProps> = ({
  result,
  players,
  myUserId,
  pending,
  pendingMessage,
  pendingActionLabel,
  exitLabel,
  rematchDisabled,
  rematchNote,
  onRematch,
  onExit,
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
        <button
          type="button"
          className="btn-cream result-secondary"
          onClick={onExit}
        >
          {exitLabel ?? 'EXIT TO HUB'}
        </button>
      </div>
    </div>
  );
};
