import React, { useMemo, useState } from 'react';
import { COUNTRIES } from '../engine/countries';
import { CountryFlag } from './CountryFlag';

interface CountryPickerModalProps {
  selectedCode?: string | null;
  onSelect: (code: string) => void;
  onClose: () => void;
}

const POPULAR_CODES = ['IN', 'US', 'GB', 'CA', 'AU', 'AE', 'SG', 'DE', 'FR', 'JP', 'BR', 'NP', 'BD', 'LK', 'ID', 'PH'];

export const CountryPickerModal: React.FC<CountryPickerModalProps> = ({
  selectedCode,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const current = (selectedCode || '').toUpperCase();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      const popular = POPULAR_CODES.map((code) => COUNTRIES.find((c) => c.code === code)).filter(Boolean);
      const rest = COUNTRIES.filter((c) => !POPULAR_CODES.includes(c.code));
      return [...popular, ...rest] as typeof COUNTRIES;
    }
    return COUNTRIES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(18, 10, 5, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        className="parchment-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '420px',
          maxHeight: '84dvh',
          padding: '18px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          boxShadow: '0 22px 48px rgba(0, 0, 0, 0.35)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div>
            <div style={{ fontWeight: 900, fontSize: '1.02rem', color: 'var(--ink-dark)' }}>
              Choose Your Country
            </div>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
              Shown with your flag on the Leaderboard ({COUNTRIES.length} regions)
            </div>
          </div>
          <button
            type="button"
            className="btn-cream"
            onClick={onClose}
            style={{ padding: '6px 12px', fontSize: '0.76rem', borderRadius: '10px' }}
          >
            Close
          </button>
        </div>

        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search country name (e.g. India, Japan, USA)..."
          style={{
            width: '100%',
            padding: '10px 12px',
            borderRadius: '12px',
            border: '1.5px solid #c69a53',
            background: '#FFFDF7',
            fontWeight: 700,
            fontSize: '0.86rem',
            color: 'var(--ink-dark)',
            boxSizing: 'border-box',
          }}
        />

        <div
          style={{
            overflowY: 'auto',
            flex: 1,
            minHeight: '220px',
            maxHeight: '52dvh',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
            paddingRight: '4px',
          }}
        >
          {filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px 8px', fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
              No country found matching &quot;{query.trim()}&quot;.
            </div>
          ) : (
            filtered.map((c) => {
              const active = c.code === current;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => onSelect(c.code)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '9px 12px',
                    borderRadius: '12px',
                    border: active ? '1.5px solid #16C784' : '1px solid rgba(11, 74, 62, 0.12)',
                    background: active
                      ? 'linear-gradient(120deg, rgba(22, 199, 132, 0.18), rgba(22, 199, 132, 0.08))'
                      : 'rgba(255, 255, 255, 0.85)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <CountryFlag code={c.code} size="md" />
                    <span
                      style={{
                        fontSize: '0.86rem',
                        fontWeight: active ? 900 : 700,
                        color: 'var(--ink-dark)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {c.name}
                    </span>
                  </span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 900, color: active ? '#0B7A5C' : 'var(--ink-muted)', flexShrink: 0 }}>
                    {active ? '✓ Selected' : c.code}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
