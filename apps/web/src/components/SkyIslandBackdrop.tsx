import React from 'react';

/**
 * Sunlit floating sky-island backdrop with soft clouds, distant mossy arches,
 * waterfalls, and warm daylight gradients matching the Sky-Island Cream/Beige theme.
 */
export const SkyIslandBackdrop: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        background:
          'linear-gradient(180deg, #b9e7fa 0%, #dcf4ea 42%, #b5df9b 74%, #6ea844 100%)',
      }}
    >
      {/* Warm Sun Glow */}
      <div
        style={{
          position: 'absolute',
          top: '-12%',
          left: '28%',
          width: '55vw',
          height: '55vw',
          maxWidth: '640px',
          maxHeight: '640px',
          borderRadius: '999px',
          background:
            'radial-gradient(circle, rgba(255, 250, 214, 0.72) 0%, rgba(255, 250, 214, 0) 70%)',
        }}
      />

      {/* Distant Floating Islands & Waterfalls */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.92 }}
      >
        <defs>
          <linearGradient id="islandRock" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9d957d" />
            <stop offset="100%" stopColor="#655f4c" />
          </linearGradient>
          <linearGradient id="islandMoss" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8ed15b" />
            <stop offset="100%" stopColor="#4f9333" />
          </linearGradient>
          <linearGradient id="waterfall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(224, 248, 255, 0.9)" />
            <stop offset="100%" stopColor="rgba(162, 226, 248, 0.05)" />
          </linearGradient>
        </defs>

        {/* Soft Horizon Clouds */}
        <g fill="rgba(255,255,255,0.68)">
          <ellipse cx="220" cy="210" rx="180" ry="44" />
          <ellipse cx="320" cy="195" rx="120" ry="38" />
          <ellipse cx="1180" cy="180" rx="210" ry="48" />
          <ellipse cx="1060" cy="200" rx="130" ry="36" />
          <ellipse cx="720" cy="540" rx="340" ry="62" fill="rgba(255,255,255,0.35)" />
        </g>

        {/* Left Floating Island + Waterfall */}
        <g transform="translate(80, 240)">
          <polygon points="30,110 250,110 185,240 100,265" fill="url(#islandRock)" />
          <ellipse cx="140" cy="108" rx="122" ry="26" fill="url(#islandMoss)" />
          <rect x="92" y="34" width="20" height="72" rx="4" fill="#d9cfb5" />
          <rect x="164" y="34" width="20" height="72" rx="4" fill="#d9cfb5" />
          <path d="M84,36 Q138,-6 192,36 Z" fill="#e6ddc5" />
          <rect x="128" y="122" width="26" height="230" fill="url(#waterfall)" />
        </g>

        {/* Right Floating Island + Ruin Arch + Waterfall */}
        <g transform="translate(1030, 150)">
          <polygon points="20,130 330,130 245,300 115,320" fill="url(#islandRock)" />
          <ellipse cx="175" cy="128" rx="168" ry="34" fill="url(#islandMoss)" />
          <rect x="120" y="48" width="22" height="78" rx="4" fill="#e2d9c2" />
          <rect x="206" y="48" width="22" height="78" rx="4" fill="#e2d9c2" />
          <rect x="112" y="36" width="124" height="18" rx="5" fill="#ede4ce" />
          <rect x="155" y="148" width="32" height="270" fill="url(#waterfall)" />
        </g>

        {/* Lush Bottom Canopy Hills */}
        <ellipse cx="260" cy="880" rx="420" ry="130" fill="#5da038" opacity="0.7" />
        <ellipse cx="1180" cy="890" rx="460" ry="140" fill="#4f912d" opacity="0.75" />
      </svg>
    </div>
  );
};
