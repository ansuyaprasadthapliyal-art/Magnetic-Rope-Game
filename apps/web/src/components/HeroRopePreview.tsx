import React from 'react';
import type { RopeSize } from '@mrg/physics';

interface HeroRopePreviewProps {
  ropeSize?: RopeSize;
}

/**
 * Sunlit stone pedestal + green/cream braided magnetic rope with glossy black stones
 * matching the Sky-Island Home Hub mockups.
 */
export const HeroRopePreview: React.FC<HeroRopePreviewProps> = ({ ropeSize = 'MEDIUM' }) => {
  const scaleFactor = ropeSize === 'SMALL' ? 0.84 : ropeSize === 'LARGE' ? 1.1 : 0.98;

  return (
    <div style={{ width: '100%', display: 'flex', justifyContent: 'center', padding: '2px 0' }}>
      <svg
        viewBox="0 0 380 175"
        style={{
          width: '100%',
          maxWidth: '340px',
          height: 'auto',
          overflow: 'visible',
          transform: `scale(${scaleFactor})`,
          transition: 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="pedestalTop" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#d8f58d" />
            <stop offset="55%" stopColor="#82c949" />
            <stop offset="100%" stopColor="#e5ddc6" />
          </radialGradient>
          <linearGradient id="pedestalStone" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e8dfc7" />
            <stop offset="100%" stopColor="#9c8f73" />
          </linearGradient>
          <radialGradient id="hematiteStone" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#7a8594" />
            <stop offset="35%" stopColor="#262b33" />
            <stop offset="80%" stopColor="#101318" />
            <stop offset="100%" stopColor="#050608" />
          </radialGradient>
          <linearGradient id="greenCord" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#3c8e27" />
            <stop offset="50%" stopColor="#6bc445" />
            <stop offset="100%" stopColor="#f3e6c8" />
          </linearGradient>
        </defs>

        {/* Stone Pedestal Base */}
        <ellipse cx="190" cy="144" rx="158" ry="26" fill="rgba(26, 48, 16, 0.32)" />
        <path
          d="M 48 106 L 332 106 L 348 134 C 348 150 278 162 190 162 C 102 162 32 150 32 134 Z"
          fill="url(#pedestalStone)"
          stroke="#8a7c60"
          strokeWidth="2"
        />
        <ellipse
          cx="190"
          cy="104"
          rx="144"
          ry="34"
          fill="url(#pedestalTop)"
          stroke="#d6cbb0"
          strokeWidth="3"
        />

        {/* Moss Accents on Pedestal */}
        <ellipse cx="74" cy="122" rx="16" ry="6" fill="#5da635" />
        <ellipse cx="304" cy="124" rx="18" ry="6" fill="#5da635" />

        {/* Braided Green/Cream Rope Loop */}
        <ellipse cx="190" cy="88" rx="112" ry="29" fill="none" stroke="rgba(16, 40, 10, 0.38)" strokeWidth="16" />
        <ellipse cx="190" cy="82" rx="112" ry="29" fill="none" stroke="#225715" strokeWidth="14" />
        <ellipse cx="190" cy="80" rx="112" ry="29" fill="none" stroke="url(#greenCord)" strokeWidth="11" />
        <ellipse
          cx="190"
          cy="79"
          rx="112"
          ry="29"
          fill="none"
          stroke="rgba(255, 255, 255, 0.42)"
          strokeWidth="3"
          strokeDasharray="7 7"
        />

        {/* Glossy Black Hematite Magnets */}
        {[
          { x: 122, y: 56, rx: 12, ry: 10 },
          { x: 256, y: 56, rx: 12, ry: 10 },
          { x: 82, y: 82, rx: 13, ry: 10.5 },
          { x: 298, y: 82, rx: 13, ry: 10.5 },
          { x: 162, y: 107, rx: 14, ry: 11 },
          { x: 218, y: 107, rx: 14, ry: 11 },
        ].map((s, i) => (
          <g key={i}>
            <ellipse cx={s.x - 2} cy={s.y + 4} rx={s.rx} ry={s.ry} fill="rgba(12, 24, 8, 0.45)" />
            <ellipse
              cx={s.x}
              cy={s.y}
              rx={s.rx}
              ry={s.ry}
              fill="url(#hematiteStone)"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
            />
            <ellipse
              cx={s.x + 3}
              cy={s.y - 3}
              rx={s.rx * 0.36}
              ry={s.ry * 0.24}
              fill="rgba(241, 245, 249, 0.55)"
            />
          </g>
        ))}
      </svg>
    </div>
  );
};
