import React, { useEffect, useState } from 'react';
import { LoopHeroVideo } from './LoopHeroVideo';

/**
 * Full-page continuous looping video backdrop ("behind text" across all devices),
 * with automatic .webp poster fallback on low-RAM / Data-Saver / reduced-motion devices.
 */
export const SkyIslandBackdrop: React.FC<{ paused?: boolean }> = ({ paused = false }) => {
  const [isLandscape, setIsLandscape] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= window.innerHeight : true
  );

  useEffect(() => {
    const updateOrientation = () => {
      setIsLandscape(window.innerWidth >= window.innerHeight);
    };
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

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
      <LoopHeroVideo
        key={isLandscape ? 'desk' : 'mob'}
        src={isLandscape ? '/assets/hero-loop-desktop.mp4' : '/assets/hero-loop-mobile.mp4'}
        poster={isLandscape ? '/assets/arena-hybrid.webp' : '/assets/arena-mobile.webp'}
        alt=""
        className="sky-backdrop-video"
        paused={paused}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: isLandscape
            ? 'linear-gradient(180deg, rgba(6,39,35,0.16) 0%, rgba(6,39,35,0.04) 45%, rgba(6,39,35,0.28) 100%)'
            : 'linear-gradient(180deg, rgba(6,39,35,0.24) 0%, rgba(6,39,35,0.04) 42%, rgba(6,39,35,0.52) 100%)',
        }}
      />
    </div>
  );
};
