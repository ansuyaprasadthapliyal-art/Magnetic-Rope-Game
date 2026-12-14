import React from 'react';
import type { RopeSize } from '@mrg/physics';

interface HeroRopePreviewProps {
  ropeSize?: RopeSize;
}

/**
 * Mossy carved stone pedestal + green/cream braided magnetic rope with 6 glossy black
 * hematite stones matching the Sky-Island Home Hub reference artwork.
 */
export const HeroRopePreview: React.FC<HeroRopePreviewProps> = ({ ropeSize = 'MEDIUM' }) => {
  const scaleFactor = ropeSize === 'SMALL' ? 0.88 : ropeSize === 'LARGE' ? 1.07 : 0.98;

  return (
    <div
      className="hero-pedestal-wrap"
      style={{
        width: '100%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        padding: '0',
      }}
    >
      <img
        src="/ui/hero-pedestal.webp"
        alt="Magnetic Rope Stone Pedestal"
        draggable={false}
        style={{
          width: '100%',
          maxWidth: '330px',
          height: 'auto',
          objectFit: 'contain',
          transform: `scale(${scaleFactor})`,
          transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
          filter: 'drop-shadow(0 16px 22px rgba(24, 52, 16, 0.34))',
          userSelect: 'none',
        }}
      />
    </div>
  );
};
