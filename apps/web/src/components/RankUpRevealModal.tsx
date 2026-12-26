import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getRankFullUrl, getRankVideoUrls, type RankEntry } from '../engine/ranks';
import { getRankThemeColor } from '../engine/rankThemes';

interface RankUpRevealModalProps {
  rank: RankEntry;
  headline?: string;
  onClose: () => void;
}

export const RankUpRevealModal: React.FC<RankUpRevealModalProps> = ({
  rank,
  headline = 'RANK UP!',
  onClose,
}) => {
  const videoUrls = getRankVideoUrls(rank);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const glowColor = getRankThemeColor(rank.level);

  // Start playback on demand and release video buffers cleanly on close/unmount.
  useEffect(() => {
    setVideoFailed(false);
    setVideoReady(false);
    const vid = videoRef.current;
    if (vid && videoUrls) {
      vid.muted = true;
      vid.defaultMuted = true;
      vid.playsInline = true;
      vid.setAttribute('muted', '');
      vid.setAttribute('playsinline', '');
      vid.setAttribute('webkit-playsinline', '');
      vid.currentTime = 0;
      void vid.play().catch(() => {});
    }
    return () => {
      if (vid) {
        vid.pause();
        const sources = vid.querySelectorAll('source');
        sources.forEach((s) => s.removeAttribute('src'));
        vid.removeAttribute('src');
        vid.load();
      }
    };
  }, [rank.level, videoUrls?.webm, videoUrls?.mp4]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const showVideo = Boolean(videoUrls) && !videoFailed;

  const modalContent = (
    <div
      className="rank-reveal-backdrop rank-reveal-fullscreen"
      role="dialog"
      aria-modal="true"
      aria-label={`${headline} ${rank.name}`}
      style={{ '--rank-glow': glowColor } as React.CSSProperties}
      onClick={onClose}
    >
      <button
        type="button"
        className="rank-reveal-x-btn"
        aria-label="Close reveal"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>

      <div className="rank-reveal-fs-content" onClick={onClose}>
        <div className="rank-reveal-fs-top">
          <div className="rank-hero-pill">{headline}</div>
        </div>

        <div className="rank-reveal-fs-stage">
          {/* Transparent badge displays instantly underneath while video streams (zero black flash). */}
          <div
            className="rank-reveal-fs-poster"
            style={{
              opacity: showVideo && videoReady ? 0 : 1,
              transition: 'opacity 220ms ease',
            }}
          >
            <div className="rank-hero-aura" aria-hidden="true" />
            <div className="rank-hero-pedestal" aria-hidden="true" />
            <img
              src={getRankFullUrl(rank)}
              alt={rank.name}
              className={showVideo ? 'rank-reveal-badge-under' : 'rank-reveal-badge-anim'}
            />
          </div>

          {showVideo && videoUrls && (
            <video
              ref={videoRef}
              className="rank-reveal-fs-video"
              poster={getRankFullUrl(rank)}
              autoPlay
              playsInline
              muted
              preload="none"
              style={{
                opacity: videoReady ? 1 : 0,
                transition: 'opacity 220ms ease',
              }}
              onPlaying={() => setVideoReady(true)}
              onError={() => setVideoFailed(true)}
            >
              <source src={videoUrls.webm} type="video/webm" />
              <source src={videoUrls.mp4} type="video/mp4" />
            </video>
          )}
        </div>

        <div className="rank-reveal-fs-bottom">
          {showVideo ? (
            <div className="rank-reveal-fs-hint">Tap anywhere to close</div>
          ) : (
            <>
              <div className="rank-hero-title rank-reveal-fs-title">{rank.name}</div>
              <div className="rank-hero-lvl-pill">Lv.{rank.level}</div>
              <button
                type="button"
                className="rank-reveal-fs-close"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
              >
                Continue
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
};
