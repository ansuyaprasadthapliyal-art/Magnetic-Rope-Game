import React, { useEffect, useRef, useState } from 'react';
import { getRankFullUrl, getRankVideoUrl, type RankEntry } from '../engine/ranks';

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
  const videoUrl = getRankVideoUrl(rank);
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Release video buffers cleanly on close/unmount so browser memory stays light.
  useEffect(() => {
    setVideoFailed(false);
    const vid = videoRef.current;
    if (vid && videoUrl) {
      vid.currentTime = 0;
      void vid.play().catch(() => {});
    }
    return () => {
      if (vid) {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      }
    };
  }, [rank.level, videoUrl]);

  const showVideo = Boolean(videoUrl) && !videoFailed;

  return (
    <div
      className="rank-reveal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${headline} ${rank.name}`}
      onClick={onClose}
    >
      <div className="rank-reveal-card" onClick={(e) => e.stopPropagation()}>
        <div className="rank-hero-pill">{headline}</div>

        {showVideo ? (
          <video
            ref={videoRef}
            className="rank-reveal-video"
            src={videoUrl!}
            poster={getRankFullUrl(rank)}
            autoPlay
            playsInline
            muted
            preload="auto"
            onClick={onClose}
            onError={() => setVideoFailed(true)}
          />
        ) : (
          <img
            src={getRankFullUrl(rank)}
            alt={rank.name}
            className="rank-reveal-badge-anim"
          />
        )}

        <div className="rank-hero-title">{rank.name}</div>
        <div className="rank-hero-lvl-pill">Lv.{rank.level}</div>

        {showVideo && (
          <div style={{ fontSize: '0.72rem', color: 'rgba(215, 255, 240, 0.75)' }}>
            Tap video or Continue to skip
          </div>
        )}

        <button
          type="button"
          className="rank-watch-btn"
          style={{ marginTop: '6px' }}
          onClick={onClose}
        >
          Continue
        </button>
      </div>
    </div>
  );
};
