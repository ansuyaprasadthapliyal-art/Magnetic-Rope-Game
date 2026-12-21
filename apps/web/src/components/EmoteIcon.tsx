import React from 'react';
import { normalizeQuickEmoteId } from './quickChat';

interface EmoteIconProps {
  emoteId: string;
  size?: number;
}

export const EmoteIcon: React.FC<EmoteIconProps> = ({ emoteId, size = 32 }) => {
  const id = normalizeQuickEmoteId(emoteId);
  return (
    <img
      src={`/assets/emotes/${id}.webp`}
      alt=""
      width={size}
      height={size}
      draggable={false}
      loading="lazy"
      decoding="async"
      aria-hidden="true"
      style={{
        display: 'block',
        width: size,
        height: size,
        objectFit: 'contain',
        flexShrink: 0,
        filter: 'drop-shadow(0 2px 4px rgba(10, 32, 28, 0.28))',
        userSelect: 'none',
        pointerEvents: 'none',
      }}
    />
  );
};
