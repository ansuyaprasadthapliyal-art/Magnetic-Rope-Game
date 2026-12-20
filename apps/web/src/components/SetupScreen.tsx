import React, { useState } from 'react';
import type { BotDifficulty, RopeSize, SurfaceTheme } from '@mrg/physics';
import { DEFAULT_OFFLINE_CONFIG, PLAYER_COLORS, type PlayerSlot, type RoomConfig } from '@mrg/shared';

interface SetupScreenProps {
  onStartMatch: (config: RoomConfig, players: PlayerSlot[], botDifficulty: BotDifficulty) => void;
  onOpenOnline: () => void;
}

const ROPE_OPTIONS: Array<{ id: RopeSize; label: string; desc: string }> = [
  { id: 'SMALL', label: 'Small', desc: 'Blitz' },
  { id: 'MEDIUM', label: 'Medium', desc: 'Balanced' },
  { id: 'LARGE', label: 'Large', desc: 'Extended' },
  { id: 'XLARGE', label: 'X-Large', desc: '4–6 Players' },
  { id: 'FIGURE8', label: 'Figure-8', desc: 'Pinched' },
];

const SURFACE_OPTIONS: Array<{ id: SurfaceTheme; label: string }> = [
  { id: 'FELT', label: 'Felt (High Grip)' },
  { id: 'WOOD', label: 'Wood (Medium)' },
  { id: 'ICE', label: 'Ice (Slippery)' },
];

export const SetupScreen: React.FC<SetupScreenProps> = ({ onStartMatch, onOpenOnline }) => {
  const [playerCount, setPlayerCount] = useState(2);
  const [ropeSize, setRopeSize] = useState<RopeSize>(DEFAULT_OFFLINE_CONFIG.ropeSize);
  const [surface, setSurface] = useState<SurfaceTheme>(DEFAULT_OFFLINE_CONFIG.surface);
  const [magnetsPerPlayer, setMagnetsPerPlayer] = useState(10);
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

  const handleStart = () => {
    const config: RoomConfig = {
      ...DEFAULT_OFFLINE_CONFIG,
      ropeSize,
      surface,
      magnetsPerPlayer,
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
    onStartMatch(config, players, botDifficulty);
  };

  return (
    <div
      className="app-shell"
      style={{ justifyContent: 'center', alignItems: 'center', overflowY: 'auto' }}
    >
      <div
        className="glass-card"
        style={{ width: '100%', maxWidth: '540px', padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px' }}
      >
        <div>
          <nav aria-label="Breadcrumb" style={{ fontSize: '0.75rem', color: 'var(--ui-muted-sand)', marginBottom: '6px' }}>
            <span>Home</span> &rsaquo; <span style={{ color: 'var(--ui-brass)' }}>Magnetic Rope Game</span>
          </nav>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#e06a2b', letterSpacing: '0.08em' }}>
            OFFLINE PASS &amp; PLAY
          </div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '4px' }}>
            Magnetic Rope Game
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginTop: '4px' }}>
            Place magnets inside the rope without triggering a snap. First player to empty their pool wins.
          </p>
        </div>

        {/* Player Count */}
        <div>
          <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '8px' }}>
            Players ({playerCount})
          </div>
          <div className="pill-group">
            {[2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                className={`pill ${playerCount === n ? 'active' : ''}`}
                onClick={() => setPlayerCount(n)}
              >
                {n}P
              </button>
            ))}
          </div>
        </div>

        {/* Player Names & Bot Toggles */}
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
                maxLength={16}
                style={{
                  width: '100%',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: botFlags[i] ? 'var(--text-muted)' : 'var(--text-primary)',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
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
                  className={`pill ${botFlags[i] ? 'active' : ''}`}
                  style={{ padding: '6px 8px', fontSize: '0.75rem', flexShrink: 0 }}
                >
                  {botFlags[i] ? 'BOT' : 'HUM'}
                </button>
              )}
            </div>
          ))}
        </div>

        {botFlags.slice(0, playerCount).some(Boolean) && (
          <div>
            <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '8px' }}>
              AI Bot Difficulty
            </div>
            <div className="pill-group">
              {(['EASY', 'MEDIUM', 'HARD'] as BotDifficulty[]).map((diff) => (
                <button
                  key={diff}
                  className={`pill ${botDifficulty === diff ? 'active' : ''}`}
                  onClick={() => setBotDifficulty(diff)}
                >
                  {diff}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Rope Size */}
        <div>
          <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '8px' }}>Rope Arena</div>
          <div className="pill-group">
            {ROPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                className={`pill ${ropeSize === opt.id ? 'active' : ''}`}
                onClick={() => setRopeSize(opt.id)}
              >
                {opt.label} · {opt.desc}
              </button>
            ))}
          </div>
        </div>

        {/* Surface Friction */}
        <div>
          <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '8px' }}>Table Surface</div>
          <div className="pill-group">
            {SURFACE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                className={`pill ${surface === opt.id ? 'active' : ''}`}
                onClick={() => setSurface(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Magnets per Player */}
        <div>
          <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '8px' }}>
            Magnets Per Player: {magnetsPerPlayer}
          </div>
          <div className="pill-group">
            {[6, 8, 10, 12, 16].map((cnt) => (
              <button
                key={cnt}
                className={`pill ${magnetsPerPlayer === cnt ? 'active' : ''}`}
                onClick={() => setMagnetsPerPlayer(cnt)}
              >
                {cnt}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
          <button className="btn-primary" onClick={handleStart} style={{ flex: 1 }}>
            Start Pass &amp; Play
          </button>
          <button className="btn-secondary" onClick={onOpenOnline}>
            Online Multiplayer
          </button>
        </div>
      </div>
    </div>
  );
};
