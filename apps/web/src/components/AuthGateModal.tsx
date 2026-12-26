import React, { useState } from 'react';
import { AvatarPickerModal } from './AvatarPickerModal';
import { CountryFlag } from './CountryFlag';
import { CountryPickerModal } from './CountryPickerModal';
import { PRESET_AVATARS, detectDefaultCountry, getCountryName } from '../engine/countries';

interface AuthGateModalProps {
  mode: 'GOOGLE_SIGNIN' | 'NAME_SETUP';
  initialName: string;
  initialAvatar?: string | null;
  initialCountry?: string | null;
  reasonMessage?: string | null;
  busy?: boolean;
  error?: string | null;
  onCreateGuestProfile: (profile: { username: string; avatarUrl: string; country: string }) => void;
  onRecoverCode?: (code: string) => void;
  onSkipOffline: () => void;
  onSaveName: (name: string, country?: string) => void;
}

/**
 * Kid-friendly, no-Google-required Online Profile Setup:
 * - Pick a display name, choose one of 20 avatars (or upload a photo), and select your country.
 * - Creates a persistent 8-digit UID account so kids can play online right away!
 */
export const AuthGateModal: React.FC<AuthGateModalProps> = ({
  mode,
  initialName,
  initialAvatar,
  initialCountry,
  reasonMessage,
  busy,
  error,
  onCreateGuestProfile,
  onRecoverCode,
  onSkipOffline,
  onSaveName,
}) => {
  const [name, setName] = useState(initialName || '');
  const [avatarUrl, setAvatarUrl] = useState(initialAvatar || PRESET_AVATARS[0]);
  const [country, setCountry] = useState(initialCountry || detectDefaultCountry());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [showRecover, setShowRecover] = useState(false);
  const [recoverCode, setRecoverCode] = useState('');

  const canSubmit = !busy && name.trim().length >= 2 && country.length === 2;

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
          maxWidth: '410px',
          padding: '24px 20px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: '13px',
          maxHeight: '92dvh',
          overflowY: 'auto',
        }}
      >
        <div
          style={{
            fontFamily: "'Cinzel', Georgia, serif",
            fontSize: '1.28rem',
            fontWeight: 800,
            color: 'var(--ink-dark)',
          }}
        >
          {mode === 'GOOGLE_SIGNIN' ? 'PLAY ONLINE' : 'UPDATE YOUR PROFILE'}
        </div>

        <p style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', lineHeight: 1.4, margin: 0 }}>
          {reasonMessage ??
            'Pick your name, avatar & country to jump straight into Online Matches — no sign-in needed!'}
        </p>

        {/* Avatar selector trigger */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            aria-label="Choose avatar"
            style={{
              position: 'relative',
              width: '82px',
              height: '82px',
              borderRadius: '50%',
              padding: 0,
              border: '3px solid #16C784',
              background: '#ECFDF5',
              overflow: 'hidden',
              cursor: 'pointer',
              boxShadow: '0 6px 16px rgba(11, 74, 62, 0.22)',
            }}
          >
            <img
              src={avatarUrl}
              alt="Selected avatar"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </button>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            style={{
              background: 'none',
              border: 'none',
              color: '#0B7A5C',
              fontWeight: 800,
              fontSize: '0.76rem',
              cursor: 'pointer',
              textDecoration: 'underline',
              padding: '2px 6px',
            }}
          >
            Change Avatar or Upload Photo
          </button>
        </div>

        {/* Display Name */}
        <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="setup-player-name"
            style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--ink-dark)', paddingLeft: '2px' }}
          >
            Player Name *
          </label>
          <input
            id="setup-player-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            placeholder="e.g. MagnetHero"
            style={{
              width: '100%',
              background: '#fffaf2',
              border: '1.5px solid #c69a53',
              borderRadius: '10px',
              padding: '10px 12px',
              fontWeight: 700,
              fontSize: '0.92rem',
              color: 'var(--ink-dark)',
              boxSizing: 'border-box',
            }}
          />
        </div>

        {/* Country selector */}
        <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label
            htmlFor="setup-player-country"
            style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--ink-dark)', paddingLeft: '2px' }}
          >
            Country * (shown on Leaderboard)
          </label>
          <button
            id="setup-player-country"
            type="button"
            onClick={() => setCountryPickerOpen(true)}
            style={{
              width: '100%',
              background: '#fffaf2',
              border: '1.5px solid #c69a53',
              borderRadius: '10px',
              padding: '10px 12px',
              fontWeight: 700,
              fontSize: '0.9rem',
              color: 'var(--ink-dark)',
              boxSizing: 'border-box',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <CountryFlag code={country} size="sm" />
              <span>{country ? getCountryName(country) : 'Select your country...'}</span>
            </span>
            <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0B7A5C' }}>Change ▾</span>
          </button>
        </div>

        <button
          type="button"
          className="btn-emerald"
          disabled={!canSubmit}
          onClick={() => {
            if (mode === 'GOOGLE_SIGNIN') {
              onCreateGuestProfile({ username: name.trim(), avatarUrl, country });
            } else {
              onSaveName(name.trim(), country);
            }
          }}
          style={{ width: '100%', padding: '12px', fontSize: '0.92rem', fontWeight: 900, marginTop: '4px' }}
        >
          {busy
            ? 'SAVING...'
            : mode === 'GOOGLE_SIGNIN'
              ? 'PLAY ONLINE'
              : 'SAVE & CONTINUE'}
        </button>

        {mode === 'GOOGLE_SIGNIN' && onRecoverCode && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {!showRecover ? (
              <button
                type="button"
                onClick={() => setShowRecover(true)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#0B7A5C',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  padding: '2px',
                }}
              >
                Have a Recovery Code? Restore Account
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <input
                  value={recoverCode}
                  onChange={(e) => setRecoverCode(e.target.value.toUpperCase())}
                  maxLength={14}
                  placeholder="MRG-XXXX-XXXX"
                  style={{
                    flex: 1,
                    background: '#fffaf2',
                    border: '1.5px solid #c69a53',
                    borderRadius: '10px',
                    padding: '8px 10px',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    letterSpacing: '0.06em',
                    color: 'var(--ink-dark)',
                  }}
                />
                <button
                  type="button"
                  className="btn-gold"
                  disabled={busy || recoverCode.trim().length < 13}
                  style={{ padding: '8px 12px', fontSize: '0.76rem', borderRadius: '10px', flexShrink: 0 }}
                  onClick={() => onRecoverCode(recoverCode.trim())}
                >
                  Restore
                </button>
              </div>
            )}
          </div>
        )}

        {mode === 'GOOGLE_SIGNIN' && (
          <button
            type="button"
            className="btn-cream"
            disabled={busy}
            onClick={onSkipOffline}
            style={{ width: '100%', fontSize: '0.8rem' }}
          >
            Skip (Offline Pass &amp; Play Only)
          </button>
        )}

        {error && (
          <div style={{ fontSize: '0.78rem', color: 'var(--ui-danger-ember)', fontWeight: 700 }}>
            {error}
          </div>
        )}
      </div>

      {pickerOpen && (
        <AvatarPickerModal
          currentAvatar={avatarUrl}
          onSelect={(nextUrl) => {
            setAvatarUrl(nextUrl);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}
      {countryPickerOpen && (
        <CountryPickerModal
          selectedCode={country}
          onSelect={(code) => {
            setCountry(code);
            setCountryPickerOpen(false);
          }}
          onClose={() => setCountryPickerOpen(false)}
        />
      )}
    </div>
  );
};
