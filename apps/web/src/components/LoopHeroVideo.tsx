import React, { useEffect, useRef, useState } from 'react';

interface LoopHeroVideoProps {
  src: string;
  poster: string;
  alt: string;
  className?: string;
  onStaticFallback?: (isStatic: boolean) => void;
}

function shouldUseStaticFallback(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    if (nav.connection?.saveData) return true;
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) return true;
    if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 2) return true;
  } catch {
    // Ignore capability probe errors
  }
  return false;
}

/**
 * Crash-proof continuous loop hero video:
 * - Falls back to crisp .webp poster on <=2GB RAM / Data Saver / reduced-motion devices
 * - Auto-pauses when browser tab is hidden to save battery and GPU
 */
export const LoopHeroVideo: React.FC<LoopHeroVideoProps> = ({
  src,
  poster,
  alt,
  className = '',
  onStaticFallback,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [staticOnly] = useState<boolean>(() => shouldUseStaticFallback());
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    onStaticFallback?.(staticOnly || videoFailed);
  }, [staticOnly, videoFailed, onStaticFallback]);

  useEffect(() => {
    if (staticOnly || videoFailed) return;
    const handleVis = () => {
      const vid = videoRef.current;
      if (!vid) return;
      if (document.hidden) {
        vid.pause();
      } else {
        void vid.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVis);
    return () => document.removeEventListener('visibilitychange', handleVis);
  }, [staticOnly, videoFailed]);

  if (staticOnly || videoFailed) {
    return <img className={className} src={poster} alt={alt} />;
  }

  return (
    <video
      ref={videoRef}
      className={className}
      src={src}
      poster={poster}
      autoPlay
      loop
      muted
      playsInline
      preload="metadata"
      aria-label={alt}
      onError={() => setVideoFailed(true)}
    />
  );
};
