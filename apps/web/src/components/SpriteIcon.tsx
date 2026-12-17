import React from 'react';

export type SpriteIconName =
  | 'gem'
  | 'coin'
  | 'gear'
  | 'bell'
  | 'play'
  | 'gamepad'
  | 'key'
  | 'trophy'
  | 'home'
  | 'palette'
  | 'tasks'
  | 'user'
  | 'clock'
  | 'check'
  | 'exit'
  | 'magnet'
  | 'globe'
  | 'gift'
  | 'crown'
  | 'leaderboard'
  | 'shield';

interface SpriteIconProps {
  name: SpriteIconName;
  size?: number;
  className?: string;
}

export const CoralMagnetIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 22,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 100 90"
    className={className}
    aria-hidden="true"
  >
    <path d="M26 14v32a24 24 0 0 0 48 0V14" fill="none" stroke="#FF5A5F" strokeWidth="18" strokeLinecap="butt" />
    <rect x="16" y="6" width="20" height="16" rx="3" fill="#E8EEF2" stroke="#0B3D3A" strokeWidth="2.5" />
    <rect x="64" y="6" width="20" height="16" rx="3" fill="#E8EEF2" stroke="#0B3D3A" strokeWidth="2.5" />
    <path d="M12 64c22 14 54 14 76-4" fill="none" stroke="#16C784" strokeWidth="5.5" strokeLinecap="round" />
  </svg>
);

export const SpriteIcon: React.FC<SpriteIconProps> = ({ name, size = 24, className = '' }) => {
  if (name === 'magnet') {
    return <CoralMagnetIcon size={size} className={className} />;
  }
  return (
    <svg
      className={`icon ${className}`.trim()}
      width={size}
      height={size}
      aria-hidden="true"
    >
      <use href={`/icons.svg#icon-${name}`} />
    </svg>
  );
};
