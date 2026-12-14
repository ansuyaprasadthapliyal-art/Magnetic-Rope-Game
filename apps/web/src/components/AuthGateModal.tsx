import React, { useState } from 'react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AuthGateModalProps {
  mode: 'GOOGLE_SIGNIN' | 'NAME_SETUP';
  initialName: string;
  reasonMessage?: string | null;
  busy?: boolean;
  error?: string | null;
  onGoogleCredential: (credential: string) => void;
  onSkipOffline: () => void;
  onSaveName: (name: string) => void;
}

/**
 * Warm Cream-Parchment Auth & Profile Setup Gate:
 * - Only "Continue with Google" or "Skip (Offline Only)" (no email/password forms or guest IDs).
 * - After Google Sign-In, prompts the user to confirm/enter their Display Name.
 */
export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  mode,
  initialName,
  reasonMessage,
  busy,
  error,
  onGoogleCredential,
  onSkipOffline,
  onSaveName,
}) => {
  const [name, setName] = useState(initialName);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 70,
        background: 'rgba(18, 10, 5, 0.78)',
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
          maxWidth: '400px',
          padding: '26px 22px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <div
          style={{
            fontFamily: "'Cinzel', Georgia, serif",
            fontSize: '1.35rem',
            fontWeight: 800,
            color: 'var(--ink-dark)',
          }}
        >
          {mode === 'GOOGLE_SIGNIN' ? 'MAGNETIC ROPE GAME' : 'SET UP YOUR PROFILE'}
        </div>

        {mode === 'GOOGLE_SIGNIN' ? (
          <>
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', lineHeight: 1.45 }}>
              {reasonMessage ??
                'Continue with Google to set up your player profile and unlock Online Matchmaking & Private Rooms.'}
            </p>

            <GoogleSignInButton onCredential={onGoogleCredential} />

            <div style={{ height: '1px', background: 'var(--cream-border)', margin: '2px 0' }} />

            <button
              type="button"
              className="btn-cream"
              disabled={busy}
              onClick={onSkipOffline}
              style={{ width: '100%', fontSize: '0.82rem' }}
            >
              Skip (Offline Pass &amp; Play Only)
            </button>
          </>
        ) : (
          <>
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Enter the player name other challengers will see in online matches:
            </p>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={20}
              placeholder="Your player name"
              style={{
                width: '100%',
                background: '#fffaf2',
                border: '1.5px solid #c69a53',
                borderRadius: '10px',
                padding: '11px 12px',
                fontWeight: 700,
                fontSize: '0.95rem',
                color: 'var(--ink-dark)',
                textAlign: 'center',
              }}
            />
            <button
              type="button"
              className="btn-copper"
              disabled={busy || name.trim().length < 2}
              onClick={() => onSaveName(name.trim())}
            >
              {busy ? 'SAVING...' : 'SAVE & CONTINUE'}
            </button>
          </>
        )}

        {error && (
          <div style={{ fontSize: '0.78rem', color: 'var(--ui-danger-ember)', fontWeight: 700 }}>
            {error}
          </div>
        )}
      </div>
    </div>
  );
};
