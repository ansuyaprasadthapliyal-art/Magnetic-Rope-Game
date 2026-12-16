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

export const SpriteIcon: React.FC<SpriteIconProps> = ({ name, size = 24, className = '' }) => (
  <svg
    className={`icon ${className}`.trim()}
    width={size}
    height={size}
    aria-hidden="true"
  >
    <use href={`/icons.svg#icon-${name}`} />
  </svg>
);
