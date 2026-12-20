import React from 'react';
import { normalizeQuickEmoteId, type QuickEmoteId } from './quickChat';

interface EmoteIconProps {
  emoteId: string;
  size?: number;
}

const ICONS: Record<QuickEmoteId, React.ReactNode> = {
  wave: (
    <g fill="#f1c879" stroke="#78501f" strokeWidth="1" strokeLinejoin="round">
      <rect x="9" y="9" width="4" height="10" rx="2" />
      <rect x="5.5" y="11" width="3" height="7" rx="1.5" />
      <rect x="12.5" y="10" width="3" height="8" rx="1.5" />
      <rect x="15.5" y="12" width="3" height="6" rx="1.5" />
      <path d="M9 10 7.2 6.8" fill="none" strokeLinecap="round" />
      <path d="M11 9.5 11 6" fill="none" strokeLinecap="round" />
    </g>
  ),
  thumbs_up: (
    <g fill="#f1c879" stroke="#78501f" strokeWidth="1" strokeLinejoin="round">
      <path d="M9 10h2.2l2.3-5.2c.3-.8 1.5-.6 1.5.3v4.1h3.1c1 0 1.7.9 1.4 1.8l-1.6 5.2c-.2.7-.9 1.2-1.6 1.2H9z" />
      <rect x="4" y="10" width="4" height="9" rx="1" />
    </g>
  ),
  fire: (
    <g stroke="#8a3a12" strokeWidth="1" strokeLinejoin="round">
      <path d="M12 2.5c.8 3-1.9 4.2-1.4 6.5C9.6 8 9 6.6 9 5.7 6.8 8 6 10.2 6 13a6 6 0 0 0 12 0c0-3.4-2.2-6.3-3.4-7.6.1 2.2-1 3.1-1.8 3.6.4-2.6-.4-5-0.8-6.5z" fill="#e46d2f" />
      <path d="M12 12.4c.6 1.5-.7 2.2-.5 3.5-.7-.5-1-1.2-1-1.9-.8 1-.9 1.9-.8 2.6a2.5 2.5 0 0 0 5 0c0-1.7-1.4-2.6-2.7-4.2z" fill="#ffd27a" stroke="none" />
    </g>
  ),
  oops: (
    <g stroke="#78501f" strokeWidth="1">
      <circle cx="12" cy="12" r="9" fill="#f1c879" />
      <circle cx="9" cy="10" r="1.1" fill="#4a3015" stroke="none" />
      <circle cx="15" cy="10" r="1.1" fill="#4a3015" stroke="none" />
      <path d="M8.8 15.5c1-1.2 2-1.2 3 0s2 1.2 3.2 0" fill="none" strokeLinecap="round" />
    </g>
  ),
};

export const EmoteIcon: React.FC<EmoteIconProps> = ({ emoteId, size = 22 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
    style={{ display: 'block', flexShrink: 0 }}
  >
    {ICONS[normalizeQuickEmoteId(emoteId)]}
  </svg>
);
