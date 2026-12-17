import React, { useEffect, useState } from 'react';
import { LoopHeroVideo } from './LoopHeroVideo';

/**
 * Full-page continuous looping video backdrop ("behind text" across all devices),
 * with automatic .webp poster fallback on low-RAM / Data-Saver / reduced-motion devices.
 */
export const SkyIslandBackdrop: React.FC = () => {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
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
        key={isDesktop ? 'desk' : 'mob'}
        src={isDesktop ? '/assets/hero-loop-desktop.mp4' : '/assets/hero-loop-mobile.mp4'}
        poster={isDesktop ? '/assets/arena-hybrid.webp' : '/assets/arena-mobile.webp'}
        alt=""
        className="sky-backdrop-video"
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: isDesktop
            ? 'linear-gradient(180deg, rgba(6,39,35,0.16) 0%, rgba(6,39,35,0.04) 45%, rgba(6,39,35,0.28) 100%)'
            : 'linear-gradient(180deg, rgba(6,39,35,0.24) 0%, rgba(6,39,35,0.04) 42%, rgba(6,39,35,0.52) 100%)',
        }}
      />
    </div>
  );
};
