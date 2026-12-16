import React from 'react';

/**
 * Floating-island arena backdrop matching the final teal/emerald/cream design.
 */
export const SkyIslandBackdrop: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="sky-backdrop-root"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        background: '#0B3D3A',
      }}
    >
      <img
        src="/assets/arena-hybrid.webp"
        alt=""
        decoding="async"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: '50% 62%',
          display: 'block',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(160,225,255,.42), rgba(217,247,228,.30) 48%, rgba(255,243,214,.48))',
        }}
      />
    </div>
  );
};
