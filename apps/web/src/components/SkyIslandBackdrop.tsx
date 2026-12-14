import React from 'react';

/**
 * Sunlit floating sky-island backdrop using painterly 16:9 & 9:16 WebP artwork
 * matching the Sky-Island Cream/Beige reference mockups.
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
        background: '#bfe9f9',
      }}
    >
      <picture style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <source media="(max-width: 767px) and (orientation: portrait)" srcSet="/ui/bg-portrait.webp" />
        <img
          src="/ui/bg-landscape.webp"
          alt=""
          decoding="async"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center center',
            display: 'block',
          }}
        />
      </picture>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 50% 42%, rgba(255, 252, 238, 0.14) 0%, rgba(255, 252, 238, 0) 65%)',
        }}
      />
    </div>
  );
};
