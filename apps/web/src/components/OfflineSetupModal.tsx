import React, { useState } from 'react';
import type { BotDifficulty, RopeSize, SurfaceTheme } from '@mrg/physics';
import { DEFAULT_OFFLINE_CONFIG, PLAYER_COLORS, type PlayerSlot, type RoomConfig } from '@mrg/shared';
import { capacityFor, suggestMatchSetup } from '../engine/matchPresets';

interface OfflineSetupModalProps {
  initialRopeSize: RopeSize;
  initialSurface: SurfaceTheme;
  initialMagnets: number;
  initialTurnTimerSec?: number;
  onStart: (config: RoomConfig, players: PlayerSlot[], botDifficulty: BotDifficulty) => void;
  onClose: () => void;
}

export const OfflineSetupModal: React.FC<OfflineSetupModalProps> = ({
  initialRopeSize,
  initialSurface,
  initialMagnets,
  initialTurnTimerSec = 25,
  onStart,
  onClose,
}) => {
  const [playerCount, setPlayerCount] = useState(2);
  const [ropeSize, setRopeSize] = useState<RopeSize>(initialRopeSize);
  const [surface, setSurface] = useState<SurfaceTheme>(initialSurface);
  const [magnetsPerPlayer, setMagnetsPerPlayer] = useState(initialMagnets);
  const [turnTimerSec, setTurnTimerSec] = useState(initialTurnTimerSec);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('MEDIUM');
  const [botFlags, setBotFlags] = useState<boolean[]>([false, false, false, false, false, false]);
  const [names, setNames] = useState<string[]>([
    'Player 1',
    'Player 2',
    'Player 3',
    'Player 4',
    'Player 5',
    'Player 6',
  ]);

  const capacity = capacityFor(playerCount, magnetsPerPlayer, ropeSize);

  const changePlayerCount = (next: number) => {
    setPlayerCount(next);
    // Auto-apply the recommended arena + magnet count; every control stays editable.
    const suggestion = suggestMatchSetup(next);
    setRopeSize(suggestion.ropeSize);
    setMagnetsPerPlayer(suggestion.magnetsPerPlayer);
  };

  const handleStart = () => {
    const config: RoomConfig = {
      ...DEFAULT_OFFLINE_CONFIG,
      ropeSize,
      surface,
      magnetsPerPlayer,
      turnTimerSec,
      playerCap: playerCount,
    };
    const players: PlayerSlot[] = Array.from({ length: playerCount }, (_, i) => ({
      id: `local-p${i + 1}`,
      name: botFlags[i] ? `Bot ${i + 1}` : names[i]?.trim() || `Player ${i + 1}`,
      color: PLAYER_COLORS[i % PLAYER_COLORS.length],
      isBot: botFlags[i],
      mmr: 1000,
      remainingMagnets: magnetsPerPlayer,
      connected: true,
      ready: true,
      isHost: i === 0,
    }));
    onStart(config, players, botDifficulty);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(18, 10, 5, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        className="parchment-card"
        style={{
          width: '100%',
          maxWidth: '480px',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Pass &amp; Play Setup</h2>
          <button type="button" className="btn-cream" onClick={onClose}>
            ✕
          </button>
        </div>

        <div
          style={{
            fontSize: '0.76rem',
            lineHeight: 1.4,
            color: '#5c4327',
            background: 'rgba(198, 154, 83, 0.14)',
            border: '1px solid rgba(198, 154, 83, 0.35)',
            borderRadius: '10px',
            padding: '8px 10px',
          }}
        >
          <strong>How to win:</strong> be the first to empty your reserve. A magnetic snap
          collects magnets back into your reserve - so avoid it.
        </div>

        {/* Player Count */}
        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px' }}>
            Players ({playerCount})
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {[2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                type="button"
                className={playerCount === n ? 'btn-gold' : 'btn-cream'}
                style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                onClick={() => changePlayerCount(n)}
              >
                {n}P
              </button>
            ))}
          </div>
        </div>

        {/* Player Slots */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          {Array.from({ length: playerCount }, (_, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '999px',
                  background: PLAYER_COLORS[i],
                  flexShrink: 0,
                }}
              />
              <input
                value={botFlags[i] ? `Bot ${i + 1}` : names[i]}
                disabled={botFlags[i]}
                onChange={(e) => {
                  const next = [...names];
                  next[i] = e.target.value;
                  setNames(next);
                }}
                maxLength={14}
                style={{
                  width: '100%',
                  background: '#fffaf2',
                  border: '1px solid var(--cream-border)',
                  borderRadius: '8px',
                  padding: '6px 8px',
                  fontSize: '0.8rem',
                  color: 'var(--ink-dark)',
                }}
              />
              {i > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const next = [...botFlags];
                    next[i] = !next[i];
                    setBotFlags(next);
                  }}
                  className={botFlags[i] ? 'btn-gold' : 'btn-cream'}
                  style={{ padding: '5px 7px', fontSize: '0.68rem' }}
                >
                  {botFlags[i] ? 'BOT' : 'HUM'}
                </button>
              )}
            </div>
          ))}
        </div>

        {botFlags.slice(0, playerCount).some(Boolean) && (
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '6px' }}>Bot Difficulty</div>
            <div style={{ display: 'flex', gap: '6px' }}>
              {(['EASY', 'MEDIUM', 'HARD'] as BotDifficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  className={botDifficulty === d ? 'btn-gold' : 'btn-cream'}
                  style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                  onClick={() => setBotDifficulty(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Rope & Surface */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>Rope Size</div>
            <select
              value={ropeSize}
              onChange={(e) => setRopeSize(e.target.value as RopeSize)}
              style={{
                width: '100%',
                padding: '8px',
                borderRadius: '8px',
                border: '1px solid var(--cream-border)',
                background: '#fffaf2',
                color: 'var(--ink-dark)',
                fontWeight: 700,
              }}
            >
              <option value="SMALL">Small (Blitz)</option>
              <option value="MEDIUM">Medium (Standard)</option>
              <option value="LARGE">Large (Extended)</option>
              <option value="XLARGE">X-Large (4–6 Players)</option>
              <option value="FIGURE8">Figure-8</option>
            </select>
          </div>
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>Table Board</div>
            <select
              value={surface}
              onChange={(e) => setSurface(e.target.value as SurfaceTheme)}
              style={{
                width: '100%',
                padding: '8px',
                borderRadius: '8px',
                border: '1px solid var(--cream-border)',
                background: '#fffaf2',
                color: 'var(--ink-dark)',
                fontWeight: 700,
              }}
            >
              <option value="WOOD">Warm Oak Table</option>
              <option value="FELT">Tournament Felt</option>
              <option value="ICE">Frosted Slate</option>
            </select>
          </div>
        </div>

        {/* Magnets Per Player */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>Magnets Per Player</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="btn-cream"
              onClick={() => setMagnetsPerPlayer((m) => Math.max(4, m - 2))}
            >
              −
            </button>
            <span style={{ fontWeight: 800, minWidth: '28px', textAlign: 'center' }}>{magnetsPerPlayer}</span>
            <button
              type="button"
              className="btn-cream"
              onClick={() => setMagnetsPerPlayer((m) => Math.min(18, m + 2))}
            >
              +
            </button>
          </div>
        </div>

        <div
          style={{
            fontSize: '0.72rem',
            lineHeight: 1.35,
            marginTop: '-6px',
            color: capacity.crowded ? '#a33a1f' : 'var(--ink-muted)',
            fontWeight: capacity.crowded ? 700 : 500,
          }}
        >
          {playerCount} players x {magnetsPerPlayer} = {capacity.total} magnets.{' '}
          {capacity.crowded
            ? `Crowded for ${ropeSize} - pick a larger arena or fewer magnets.`
            : `Comfortable in ${ropeSize} (up to ~${capacity.comfortable}).`}
        </div>

        {/* Turn Timer */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>Turn Timer</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            {[15, 25, 45, 0].map((sec) => (
              <button
                key={sec}
                type="button"
                className={turnTimerSec === sec ? 'btn-gold' : 'btn-cream'}
                style={{ padding: '6px 10px', fontSize: '0.75rem' }}
                onClick={() => setTurnTimerSec(sec)}
              >
                {sec === 0 ? 'Off' : `${sec}s`}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="btn-copper" onClick={handleStart}>
          START MATCH
        </button>
      </div>
    </div>
  );
};
