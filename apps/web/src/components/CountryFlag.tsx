import React, { useState } from 'react';
import { getCountryFlagUrl, getCountryName } from '../engine/countries';

interface CountryFlagProps {
  code?: string | null;
  size?: 'xs' | 'sm' | 'md';
  style?: React.CSSProperties;
}

const DIMS: Record<NonNullable<CountryFlagProps['size']>, { w: number; h: number; r: number }> = {
  xs: { w: 16, h: 12, r: 2.5 },
  sm: { w: 20, h: 14, r: 3 },
  md: { w: 26, h: 18, r: 4 },
};

/**
 * Cross-platform crisp flag image (works identically on Windows, Android, iOS & macOS).
 * Windows does NOT render Unicode flag emojis (shows plain "IN" text instead),
 * so we render rounded PNG flags from flagcdn.com with 2x Retina srcSet (0 Worker requests).
 */
export const CountryFlag: React.FC<CountryFlagProps> = ({ code, size = 'sm', style }) => {
  const [failed, setFailed] = useState(false);
  const url = getCountryFlagUrl(code);
  const { w, h, r } = DIMS[size];
  const label = getCountryName(code);

  if (!code) return null;

  if (!url || failed) {
    return (
      <span
        title={label}
        aria-label={label}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: `${w}px`,
          height: `${h}px`,
          borderRadius: `${r}px`,
          background: 'linear-gradient(135deg, #0D5C4E, #16C784)',
          color: '#FFFFFF',
          fontSize: '0.5rem',
          fontWeight: 900,
          letterSpacing: '0.02em',
          lineHeight: 1,
          flexShrink: 0,
          verticalAlign: 'middle',
          ...style,
        }}
      >
        {code.toUpperCase() === 'GL' ? '🌐' : code.toUpperCase().slice(0, 2)}
      </span>
    );
  }

  const upper = code.toUpperCase();
  const url2x = `https://flagcdn.com/w80/${upper.toLowerCase()}.png`;

  return (
    <img
      src={url}
      srcSet={`${url} 1x, ${url2x} 2x`}
      width={w}
      height={h}
      alt={label}
      title={label}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      style={{
        width: `${w}px`,
        height: `${h}px`,
        borderRadius: `${r}px`,
        objectFit: 'cover',
        display: 'inline-block',
        flexShrink: 0,
        verticalAlign: 'middle',
        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.22)',
        border: '0.5px solid rgba(0, 0, 0, 0.14)',
        ...style,
      }}
    />
  );
};
